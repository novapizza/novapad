import React, { memo } from 'react'
import { Paperclip, Undo2 } from 'lucide-react'
import { useSmoothText } from '../../../hooks/useSmoothText'
import type { TimelineItem } from '../../../utils/agentTimeline'
import { MessageBox } from '../../nova/Feedback'
import { Icon } from '../../nova/Icon'
import { BARE_ROW_BUTTON } from '../../nova/button-classes'
import { AiMarkdown } from '../AiMarkdown'
import { AgentToolRow } from './AgentToolRow'

interface AgentItemProps {
  item: TimelineItem
  canUndo: boolean
  onUndo: (messageId: string) => Promise<void>
  onOpenFile: (path: string) => void
}

function AgentText({ text }: { text: string }): React.ReactElement {
  return (
    <div data-testid="agent-text">
      <AiMarkdown text={useSmoothText(text)} />
    </div>
  )
}

/** One entry in the agent's transcript. */
export const AgentItem = memo(function AgentItem({ item, canUndo, onUndo, onOpenFile }: AgentItemProps) {
  switch (item.kind) {
    case 'user':
      return (
        // Set in from the left, as wide as its text.
        <div className="group/msg pl-6 flex items-center justify-end gap-1">
          <button
            type="button"
            // Quiet until the message is pointed at or reached by keyboard.
            className={`${BARE_ROW_BUTTON} opacity-0 group-hover/msg:opacity-100 focus-visible:opacity-100`}
            disabled={!canUndo}
            onClick={() => void onUndo(item.id)}
            data-tip="Undo file changes since here"
            aria-label="Undo file changes since this message"
            data-testid="agent-undo"
          >
            <Icon icon={Undo2} size={14} />
          </button>
          <div
            className="min-w-0 px-3.5 py-2.5 flex flex-col gap-1 rounded-xl bg-claude-fill text-xs text-on-accent select-text"
            data-testid="agent-user"
          >
            {item.text && <p className="whitespace-pre-wrap break-words">{item.text}</p>}
            {item.files.map((name, i) => (
              <p key={i} className="flex items-center gap-1.5 min-w-0 font-medium" data-testid="agent-user-file">
                <Icon icon={Paperclip} size={14} className="shrink-0" />
                <span className="min-w-0 truncate">{name}</span>
              </p>
            ))}
          </div>
        </div>
      )
    case 'text':
      return <AgentText text={item.text} />
    case 'tool':
      return <AgentToolRow item={item} onOpenFile={onOpenFile} />
    case 'notice':
      return <p className="whitespace-pre-wrap break-words text-[11px] font-medium text-fg-tertiary select-text">{item.text}</p>
    case 'error':
      return (
        <div data-testid="agent-error">
          <MessageBox kind="error" title="Claude stopped with an error" detail={item.text} />
        </div>
      )
  }
})
