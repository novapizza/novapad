import type {
  AgentAsk, AgentCommand, AgentContextUse, AgentEvent, AgentMcpServer, AgentMode
} from '../../../shared/claudeAgent'

/**
 * The agent panel's conversation as plain data: each event from main gives a
 * new state. No store or DOM imports, so vitest can load it.
 */

export type TimelineItem =
  | { kind: 'user'; id: string; text: string; files: string[] }
  | { kind: 'text'; id: string; text: string; isStreaming: boolean }
  | {
      kind: 'tool'
      id: string
      tool: string
      title: string
      detail: string
      path: string | null
      nested: boolean
      status: 'running' | 'done' | 'failed'
      result: string
      patch: string[]
    }
  | { kind: 'notice'; id: string; text: string }
  | { kind: 'error'; id: string; text: string }

export interface AgentTimeline {
  items: TimelineItem[]
  asks: AgentAsk[]
  isBusy: boolean
  isThinking: boolean
  /** The user pressed Stop or declined: the error that follows isn't news. */
  isStopping: boolean
  mode: AgentMode
  sessionId: string | null
  commands: AgentCommand[]
  mcpServers: AgentMcpServer[]
  skillCount: number
  /** null until the first turn is over. */
  context: AgentContextUse | null
}

export const EMPTY_TIMELINE: AgentTimeline = {
  items: [],
  asks: [],
  isBusy: false,
  isThinking: false,
  isStopping: false,
  mode: 'default',
  sessionId: null,
  commands: [],
  mcpServers: [],
  skillCount: 0,
  context: null
}

const nextId = (items: TimelineItem[], kind: string): string => `${kind}-${items.length}`

/** The text block being written. A sub-agent's tool calls can land after it. */
const streamingText = (items: TimelineItem[]): Extract<TimelineItem, { kind: 'text' }> | null => {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    if (item.kind === 'text' && item.isStreaming) return item
  }
  return null
}

const replaceItem = (items: TimelineItem[], item: TimelineItem): TimelineItem[] =>
  items.map((i) => (i.kind === item.kind && i.id === item.id ? item : i))

/** Nothing is still going once a turn is over, however it ended. */
function settle(items: TimelineItem[]): TimelineItem[] {
  return items.map((i) => {
    if (i.kind === 'tool' && i.status === 'running') return { ...i, status: 'failed' }
    if (i.kind === 'text' && i.isStreaming) return { ...i, isStreaming: false }
    return i
  })
}

function endTurn(state: AgentTimeline, error: string | null): AgentTimeline {
  const items = settle(state.items)
  const shown: TimelineItem[] = state.isStopping
    ? [{ kind: 'notice', id: nextId(items, 'notice'), text: 'Stopped' }]
    : error
      ? [{ kind: 'error', id: nextId(items, 'error'), text: error }]
      : []
  return { ...state, items: [...items, ...shown], asks: [], isBusy: false, isThinking: false, isStopping: false }
}

export function applyAgentEvent(state: AgentTimeline, event: AgentEvent): AgentTimeline {
  const { items } = state
  switch (event.type) {
    case 'user':
      return {
        ...state,
        isBusy: true,
        items: [...items, { kind: 'user', id: event.id, text: event.text, files: event.files }]
      }
    case 'thinking':
      return { ...state, isThinking: true }
    case 'text-delta': {
      const streaming = streamingText(items)
      return {
        ...state,
        isThinking: false,
        items: streaming
          ? replaceItem(items, { ...streaming, text: streaming.text + event.text })
          : [...items, { kind: 'text', id: nextId(items, 'text'), text: event.text, isStreaming: true }]
      }
    }
    case 'text': {
      const streaming = streamingText(items)
      const item: TimelineItem = {
        kind: 'text',
        id: streaming?.id ?? nextId(items, 'text'),
        text: event.text,
        isStreaming: false
      }
      return { ...state, isThinking: false, items: streaming ? replaceItem(items, item) : [...items, item] }
    }
    case 'tool': {
      const { type: _type, ...tool } = event
      return {
        ...state,
        isThinking: false,
        items: [...items, { kind: 'tool', ...tool, status: 'running', result: '', patch: [] }]
      }
    }
    case 'tool-result':
      return {
        ...state,
        items: items.map((i) =>
          i.kind === 'tool' && i.id === event.id
            ? { ...i, status: event.isError ? 'failed' : 'done', result: event.text, patch: event.patch }
            : i
        )
      }
    case 'ask':
      return { ...state, isThinking: false, asks: [...state.asks, event.ask] }
    case 'ask-closed':
      return { ...state, asks: state.asks.filter((a) => a.id !== event.id) }
    case 'notice':
      return { ...state, items: [...items, { kind: 'notice', id: nextId(items, 'notice'), text: event.text }] }
    case 'mode':
      return { ...state, mode: event.mode }
    case 'commands':
      return { ...state, commands: event.commands }
    case 'session':
      return {
        ...state,
        sessionId: event.sessionId,
        mcpServers: event.mcpServers,
        skillCount: event.skillCount
      }
    case 'context': {
      const { type: _type, ...context } = event
      return { ...state, context }
    }
    case 'turn-end':
      return endTurn(state, event.error)
    case 'closed':
      return state.isBusy || event.error ? endTurn(state, event.error ?? 'Claude Code stopped.') : state
  }
}

/** A stored conversation, with nothing in it left running. */
export function timelineFromHistory(events: AgentEvent[], mode: AgentMode, sessionId: string): AgentTimeline {
  const state = events.reduce(applyAgentEvent, EMPTY_TIMELINE)
  return { ...state, items: settle(state.items), isBusy: false, isThinking: false, mode, sessionId }
}

/** Lines added and removed in a tool's patch. */
export function patchCount(patch: string[]): { added: number; removed: number } {
  return {
    added: patch.filter((l) => l.startsWith('+')).length,
    removed: patch.filter((l) => l.startsWith('-')).length
  }
}

/** Tools that only look; anything else may have changed files in the folder. */
const READ_ONLY_TOOLS = new Set([
  'Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch', 'Skill', 'ToolSearch', 'TodoWrite', 'AskUserQuestion', 'ExitPlanMode'
])

export function mayHaveChangedFiles(state: AgentTimeline, event: AgentEvent): boolean {
  if (event.type !== 'tool-result' || event.isError) return false
  const tool = state.items.find((i) => i.kind === 'tool' && i.id === event.id)
  return tool?.kind === 'tool' && !READ_ONLY_TOOLS.has(tool.tool)
}
