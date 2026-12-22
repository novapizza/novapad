import { create } from 'zustand'
import {
  MAX_ATTACHMENTS, type AgentAttachment, type AgentEffort, type AgentEnvelope, type AgentMessageRequest, type AgentMode,
  type AgentNotice, type AgentReply, type AgentSessionSummary
} from '../../../shared/claudeAgent'
import { readAttachment } from '../utils/agentAttachments'
import {
  applyAgentEvent, EMPTY_TIMELINE, mayHaveChangedFiles, timelineFromHistory, type AgentTimeline
} from '../utils/agentTimeline'
import { PROJECT_PROVIDER } from '../utils/aiProjectContext'
import { useConfigStore } from './configStore'
import { useUIStore } from './uiStore'

/**
 * The agent panel's conversation. Claude Code itself runs in main (one per
 * window) and starts with the first message; this store holds what the panel
 * shows and survives the panel being closed.
 */

const TREE_REFRESH_DELAY_MS = 400

/** Saves what Claude should read; false when the user would rather not. */
export type SaveBeforeSend = (message: AgentMessageRequest) => Promise<boolean>

interface AgentState {
  folder: string | null
  timeline: AgentTimeline
  /** The running session; null when the next message has to start one. */
  runId: string | null
  isStarting: boolean
  /** A message is on its way: files being saved, or Claude Code starting. */
  isSending: boolean
  isLoadingHistory: boolean
  /** Messages typed while Claude works, sent one by one after each turn. */
  queue: AgentMessageRequest[]
  draft: string
  draftAttachments: AgentAttachment[]
  /** Whether a message says what's open and selected in the editor. */
  isContextShared: boolean
  sessions: AgentSessionSummary[]

  setDraft: (draft: string) => void
  setDraftAttachments: (attachments: AgentAttachment[]) => void
  /** Put picked, dropped or pasted files in the box. */
  attach: (files: File[]) => Promise<void>
  setContextShared: (isShared: boolean) => void
  /** How to put unsaved files on disk before a message; the panel knows. */
  setSaver: (save: SaveBeforeSend) => void
  /** Show this folder's conversation; another folder starts an empty one. */
  useFolder: (folder: string | null) => void
  ensureStarted: () => Promise<boolean>
  send: (message: AgentMessageRequest) => Promise<void>
  stop: () => Promise<void>
  reply: (askId: string, reply: AgentReply) => void
  setMode: (mode: AgentMode) => Promise<void>
  setModel: (model: string) => Promise<void>
  setEffort: (effort: AgentEffort | '') => Promise<void>
  rewind: (messageId: string) => Promise<void>
  newConversation: () => void
  loadSessions: () => Promise<void>
  openSession: (id: string) => Promise<void>
  renameSession: (id: string, title: string) => Promise<void>
  /** false when it didn't work, which the user has been told. */
  archiveSession: (id: string, isArchived: boolean) => Promise<boolean>
  onEvent: (envelope: AgentEnvelope) => void
}

const toast = (...args: Parameters<ReturnType<typeof useUIStore.getState>['addToast']>): void =>
  useUIStore.getState().addToast(...args)

/** Main shows it only while NovaPad isn't in front. */
function notify(notice: AgentNotice): void {
  if (useConfigStore.getState().aiClaudeNotify) void window.api.agent.notify(notice)
}

let treeTimer: ReturnType<typeof setTimeout> | null = null
function refreshTreeSoon(): void {
  if (treeTimer) clearTimeout(treeTimer)
  treeTimer = setTimeout(() => useUIStore.getState().refreshFolder(), TREE_REFRESH_DELAY_MS)
}

/** Concurrent callers (typing `/`, then sending) share one start. */
let starting: Promise<boolean> | null = null
/** Bumped when the conversation is replaced, so a late start is ignored. */
let generation = 0
let saveBeforeSend: SaveBeforeSend = () => Promise.resolve(true)

