import { randomUUID } from 'crypto'
import fs from 'fs'
import path from 'path'
import { ipcMain, type WebContents } from 'electron'
import {
  isAgentEffort,
  isAgentMode,
  isChatId,
  MAX_CHATS,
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
 * IPC for the Claude agent panel: one session per open conversation. Handlers don't throw;
 * they answer with an `error` the panel can show.
 */

const MAX_SESSIONS = 50
const MAX_TITLE_CHARS = 200
const SESSION_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

const sessions = new Map<string, { runId: string; folder: string; session: AgentSession }>()

/** A conversation's key: its window, and the panel's name for it. */
const keyOf = (sender: WebContents, chatId: unknown): string => `${sender.id}:${isChatId(chatId) ? chatId : ''}`

/** The newest start per conversation; an older one still waiting must not finish. */
const latestStart = new Map<string, string>()

function stopChat(key: string): void {
  latestStart.delete(key)
  const current = sessions.get(key)
  sessions.delete(key)
  current?.session.close()
}

/** Running or starting; one whose Claude Code ended doesn't count. */
const chatsOf = (senderId: number): string[] =>
  [...latestStart.keys()].filter((key) => key.startsWith(`${senderId}:`) && !sessions.get(key)?.session.closed)

function stopFor(senderId: number): void {
  for (const key of [...latestStart.keys()]) if (key.startsWith(`${senderId}:`)) stopChat(key)
}

export function stopAllAgents(): void {
  for (const key of [...latestStart.keys()]) stopChat(key)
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

async function start(chatId: unknown, raw: unknown, sender: WebContents): Promise<AgentStartResult> {
  if (!isChatId(chatId)) return failed('Unknown conversation.')
  const key = keyOf(sender, chatId)
  const req = (raw ?? {}) as { folder?: unknown; mode?: unknown; model?: unknown; effort?: unknown; resume?: unknown }
  const folder = await realFolder(req.folder)
  if (!folder) return failed("Couldn't open the folder. Open it again in the File Explorer.")
  if (!isAgentMode(req.mode)) return failed('Unknown mode.')

  stopChat(key)
  if (chatsOf(sender.id).length >= MAX_CHATS) return failed(`Up to ${MAX_CHATS} conversations can be open. Close one first.`)
  const runId = randomUUID()
  latestStart.set(key, runId)
  if (!(await ensureTrusted(folder, sender))) {
    if (latestStart.get(key) === runId) stopChat(key)
    return { ...failed(null), isDeclined: true }
  }
  // The conversation was replaced, or the window closed, while the question was up.
  if (sender.isDestroyed() || latestStart.get(key) !== runId) return failed('Starting was cancelled.')

  const session = new AgentSession({
    folder,
    mode: req.mode,
    model: typeof req.model === 'string' ? req.model : '',
    effort: isAgentEffort(req.effort) ? req.effort : null,
    resume: typeof req.resume === 'string' && SESSION_ID.test(req.resume) ? req.resume : null,
    emit: (event: AgentEvent) => {
      if (sender.isDestroyed()) return
      const envelope: AgentEnvelope = { chatId, runId, event }
      sender.send('agent:event', envelope)
    }
  })
  sessions.set(key, { runId, folder, session })
  try {
    return { runId, ...(await session.start()), error: null }
  } catch (err) {
    if (latestStart.get(key) === runId) stopChat(key)
    return failed((err as Error).message)
  }
}

/** Run a control request on a conversation's session, turning a failure into text. */
async function control(key: string, run: (session: AgentSession) => Promise<void>): Promise<{ error: string | null }> {
  const session = sessions.get(key)?.session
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
  const r = raw as { action?: unknown; message?: unknown; answers?: unknown; mode?: unknown; keep?: unknown } | null
  switch (r?.action) {
    case 'allow':
      return r.keep === undefined || (Array.isArray(r.keep) && r.keep.every(Number.isInteger))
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

  ipcMain.handle('agent:start', (event, chatId: unknown, raw: unknown) => {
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
    return start(chatId, raw, sender).catch((err: Error) => failed(err.message))
  })

  ipcMain.handle('agent:send', (event, chatId: unknown, raw: unknown) => {
    const session = sessions.get(keyOf(event.sender, chatId))?.session
    if (!session || session.closed) return { id: null, error: 'Claude is not running.' }
    const message = sanitizeMessage(raw)
    if (!message) return { id: null, error: "That message can't be sent." }
    return { id: session.send(message), error: null }
  })

  ipcMain.handle('agent:reply', (event, chatId: unknown, askId: unknown, reply: unknown) => {
    if (typeof askId === 'string' && isReply(reply)) sessions.get(keyOf(event.sender, chatId))?.session.reply(askId, reply)
  })

  ipcMain.handle('agent:interrupt', (event, chatId: unknown) => control(keyOf(event.sender, chatId), (s) => s.interrupt()))
  ipcMain.handle('agent:set-mode', (event, chatId: unknown, mode: unknown) =>
    isAgentMode(mode) ? control(keyOf(event.sender, chatId), (s) => s.setMode(mode)) : { error: 'Unknown mode.' }
  )
  ipcMain.handle('agent:set-model', (event, chatId: unknown, model: unknown) =>
    typeof model === 'string' ? control(keyOf(event.sender, chatId), (s) => s.setModel(model)) : { error: 'Unknown model.' }
  )
  ipcMain.handle('agent:set-effort', (event, chatId: unknown, effort: unknown) =>
    effort === null || isAgentEffort(effort) ? control(keyOf(event.sender, chatId), (s) => s.setEffort(effort)) : { error: 'Unknown effort.' }
  )
  ipcMain.handle('agent:notify', (event, chatId: unknown, notice: unknown) => {
    const folder = sessions.get(keyOf(event.sender, chatId))?.folder
    if (folder && isAgentNotice(notice)) notifyAgent(notice, folder, event.sender)
  })

  ipcMain.handle('agent:rewind', async (event, chatId: unknown, messageId: unknown) => {
    const session = sessions.get(keyOf(event.sender, chatId))?.session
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
  ipcMain.handle('agent:stop', (event, chatId: unknown) => stopChat(keyOf(event.sender, chatId)))
}
