import { randomUUID } from 'crypto'
import fs from 'fs'
import path from 'path'
import { ipcMain, type WebContents } from 'electron'
import {
  isAgentEffort,
  isAgentMode,
  type AgentEnvelope,
  type AgentEvent,
  type AgentReply,
  type AgentSessionSummary,
  type AgentStartResult
} from '../../shared/claudeAgent'
import { historyEvents, sanitizeMessage } from '../ai/agentMessages'
import { isAgentNotice, notifyAgent } from '../ai/agentNotify'
import { AgentSession } from '../ai/agentSession'
import { ensureTrusted } from '../ai/agentTrust'
import { loadSdk } from '../ai/claudeAgent'
import { readGitBranch } from '../ai/gitBranch'

/**
 * IPC for the Claude agent panel: one session per window. Handlers don't throw;
 * they answer with an `error` the panel can show.
 */

const MAX_SESSIONS = 50
const MAX_TITLE_CHARS = 200
const SESSION_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

const sessions = new Map<number, { runId: string; folder: string; session: AgentSession }>()

/** The newest start per window; an older one still waiting must not finish. */
const latestStart = new Map<number, string>()

function stopFor(senderId: number): void {
  latestStart.delete(senderId)
  const current = sessions.get(senderId)
  sessions.delete(senderId)
  current?.session.close()
}

export function stopAllAgents(): void {
  for (const id of [...sessions.keys()]) stopFor(id)
}

async function realFolder(folder: unknown): Promise<string | null> {
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) return null
  try {
    const real = await fs.promises.realpath(folder)
    return (await fs.promises.stat(real)).isDirectory() ? real : null
  } catch {
    return null
  }
}

const failed = (error: string | null): AgentStartResult => ({ runId: null, commands: [], models: [], error })

async function start(raw: unknown, sender: WebContents): Promise<AgentStartResult> {
  const req = (raw ?? {}) as { folder?: unknown; mode?: unknown; model?: unknown; effort?: unknown; resume?: unknown }
  const folder = await realFolder(req.folder)
  if (!folder) return failed("Couldn't open the folder. Open it again in the File Explorer.")
  if (!isAgentMode(req.mode)) return failed('Unknown mode.')

  stopFor(sender.id)
  const runId = randomUUID()
  latestStart.set(sender.id, runId)
  if (!(await ensureTrusted(folder, sender))) return { ...failed(null), isDeclined: true }
  // The conversation was replaced, or the window closed, while the question was up.
  if (sender.isDestroyed() || latestStart.get(sender.id) !== runId) return failed('Starting was cancelled.')

  const session = new AgentSession({
    folder,
    mode: req.mode,
    model: typeof req.model === 'string' ? req.model : '',
    effort: isAgentEffort(req.effort) ? req.effort : null,
    resume: typeof req.resume === 'string' && SESSION_ID.test(req.resume) ? req.resume : null,
    emit: (event: AgentEvent) => {
      if (sender.isDestroyed()) return
      const envelope: AgentEnvelope = { runId, event }
      sender.send('agent:event', envelope)
    }
  })
  sessions.set(sender.id, { runId, folder, session })
  try {
    return { runId, ...(await session.start()), error: null }
  } catch (err) {
    if (sessions.get(sender.id)?.runId === runId) sessions.delete(sender.id)
    return failed((err as Error).message)
  }
}

/** Run a control request on the window's session, turning a failure into text. */
async function control(sender: WebContents, run: (session: AgentSession) => Promise<void>): Promise<{ error: string | null }> {
  const session = sessions.get(sender.id)?.session
  // Nothing running: the next start() carries the choice.
  if (!session || session.closed) return { error: null }
  try {
    await run(session)
    return { error: null }
  } catch (err) {
    return { error: (err as Error).message }
  }
}

function isReply(raw: unknown): raw is AgentReply {
  const r = raw as { action?: unknown; message?: unknown; answers?: unknown; mode?: unknown } | null
  switch (r?.action) {
    case 'allow':
    case 'always':
      return true
    case 'deny':
      return r.message === undefined || typeof r.message === 'string'
    case 'approve-plan':
      return isAgentMode(r.mode) && r.mode !== 'plan'
    case 'answer':
      return !!r.answers && typeof r.answers === 'object' && Object.values(r.answers).every((a) => typeof a === 'string')
    default:
      return false
  }
}

async function listFor(rawFolder: unknown): Promise<AgentSessionSummary[]> {
  const folder = await realFolder(rawFolder)
  if (!folder) return []
  const { listSessions } = await loadSdk()
  const list = await listSessions({ dir: folder, limit: MAX_SESSIONS, includeWorktrees: false })
  return list
    .filter((s) => !s.archived)
    .map((s) => ({ id: s.sessionId, title: s.customTitle ?? s.summary, lastModified: s.lastModified }))
}

