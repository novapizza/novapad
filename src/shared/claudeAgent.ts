/**
 * Messages between the Claude agent panel (renderer) and the Claude Code
 * session in main. Plain data only: SDK objects never cross the bridge.
 */

/** The modes the panel offers. Claude Code has more; main refuses them. */
export const AGENT_MODES = ['default', 'acceptEdits', 'auto', 'plan'] as const
export type AgentMode = (typeof AGENT_MODES)[number]

export function isAgentMode(value: unknown): value is AgentMode {
  return typeof value === 'string' && (AGENT_MODES as readonly string[]).includes(value)
}

/** How hard Claude thinks. A model may offer only some of these, or none. */
export const AGENT_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type AgentEffort = (typeof AGENT_EFFORTS)[number]

export function isAgentEffort(value: unknown): value is AgentEffort {
  return typeof value === 'string' && (AGENT_EFFORTS as readonly string[]).includes(value)
}

/** What a system notification can be about. */
export type AgentNotice = 'ask' | 'done' | 'failed'

/** How full the conversation is. Claude Code summarizes it when it gets full. */
export interface AgentContextUse {
  percent: number
  usedTokens: number
  maxTokens: number
}

export interface AgentCommand {
  name: string
  description: string
  argumentHint: string
}

export interface AgentModel {
  id: string
  displayName: string
}

export interface AgentMcpServer {
  name: string
  status: string
}

export interface AgentSessionSummary {
  id: string
  title: string
  lastModified: number
}

/** A file change to review: the whole file before and after. */
export interface AgentFileDiff {
  path: string
  before: string
  after: string
}

export interface AgentQuestion {
  question: string
  header: string
  multiSelect: boolean
  options: { label: string; description: string }[]
}

/** Something Claude waits for the user to decide. */
export type AgentAsk = { id: string } & (
  | {
      kind: 'permission'
      tool: string
      /** NovaPad's words for the action, never the model's. */
      title: string
      /** What Claude says it is for: untrusted, shown as such. */
      claim: string
      /** Where it really acts, when that isn't what the input says. */
      warning: string | null
      /** The whole command, URL or other input, as text. */
      detail: string
      diff: AgentFileDiff | null
      /** The diff's blocks can be taken one by one. */
      canPick: boolean
      /** What "don't ask again" would cover; null when it can't be offered. */
      alwaysLabel: string | null
    }
  | { kind: 'question'; questions: AgentQuestion[] }
  | { kind: 'plan'; plan: string }
)

export type AgentReply =
  /** `keep`: only these blocks of the diff (changeBlocks.ts), when not all. */
  | { action: 'allow'; keep?: number[] }
  | { action: 'always' }
  | { action: 'deny'; message?: string }
  | { action: 'answer'; answers: Record<string, string> }
  | { action: 'approve-plan'; mode: Exclude<AgentMode, 'plan'> }

export type AgentEvent =
  /** `files`: the names of what was attached. */
  | { type: 'user'; id: string; text: string; files: string[] }
  | { type: 'text-delta'; text: string }
  /** The whole text block; replaces what its deltas built up. */
  | { type: 'text'; text: string }
  | { type: 'thinking' }
  | { type: 'tool'; id: string; tool: string; title: string; detail: string; path: string | null; nested: boolean }
  | { type: 'tool-result'; id: string; isError: boolean; text: string; patch: string[] }
  | { type: 'ask'; ask: AgentAsk }
  | { type: 'ask-closed'; id: string }
  | { type: 'notice'; text: string }
  | { type: 'mode'; mode: AgentMode }
  | { type: 'commands'; commands: AgentCommand[] }
  | { type: 'session'; sessionId: string; mcpServers: AgentMcpServer[]; skillCount: number }
  | ({ type: 'context' } & AgentContextUse)
  | { type: 'turn-end'; error: string | null }
  /** The Claude Code process ended; the next message starts it again. */
  | { type: 'closed'; error: string | null }

/** Conversations open at once in a window. Each one is a running Claude Code. */
export const MAX_CHATS = 5

/** The panel names its conversations; main keeps one session for each. */
export function isChatId(value: unknown): value is string {
  return typeof value === 'string' && /^chat-\d{1,9}$/.test(value)
}

export interface AgentEnvelope {
  chatId: string
  /** Which start() this belongs to, so events from a replaced session are dropped. */
  runId: string
  event: AgentEvent
}

export interface AgentStartRequest {
  folder: string
  mode: AgentMode
  model: string
  /** null: whatever Claude Code would use. */
  effort: AgentEffort | null
  resume: string | null
}

export interface AgentStartResult {
  runId: string | null
  commands: AgentCommand[]
  models: AgentModel[]
  error: string | null
  /** The user declined to trust the folder: not an error to show. */
  isDeclined?: boolean
}

/** What the folder has checked out: a branch, or a commit's short hash. */
export interface GitBranch {
  name: string
  isDetached: boolean
}

export const MAX_ATTACHMENTS = 10
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const
export type ImageType = (typeof IMAGE_TYPES)[number]

export function isImageType(value: unknown): value is ImageType {
  return (IMAGE_TYPES as readonly unknown[]).includes(value)
}

/** What was put in a message besides its text. `data` is base64, no data: prefix. */
export type AgentAttachment = {
  name: string
  /** null when it was pasted and is not on disk. */
  path: string | null
} & (
  | { kind: 'image'; mediaType: ImageType; data: string }
  | { kind: 'pdf'; data: string }
  | { kind: 'text'; text: string }
  /** Named only: too big or not readable as text, or a folder. Claude opens it from its path. */
  | { kind: 'path'; path: string }
)

/** What the editor shows, sent with a message. Lines are 1-based. */
export interface AgentEditorContext {
  path: string | null
  title: string
  startLine: number | null
  endLine: number | null
  /** Only when Claude can't read it from disk: an unsaved or untitled file. */
  text: string | null
}

export interface AgentMessageRequest {
  text: string
  attachments: AgentAttachment[]
  context: AgentEditorContext | null
}
