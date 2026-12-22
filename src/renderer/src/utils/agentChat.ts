import type { AgentAttachment, AgentMessageRequest } from '../../../shared/claudeAgent'
import { EMPTY_TIMELINE, type AgentTimeline } from './agentTimeline'

/** What the user has filled in on a card, kept so looking at another conversation doesn't lose it. */
export interface AskDraft {
  /** Parts of an edit to leave out. */
  skipped: readonly number[]
  reason: string
  /** By question: the options picked, and the user's own words. */
  picked: Record<string, string[]>
  other: Record<string, string>
}

export const EMPTY_ASK_DRAFT: AskDraft = { skipped: [], reason: '', picked: {}, other: {} }

/** One open conversation of the agent panel. No store or DOM imports, so vitest can load it. */
export interface AgentChat {
  id: string
  /** The name it was stored under, or null: its first message names it. */
  title: string | null
  timeline: AgentTimeline
  /** The running session; null when the next message has to start one. */
  runId: string | null
  isStarting: boolean
  /** On its way to Claude: files being saved, or Claude Code starting. */
  sending: AgentMessageRequest | null
  isLoadingHistory: boolean
  /** Messages typed while Claude works, sent one by one after each turn. */
  queue: AgentMessageRequest[]
  draft: string
  draftAttachments: AgentAttachment[]
  askDrafts: Record<string, AskDraft>
  /** Claude finished while another conversation was in front. */
  hasNews: boolean
}

export const EMPTY_CHAT: Omit<AgentChat, 'id'> = {
  title: null,
  timeline: EMPTY_TIMELINE,
  runId: null,
  isStarting: false,
  sending: null,
  isLoadingHistory: false,
  queue: [],
  draft: '',
  draftAttachments: [],
  askDrafts: {},
  hasNews: false
}

/** Whatever didn't get sent goes back in the box, attachments too. */
export function mergeUnsent(chat: AgentChat): Pick<AgentChat, 'sending' | 'queue' | 'draft' | 'draftAttachments'> {
  const messages = [...(chat.sending ? [chat.sending] : []), ...chat.queue]
  return {
    sending: null,
    queue: [],
    draft: [...messages.map((m) => m.text), chat.draft].filter(Boolean).join('\n'),
    draftAttachments: [...messages.flatMap((m) => m.attachments), ...chat.draftAttachments]
  }
}

/** Nothing said yet, so another conversation may take its place. */
export const isBlankChat = ({ timeline, sending, isLoadingHistory }: AgentChat): boolean =>
  timeline.items.length === 0 && !sending && !isLoadingHistory

export type ChatStatus = 'asking' | 'working' | 'news' | 'idle'

export function chatStatus({ timeline, sending, hasNews }: AgentChat): ChatStatus {
  if (timeline.asks.length > 0) return 'asking'
  if (timeline.isBusy || sending) return 'working'
  return hasNews ? 'news' : 'idle'
}

export function chatTitle({ title, timeline }: AgentChat): string {
  if (title) return title
  const first = timeline.items.find((i) => i.kind === 'user')
  if (first?.kind !== 'user') return 'New conversation'
  return first.text.split('\n').find((l) => l.trim())?.trim() || first.files.join(', ') || 'New conversation'
}