async function historyFor(rawFolder: unknown, sessionId: unknown): Promise<AgentEvent[]> {
  const folder = await realFolder(rawFolder)
  if (!folder || typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) throw new Error('The conversation is no longer there.')
  const { getSessionMessages } = await loadSdk()
  return historyEvents(await getSessionMessages(sessionId, { dir: folder }), folder)
}

/** Change a stored conversation of this folder; the user's own CLI sees it too. */
async function changeSession(
  rawFolder: unknown,
  id: unknown,
  change: (sdk: Awaited<ReturnType<typeof loadSdk>>, id: string, dir: string) => Promise<void>
): Promise<{ error: string | null }> {
  const folder = await realFolder(rawFolder)
  if (!folder || typeof id !== 'string' || !SESSION_ID.test(id)) return { error: 'The conversation is no longer there.' }
  try {
    await change(await loadSdk(), id, folder)
    return { error: null }
  } catch (err) {
    return { error: (err as Error).message }
  }
}

export function registerAgentHandlers(): void {
  /** Windows that already have a teardown listener. */
  const watched = new Set<number>()

  ipcMain.handle('agent:start', (event, raw: unknown) => {
    const { sender } = event
    if (!watched.has(sender.id)) {
      const { id } = sender
      watched.add(id)
      sender.once('destroyed', () => {
        watched.delete(id)
        stopFor(id)
      })
      // A reload drops the panel's state, so its session has no one to answer.
      sender.on('did-start-navigation', (details) => {
        if (details.isMainFrame && !details.isSameDocument) stopFor(id)
      })
    }
    return start(raw, sender).catch((err: Error) => failed(err.message))
  })

  ipcMain.handle('agent:send', (event, raw: unknown) => {
    const session = sessions.get(event.sender.id)?.session
    if (!session || session.closed) return { id: null, error: 'Claude is not running.' }
    const message = sanitizeMessage(raw)
    if (!message) return { id: null, error: "That message can't be sent." }
    return { id: session.send(message), error: null }
  })

  ipcMain.handle('agent:reply', (event, askId: unknown, reply: unknown) => {
    if (typeof askId === 'string' && isReply(reply)) sessions.get(event.sender.id)?.session.reply(askId, reply)
  })

  ipcMain.handle('agent:interrupt', (event) => control(event.sender, (s) => s.interrupt()))
  ipcMain.handle('agent:set-mode', (event, mode: unknown) =>
    isAgentMode(mode) ? control(event.sender, (s) => s.setMode(mode)) : { error: 'Unknown mode.' }
  )
  ipcMain.handle('agent:set-model', (event, model: unknown) =>
    typeof model === 'string' ? control(event.sender, (s) => s.setModel(model)) : { error: 'Unknown model.' }
  )
  ipcMain.handle('agent:set-effort', (event, effort: unknown) =>
    effort === null || isAgentEffort(effort) ? control(event.sender, (s) => s.setEffort(effort)) : { error: 'Unknown effort.' }
  )
  ipcMain.handle('agent:notify', (event, notice: unknown) => {
    const folder = sessions.get(event.sender.id)?.folder
    if (folder && isAgentNotice(notice)) notifyAgent(notice, folder, event.sender)
  })

  ipcMain.handle('agent:rewind', async (event, messageId: unknown) => {
    const session = sessions.get(event.sender.id)?.session
    if (!session || session.closed || typeof messageId !== 'string') {
      return { files: [], error: 'Claude is not running. Send a message first.' }
    }
    try {
      return { files: await session.rewind(messageId), error: null }
    } catch (err) {
      return { files: [], error: (err as Error).message }
    }
  })

  ipcMain.handle('agent:sessions', (_event, folder: unknown) => listFor(folder).catch(() => []))
  ipcMain.handle('agent:history', (_event, folder: unknown, id: unknown) => 
    historyFor(folder, id).then(
      (events) => ({ events, error: null }),
      (err: Error) => ({ events: [], error: err.message })
    )
  )
  ipcMain.handle('agent:rename-session', (_event, folder: unknown, id: unknown, title: unknown) => {
    const name = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_CHARS) : ''
    return name ? changeSession(folder, id, (sdk, sessionId, dir) => sdk.renameSession(sessionId, name, { dir })) : { error: 'Type a name.' }
  })
  ipcMain.handle('agent:archive-session', (_event, folder: unknown, id: unknown, isArchived: unknown) =>
    changeSession(folder, id, (sdk, sessionId, dir) => (isArchived === true ? sdk.archiveSession : sdk.unarchiveSession)(sessionId, { dir }))
  )
  ipcMain.handle('agent:branch', async (_event, rawFolder: unknown) => {
    const folder = await realFolder(rawFolder)
    return folder ? readGitBranch(folder) : null
  })
  ipcMain.handle('agent:stop', (event) => stopFor(event.sender.id))
}
