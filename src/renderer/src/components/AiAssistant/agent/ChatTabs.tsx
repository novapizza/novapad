import React from 'react'
import { CircleHelp, LoaderCircle, X } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useAgentStore } from '../../../store/agentStore'
import { chatStatus, chatTitle, type AgentChat, type ChatStatus } from '../../../utils/agentChat'
import { Icon } from '../../nova/Icon'

const STATUS_WORDS: Record<ChatStatus, string> = {
  asking: 'Claude needs your answer',
  working: 'Claude is working',
  news: 'Claude is done',
  idle: ''
}

/** The open conversations, once there is more than one. */
export function ChatTabs(): React.ReactElement | null {
  const ids = useAgentStore(useShallow((s) => s.chats.map((c) => c.id)))
  if (ids.length < 2) return null
  return (
    <div className="shrink-0 flex gap-1 px-2 py-1 bg-toolbar border-b border-line" role="tablist" aria-label="Open conversations" data-testid="agent-tabs">
      {ids.map((id) => <ChatTab key={id} id={id} />)}
    </div>
  )
}

/** Reads only words from its conversation, so it doesn't draw again with each one Claude writes. */
function useOf<T extends string>(id: string, read: (chat: AgentChat) => T): T | '' {
  return useAgentStore((s) => {
    const chat = s.chats.find((c) => c.id === id)
    return chat ? read(chat) : ''
  })
}

function ChatTab({ id }: { id: string }): React.ReactElement {
  const title = useOf(id, chatTitle)
  const status = useOf(id, chatStatus) || 'idle'
  const isActive = useAgentStore((s) => s.activeId === id)
  const { showChat, closeChat } = useAgentStore.getState()

  return (
    <div
      className={`group flex-1 min-w-0 max-w-[200px] h-7 pl-2 pr-1 flex items-center gap-1 rounded-md border text-[11px] font-medium ${isActive ? 'bg-elevated border-line text-fg' : 'border-transparent text-fg-secondary hover:bg-elevated-hover'}`}
      onAuxClick={(e) => {
        if (e.button === 1) void closeChat(id)
      }}
    >
      <button
        type="button"
        role="tab"
        aria-selected={isActive}
        className="flex-1 min-w-0 h-full flex items-center gap-1.5 text-left"
        onClick={() => showChat(id)}
        data-tip={status === 'idle' ? title : `${title}. ${STATUS_WORDS[status]}`}
        data-status={status}
        data-testid="agent-tab"
      >
        <StatusMark status={status} />
        <span className="truncate">{title}</span>
      </button>
      <button
        type="button"
        className="shrink-0 w-5 h-5 inline-flex items-center justify-center rounded text-fg-tertiary hover:text-fg hover:bg-elevated-hover"
        onClick={() => void closeChat(id)}
        data-tip="Close conversation"
        aria-label={`Close ${title}`}
        data-testid="agent-tab-close"
      >
        <Icon icon={X} size={14} />
      </button>
    </div>
  )
}

function StatusMark({ status }: { status: ChatStatus }): React.ReactElement | null {
  if (status === 'idle') return null
  if (status === 'news') return <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-accent" role="img" aria-label={STATUS_WORDS.news} />
  return status === 'asking'
    ? <Icon icon={CircleHelp} size={14} className="shrink-0 text-warning-text" label={STATUS_WORDS.asking} />
    : <Icon icon={LoaderCircle} size={14} className="shrink-0 animate-spin motion-reduce:animate-none" label={STATUS_WORDS.working} />
}