export const useAgentStore = create<AgentState>((set, get) => {
  const addError = (text: string): void =>
    set((s) => ({ timeline: applyAgentEvent({ ...s.timeline, isStopping: false }, { type: 'turn-end', error: text }) }))

  /** Whatever didn't get sent goes back in the box, attachments too. */
  const giveBack = (messages: AgentMessageRequest[]): void =>
    set((s) => ({
      draft: [...messages.map((m) => m.text), s.draft].filter(Boolean).join('\n'),
      draftAttachments: [...messages.flatMap((m) => m.attachments), ...s.draftAttachments]
    }))

  const reset = (timeline: AgentTimeline): void => {
    generation++
    starting = null
    giveBack(get().queue)
    void window.api.agent.stop()
    set({ timeline, runId: null, isStarting: false, isSending: false, isLoadingHistory: false, queue: [] })
  }

  const start = async (): Promise<boolean> => {
    const { folder, timeline } = get()
    if (!folder) return false
    const mine = generation
    const { mode } = timeline
    const { aiModel: model, aiClaudeEffort: effort } = useConfigStore.getState()
    set({ isStarting: true })
    const result = await window.api.agent
      .start({ folder, mode, model, effort: effort || null, resume: timeline.sessionId })
      .catch((err: Error) => ({ runId: null, commands: [], models: [], error: err.message, isDeclined: false }))
    if (mine !== generation) return false
    if (!result.runId) {
      set({ isStarting: false })
      if (!result.isDeclined) addError(result.error ?? "Claude Code didn't start.")
      return false
    }
    // Changed while it was starting: that choice counts before anything runs.
    const { aiModel, aiClaudeEffort } = useConfigStore.getState()
    const wanted = { mode: get().timeline.mode, model: aiModel, effort: aiClaudeEffort }
    const late = [
      wanted.mode !== mode ? await window.api.agent.setMode(wanted.mode) : null,
      wanted.model !== model ? await window.api.agent.setModel(wanted.model) : null,
      wanted.effort !== effort ? await window.api.agent.setEffort(wanted.effort || null) : null
    ].find((r) => r?.error)
    if (mine !== generation) return false
    if (late) {
      void window.api.agent.stop()
      set({ isStarting: false })
      addError(late.error ?? "Claude Code didn't start.")
      return false
    }
    set((s) => ({
      runId: result.runId,
      isStarting: false,
      timeline: { ...s.timeline, commands: result.commands }
    }))
    return true
  }

  /** Save, start and send, in that order. Anything that stops it gives the message back. */
  const deliver = async (message: AgentMessageRequest): Promise<void> => {
    const mine = generation
    set({ isSending: true })
    const isReady = (await saveBeforeSend(message)) && mine === generation && (await get().ensureStarted())
    if (!isReady || mine !== generation) {
      giveBack([message, ...(mine === generation ? get().queue : [])])
      if (mine === generation) set({ isSending: false, queue: [] })
      return
    }
    const { id, error } = await window.api.agent.send(message)
    if (mine !== generation) return
    if (!id) {
      giveBack([message, ...get().queue])
      // The session is gone; the next message starts it again.
      set({ isSending: false, queue: [], runId: null })
      addError(error ?? "The message couldn't be sent.")
      return
    }
    set((s) => ({
      isSending: false,
      timeline: applyAgentEvent(s.timeline, { type: 'user', id, text: message.text, files: message.attachments.map((a) => a.name) })
    }))
  }

  return {
    folder: null,
    timeline: EMPTY_TIMELINE,
    runId: null,
    isStarting: false,
    isSending: false,
    isLoadingHistory: false,
    queue: [],
    draft: '',
    draftAttachments: [],
    isContextShared: true,
    sessions: [],

    setDraft: (draft) => set({ draft }),
    setDraftAttachments: (draftAttachments) => set({ draftAttachments }),
    setContextShared: (isContextShared) => set({ isContextShared }),

    attach: async (files) => {
      const failed: string[] = []
      // One by one: each has to know how much room the ones before it left.
      for (const file of files) {
        const path = window.api.file.pathForFile(file) || null
        const { draftAttachments: already } = get()
        if (path && already.some((a) => a.path === path)) continue
        if (already.length >= MAX_ATTACHMENTS) {
          toast(`A message takes up to ${MAX_ATTACHMENTS} files`, 'warn', { detail: 'Send these first, then attach the rest' })
          break
        }
        try {
          const isFolder = path !== null && (await window.api.file.stat(path)).isDir
          const added = await readAttachment(file, { path, isFolder }, already)
          if (added) set((s) => ({ draftAttachments: [...s.draftAttachments, added] }))
          else failed.push(file.name)
        } catch {
          failed.push(file.name)
        }
      }
      if (failed.length > 0) toast(`Couldn't attach ${failed.join(', ')}`, 'warn', { detail: 'Save it to disk, then attach that file' })
    },

    setSaver: (save) => {
      saveBeforeSend = save
    },

    useFolder: (folder) => {
      if (get().folder === folder) return
      const hadSession = get().folder !== null
      set({ folder, sessions: [] })
      if (hadSession) reset(EMPTY_TIMELINE)
    },

    ensureStarted: () => {
      if (get().runId) return Promise.resolve(true)
      if (!starting) {
        const attempt = start().finally(() => {
          if (starting === attempt) starting = null
        })
        starting = attempt
      }
      return starting
    },

    send: async (message) => {
      if (get().timeline.isBusy || get().isSending) set((s) => ({ queue: [...s.queue, message] }))
      else await deliver(message)
    },

    stop: async () => {
      const { queue, timeline } = get()
      if (!timeline.isBusy) return
      // Queued words go back to the box instead of starting the next turn.
      giveBack(queue)
      set({ queue: [], timeline: { ...timeline, isStopping: true } })
      const { error } = await window.api.agent.interrupt()
      if (!error) return
      set((s) => ({ timeline: { ...s.timeline, isStopping: false } }))
      toast("Couldn't stop Claude", 'error', { detail: error })
    },

    reply: (askId, reply) => {
      // Declining without a reason also ends the turn (agentSession.ts).
      if (reply.action === 'deny' && !reply.message?.trim()) {
        set((s) => ({ timeline: { ...s.timeline, isStopping: true } }))
      }
      void window.api.agent.reply(askId, reply)
    },

    setMode: async (mode) => {
      const previous = get().timeline.mode
      set((s) => ({ timeline: { ...s.timeline, mode } }))
      // Not running yet: start() carries the choice.
      if (!get().runId) return
      const { error } = await window.api.agent.setMode(mode)
      if (!error) return
      set((s) => ({ timeline: { ...s.timeline, mode: previous } }))
      toast("Couldn't change the mode", 'error', { detail: error })
    },

    setModel: async (model) => {
      useConfigStore.getState().setProp('aiModel', model)
      if (!get().runId) return
      const { error } = await window.api.agent.setModel(model)
      if (error) toast("Couldn't change the model", 'error', { detail: error })
    },

    setEffort: async (effort) => {
      useConfigStore.getState().setProp('aiClaudeEffort', effort)
      if (!get().runId) return
      const { error } = await window.api.agent.setEffort(effort || null)
      if (error) toast("Couldn't change the effort", 'error', { detail: error })
    },

    rewind: async (messageId) => {
      const isSure = await window.api.dialog.confirm(
        'Undo the file changes Claude made since this message?',
        "Files go back to how they were before it. Changes made by commands Claude ran aren't undone.",
        'Undo changes'
      )
      if (!isSure || !(await get().ensureStarted())) return
      const { error } = await window.api.agent.rewind(messageId)
      if (error) toast("Couldn't undo the changes", 'error', { detail: error })
      else {
        toast('Changes undone', 'success')
        refreshTreeSoon()
      }
    },

    newConversation: () => reset({ ...EMPTY_TIMELINE, mode: get().timeline.mode, commands: get().timeline.commands }),

    loadSessions: async () => {
      const { folder } = get()
      if (!folder) return
      const sessions = await window.api.agent.sessions(folder)
      if (get().folder === folder) set({ sessions })
    },

    openSession: async (id) => {
      const { folder, timeline } = get()
      if (!folder || timeline.sessionId === id) return
      const mine = generation
      set({ isLoadingHistory: true })
      const { events, error } = await window.api.agent.history(folder, id)
      if (mine !== generation) return
      set({ isLoadingHistory: false })
      if (error) {
        toast("Couldn't open the conversation", 'error', { detail: error })
        return
      }
      const { mode, commands } = get().timeline
      reset({ ...timelineFromHistory(events, mode, id), commands })
    },

    renameSession: async (id, title) => {
      const { folder } = get()
      if (!folder) return
      const { error } = await window.api.agent.renameSession(folder, id, title)
      if (error) toast("Couldn't rename the conversation", 'error', { detail: error })
      await get().loadSessions()
    },

    archiveSession: async (id, isArchived) => {
      const { folder } = get()
      if (!folder) return false
      const { error } = await window.api.agent.archiveSession(folder, id, isArchived)
      if (error) toast(isArchived ? "Couldn't archive the conversation" : "Couldn't restore the conversation", 'error', { detail: error })
      await get().loadSessions()
      return !error
    },

    onEvent: ({ runId, event }) => {
      const state = get()
      // While starting, the run's id isn't known here yet.
      if (runId !== state.runId && !(state.isStarting && event.type === 'commands')) return
      if (mayHaveChangedFiles(state.timeline, event)) refreshTreeSoon()
      const timeline = applyAgentEvent(state.timeline, event)
      if (event.type === 'ask') notify('ask')
      // Claude Code falls back to asking where Auto isn't offered (the model, or an admin).
      if (event.type === 'mode' && event.mode === 'default' && state.timeline.mode === 'auto') {
        toast("Auto-approve isn't available here", 'warn', { detail: 'Claude will ask before edits and commands. Try another model.' })
      }
      if (event.type === 'closed') {
        if (state.timeline.isBusy) notify('failed')
        giveBack(state.queue)
        set({ timeline, runId: null, queue: [] })
        return
      }
      const [next, ...rest] = state.queue
      if (event.type !== 'turn-end' || !next) {
        if (event.type === 'turn-end' && !state.timeline.isStopping) notify(event.error ? 'failed' : 'done')
        set({ timeline })
        return
      }
      set({ timeline, queue: rest })
      void deliver(next)
    }
  }
})

/** Claude must not go on working where the panel can no longer show or stop it. */
useUIStore.subscribe(({ workspaceFolder }) => {
  const { folder, useFolder: showFolder } = useAgentStore.getState()
  if (folder !== null && workspaceFolder !== folder) showFolder(workspaceFolder)
})
useConfigStore.subscribe(({ aiEnabled, aiProvider }) => {
  const { runId, isStarting, newConversation } = useAgentStore.getState()
  if ((runId || isStarting) && (!aiEnabled || aiProvider !== PROJECT_PROVIDER)) newConversation()
})
