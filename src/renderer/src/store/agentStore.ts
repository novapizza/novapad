import { create } from 'zustand'
import {
  MAX_ATTACHMENTS, MAX_CHATS, type AgentAttachment, type AgentEffort, type AgentEnvelope, type AgentMessageRequest,
  type AgentMode, type AgentNotice, type AgentReply, type AgentSessionSummary
} from '../../../shared/claudeAgent'
import { readAttachment } from '../utils/agentAttachments'
import { EMPTY_ASK_DRAFT, EMPTY_CHAT, isBlankChat, mergeUnsent, type AgentChat, type AskDraft } from '../utils/agentChat'
import { applyAgentEvent, EMPTY_TIMELINE, mayHaveChangedFiles, timelineFromHistory } from '../utils/agentTimeline'
import { PROJECT_PROVIDER } from '../utils/aiProjectContext'
import { useConfigStore } from './configStore'
import { useUIStore } from './uiStore'

/**
 * The agent panel's conversations. Claude Code itself runs in main, one for
 * each conversation, and starts with the first message; this store holds what
 * the panel shows and survives the panel being closed. Actions work on the
 * conversation in front unless they name one.
 */

const TREE_REFRESH_DELAY_MS = 400

/** Saves what Claude should read; false when the user would rather not. */
export type SaveBeforeSend = (message: AgentMessageRequest) => Promise<boolean>

interface AgentState {
  folder: string | null
  /** Never empty. */
  chats: AgentChat[]
  activeId: string
  /** Whether a message says what's open and selected in the editor. */
  isContextShared: boolean
  sessions: AgentSessionSummary[]

  setDraft: (draft: string) => void
  setDraftAttachments: (attachments: AgentAttachment[]) => void
  setAskDraft: (askId: string, change: Partial<AskDraft>) => void
  /** Put picked, dropped or pasted files in the box. */
  attach: (files: File[]) => Promise<void>
  setContextShared: (isShared: boolean) => void
  /** How to put unsaved files on disk before a message; the panel knows. */
  setSaver: (save: SaveBeforeSend) => void
  /** Show this folder's conversations; another folder starts an empty one. */
  useFolder: (folder: string | null) => void
  ensureStarted: () => Promise<boolean>
  send: (message: AgentMessageRequest) => Promise<void>
  stop: () => Promise<void>
  reply: (askId: string, reply: AgentReply) => void
  setMode: (mode: AgentMode) => Promise<void>
  setModel: (model: string) => Promise<void>
  setEffort: (effort: AgentEffort | '') => Promise<void>
  rewind: (messageId: string) => Promise<void>
  /** Next to the ones that are open; those go on working. */
  newConversation: () => void
  showChat: (chatId: string) => void
  /** Asks first when Claude is still working in it. */
  closeChat: (chatId: string) => Promise<void>
  /** Stop everything and start over with one empty conversation. */
  closeAllChats: () => void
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
function notify(chatId: string, notice: AgentNotice): void {
  if (useConfigStore.getState().aiClaudeNotify) void window.api.agent.notify(chatId, notice)
}

let treeTimer: ReturnType<typeof setTimeout> | null = null
function refreshTreeSoon(): void {
  if (treeTimer) clearTimeout(treeTimer)
  treeTimer = setTimeout(() => useUIStore.getState().refreshFolder(), TREE_REFRESH_DELAY_MS)
}

/** Concurrent callers (typing `/`, then sending) share one start. */
const starting = new Map<string, Promise<boolean>>()
let saveBeforeSend: SaveBeforeSend = () => Promise.resolve(true)

let chatCount = 0
/** An id is never used twice, so anything late for a closed conversation finds none. */
const newChat = (change: Partial<AgentChat> = {}): AgentChat => ({
  ...EMPTY_CHAT,
  timeline: { ...EMPTY_TIMELINE, mode: useConfigStore.getState().aiClaudeMode },
  ...change,
  id: `chat-${++chatCount}`
})

export const useAgentStore = create<AgentState>((set, get) => {
  const chatOf = (id: string): AgentChat | undefined => get().chats.find((c) => c.id === id)
  const active = (): AgentChat => activeChat(get())

  const update = (id: string, change: (chat: AgentChat) => Partial<AgentChat>): void =>
    set((s) => ({ chats: s.chats.map((c) => (c.id === id ? { ...c, ...change(c) } : c)) }))
  const updateActive = (change: (chat: AgentChat) => Partial<AgentChat>): void => update(get().activeId, change)

  const addError = (id: string, text: string): void =>
    update(id, (c) => ({ timeline: applyAgentEvent({ ...c.timeline, isStopping: false }, { type: 'turn-end', error: text }) }))

  const hasRoom = (): boolean => {
    if (get().chats.length < MAX_CHATS) return true
    toast(`Up to ${MAX_CHATS} conversations can be open`, 'warn', { detail: 'Close one, then try again' })
    return false
  }

  const start = async (id: string): Promise<boolean> => {
    const { folder } = get()
    const chat = chatOf(id)
    if (!folder || !chat) return false
    const { mode, sessionId } = chat.timeline
    const { aiModel: model, aiClaudeEffort: effort } = useConfigStore.getState()
    update(id, () => ({ isStarting: true }))
    const result = await window.api.agent
      .start(id, { folder, mode, model, effort: effort || null, resume: sessionId })
      .catch((err: Error) => ({ runId: null, commands: [], models: [], error: err.message, isDeclined: false }))
    const now = chatOf(id)
    if (!now) {
      // Closed before main knew of it, so that stop found nothing to stop.
      void window.api.agent.stop(id)
      return false
    }
    if (!result.runId) {
      update(id, () => ({ isStarting: false }))
      if (!result.isDeclined) addError(id, result.error ?? "Claude Code didn't start.")
      return false
    }
    // Changed while it was starting: that choice counts before anything runs.
    const { aiModel, aiClaudeEffort } = useConfigStore.getState()
    const wanted = { mode: now.timeline.mode, model: aiModel, effort: aiClaudeEffort }
    const late = [
      wanted.mode !== mode ? await window.api.agent.setMode(id, wanted.mode) : null,
      wanted.model !== model ? await window.api.agent.setModel(id, wanted.model) : null,
      wanted.effort !== effort ? await window.api.agent.setEffort(id, wanted.effort || null) : null
    ].find((r) => r?.error)
    if (!chatOf(id)) return false
    if (late) {
      void window.api.agent.stop(id)
      update(id, () => ({ isStarting: false }))
      addError(id, late.error ?? "Claude Code didn't start.")
      return false
    }
    update(id, (c) => ({ runId: result.runId, isStarting: false, timeline: { ...c.timeline, commands: result.commands } }))
    return true
  }

  const ensureStarted = (id: string): Promise<boolean> => {
    if (chatOf(id)?.runId) return Promise.resolve(true)
    const running = starting.get(id)
    if (running) return running
    const attempt = start(id).finally(() => starting.delete(id))
    starting.set(id, attempt)
    return attempt
  }

  /** Save, start and send, in that order. Anything that stops it gives the message back. */
  const deliver = async (id: string, message: AgentMessageRequest): Promise<void> => {
    update(id, () => ({ sending: message }))
    const isReady = (await saveBeforeSend(message)) && chatOf(id) !== undefined && (await ensureStarted(id))
    if (!isReady) {
      update(id, mergeUnsent)
      return
    }
    const { id: messageId, error } = await window.api.agent.send(id, message)
    if (!messageId) {
      // The session is gone; the next message starts it again.
      update(id, (c) => ({ ...mergeUnsent(c), runId: null }))
      addError(id, error ?? "The message couldn't be sent.")
      return
    }
    update(id, (c) => ({
      sending: null,
      timeline: applyAgentEvent(c.timeline, { type: 'user', id: messageId, text: message.text, files: message.attachments.map((a) => a.name) })
    }))
  }

  /** The model and effort are one choice for all conversations. */
  const tellRunning = async (tell: (chatId: string) => Promise<{ error: string | null }>, problem: string): Promise<void> => {
    const answers = await Promise.all(get().chats.filter((c) => c.runId).map((c) => tell(c.id)))
    const error = answers.find((a) => a.error)?.error
    if (error) toast(problem, 'error', { detail: error })
  }

  const first = newChat()
  return {
    folder: null,
    chats: [first],
    activeId: first.id,
    isContextShared: true,
    sessions: [],

    setDraft: (draft) => updateActive(() => ({ draft })),
    setDraftAttachments: (draftAttachments) => updateActive(() => ({ draftAttachments })),
    setAskDraft: (askId, change) =>
      updateActive((c) => ({ askDrafts: { ...c.askDrafts, [askId]: { ...(c.askDrafts[askId] ?? EMPTY_ASK_DRAFT), ...change } } })),
    setContextShared: (isContextShared) => set({ isContextShared }),

    attach: async (files) => {
      const { id } = active()
      const failed: string[] = []
      // One by one: each has to know how much room the ones before it left.
      for (const file of files) {
        const path = window.api.file.pathForFile(file) || null
        const already = chatOf(id)?.draftAttachments
        if (!already) return
        if (path && already.some((a) => a.path === path)) continue
        if (already.length >= MAX_ATTACHMENTS) {
          toast(`A message takes up to ${MAX_ATTACHMENTS} files`, 'warn', { detail: 'Send these first, then attach the rest' })
          break
        }
        try {
          const isFolder = path !== null && (await window.api.file.stat(path)).isDir
          const added = await readAttachment(file, { path, isFolder }, already)
          if (added) update(id, (c) => ({ draftAttachments: [...c.draftAttachments, added] }))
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
      const { folder: previous, closeAllChats } = get()
      if (previous === folder) return
      set({ folder, sessions: [] })
      if (previous !== null) closeAllChats()
    },

    ensureStarted: () => ensureStarted(get().activeId),

    send: async (message) => {
      const { id, timeline, sending } = active()
      if (timeline.isBusy || sending) update(id, (c) => ({ queue: [...c.queue, message] }))
      else await deliver(id, message)
    },

    stop: async () => {
      const { id, timeline } = active()
      if (!timeline.isBusy) return
      // Queued words go back to the box instead of starting the next turn.
      update(id, (c) => ({ ...mergeUnsent(c), timeline: { ...c.timeline, isStopping: true } }))
      const { error } = await window.api.agent.interrupt(id)
      if (!error) return
      update(id, (c) => ({ timeline: { ...c.timeline, isStopping: false } }))
      toast("Couldn't stop Claude", 'error', { detail: error })
    },

    reply: (askId, reply) => {
      // Declining without a reason also ends the turn (agentSession.ts).
      if (reply.action === 'deny' && !reply.message?.trim()) {
        updateActive((c) => ({ timeline: { ...c.timeline, isStopping: true } }))
      }
      void window.api.agent.reply(get().activeId, askId, reply)
    },

    setMode: async (mode) => {
      const { id, runId, timeline } = active()
      update(id, (c) => ({ timeline: { ...c.timeline, mode } }))
      // Only what the user picks is kept for next time, not a change Claude Code makes.
      const remember = (): void => useConfigStore.getState().setProp('aiClaudeMode', mode)
      // Not running yet: start() carries the choice.
      if (!runId) return remember()
      const { error } = await window.api.agent.setMode(id, mode)
      if (!error) return remember()
      update(id, (c) => ({ timeline: { ...c.timeline, mode: timeline.mode } }))
      toast("Couldn't change the mode", 'error', { detail: error })
    },

    setModel: async (model) => {
      useConfigStore.getState().setProp('aiModel', model)
      await tellRunning((id) => window.api.agent.setModel(id, model), "Couldn't change the model")
    },

    setEffort: async (effort) => {
      useConfigStore.getState().setProp('aiClaudeEffort', effort)
      await tellRunning((id) => window.api.agent.setEffort(id, effort || null), "Couldn't change the effort")
    },

    rewind: async (messageId) => {
      const { id } = active()
      const isSure = await window.api.dialog.confirm(
        'Undo the file changes Claude made since this message?',
        "Files go back to how they were before it, so later changes to them by you or another conversation are lost too. Changes made by commands Claude ran aren't undone.",
        'Undo changes'
      )
      if (!isSure || !(await ensureStarted(id))) return
      const { error } = await window.api.agent.rewind(id, messageId)
      if (error) toast("Couldn't undo the changes", 'error', { detail: error })
      else {
        toast('Changes undone', 'success')
        refreshTreeSoon()
      }
    },

    newConversation: () => {
      if (!hasRoom()) return
      const { mode, commands } = active().timeline
      const chat = newChat({ timeline: { ...EMPTY_TIMELINE, mode, commands } })
      set((s) => ({ chats: [...s.chats, chat], activeId: chat.id }))
    },

    showChat: (chatId) => {
      if (!chatOf(chatId)) return
      set({ activeId: chatId })
      update(chatId, () => ({ hasNews: false }))
    },

    closeChat: async (chatId) => {
      const chat = chatOf(chatId)
      if (!chat) return
      if (chat.timeline.isBusy || chat.sending) {
        const isSure = await window.api.dialog.confirm(
          'Stop Claude and close this conversation?',
          'Claude is still working in it. You can open it again from Past conversations.',
          'Stop and close'
        )
        if (!isSure || !chatOf(chatId)) return
      }
      void window.api.agent.stop(chatId)
      const { chats, activeId } = get()
      const at = chats.findIndex((c) => c.id === chatId)
      const left = chats.filter((c) => c.id !== chatId)
      const rest = left.length > 0 ? left : [newChat()]
      set({ chats: rest })
      if (activeId === chatId) get().showChat(rest[Math.min(at, rest.length - 1)].id)
    },

    closeAllChats: () => {
      const { chats } = get()
      chats.forEach((c) => void window.api.agent.stop(c.id))
      // What was typed isn't lost with the conversations.
      const unsent = chats.map(mergeUnsent)
      const chat = newChat({
        draft: unsent.map((u) => u.draft).filter(Boolean).join('\n'),
        draftAttachments: unsent.flatMap((u) => u.draftAttachments)
      })
      set({ chats: [chat], activeId: chat.id })
    },

    loadSessions: async () => {
      const { folder } = get()
      if (!folder) return
      const sessions = await window.api.agent.sessions(folder)
      if (get().folder === folder) set({ sessions })
    },

    openSession: async (id) => {
      const { folder, chats, sessions, showChat } = get()
      if (!folder) return
      const open = chats.find((c) => c.timeline.sessionId === id)
      if (open) {
        showChat(open.id)
        return
      }
      const current = active()
      const isReplacing = isBlankChat(current)
      if (!isReplacing && !hasRoom()) return
      const { mode, commands } = current.timeline
      const { draft, draftAttachments } = current
      const chat = newChat({
        isLoadingHistory: true,
        title: sessions.find((s) => s.id === id)?.title ?? null,
        timeline: { ...EMPTY_TIMELINE, mode, commands, sessionId: id },
        ...(isReplacing ? { draft, draftAttachments } : {})
      })
      if (isReplacing) void window.api.agent.stop(current.id)
      set({ chats: isReplacing ? chats.map((c) => (c.id === current.id ? chat : c)) : [...chats, chat], activeId: chat.id })

      const { events, error } = await window.api.agent.history(folder, id)
      if (!chatOf(chat.id)) return
      if (error) {
        toast("Couldn't open the conversation", 'error', { detail: error })
        update(chat.id, () => ({ isLoadingHistory: false, title: null, timeline: { ...EMPTY_TIMELINE, mode, commands } }))
        if (!isReplacing) await get().closeChat(chat.id)
        return
      }
      update(chat.id, (c) => ({ isLoadingHistory: false, timeline: { ...timelineFromHistory(events, c.timeline.mode, id), commands } }))
    },

    renameSession: async (id, title) => {
      const { folder } = get()
      if (!folder) return
      const { error } = await window.api.agent.renameSession(folder, id, title)
      if (error) toast("Couldn't rename the conversation", 'error', { detail: error })
      else set((s) => ({ chats: s.chats.map((c) => (c.timeline.sessionId === id ? { ...c, title } : c)) }))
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

    onEvent: ({ chatId, runId, event }) => {
      const chat = chatOf(chatId)
      if (!chat) return
      // While starting, the run's id isn't known here yet.
      if (runId !== chat.runId && !(chat.isStarting && event.type === 'commands')) return
      if (mayHaveChangedFiles(chat.timeline, event)) refreshTreeSoon()
      const timeline = applyAgentEvent(chat.timeline, event)
      const news = { hasNews: chat.hasNews || chatId !== get().activeId }
      // Claude Code falls back to asking where Auto isn't offered (the model, or an admin).
      if (event.type === 'mode' && event.mode === 'default' && chat.timeline.mode === 'auto') {
        toast("Auto-approve isn't available here", 'warn', { detail: 'Claude will ask before edits and commands. Try another model.' })
      }
      if (event.type === 'closed') {
        if (chat.timeline.isBusy) notify(chatId, 'failed')
        update(chatId, (c) => ({ ...(chat.timeline.isBusy ? news : {}), ...(c.sending ? {} : mergeUnsent(c)), timeline, runId: null }))
        return
      }
      if (event.type !== 'turn-end') {
        if (event.type === 'ask') notify(chatId, 'ask')
        update(chatId, () => ({ timeline }))
        return
      }
      const [next, ...queue] = chat.queue
      if (next) {
        update(chatId, () => ({ timeline, queue }))
        void deliver(chatId, next)
        return
      }
      if (!chat.timeline.isStopping) notify(chatId, event.error ? 'failed' : 'done')
      update(chatId, () => ({ timeline, ...news }))
    }
  }
})

const activeChat = ({ chats, activeId }: AgentState): AgentChat => chats.find((c) => c.id === activeId) ?? chats[0]

/** Something of the conversation in front. */
export const useAgentChat = <T>(select: (chat: AgentChat) => T): T => useAgentStore((s) => select(activeChat(s)))

/** Claude must not go on working where the panel can no longer show or stop it. */
useUIStore.subscribe(({ workspaceFolder }) => {
  const { folder, useFolder: showFolder } = useAgentStore.getState()
  if (folder !== null && workspaceFolder !== folder) showFolder(workspaceFolder)
})
/** The first conversation is made before the settings are read. */
useConfigStore.subscribe(({ loaded, aiClaudeMode: mode }, previous) => {
  if (!loaded || previous.loaded) return
  useAgentStore.setState(({ chats }) => ({
    chats: chats.map((c) => (isBlankChat(c) && !c.runId && !c.isStarting ? { ...c, timeline: { ...c.timeline, mode } } : c))
  }))
})
useConfigStore.subscribe(({ aiEnabled, aiProvider }) => {
  const { chats, closeAllChats } = useAgentStore.getState()
  if (chats.some((c) => c.runId || c.isStarting) && (!aiEnabled || aiProvider !== PROJECT_PROVIDER)) closeAllChats()
})
