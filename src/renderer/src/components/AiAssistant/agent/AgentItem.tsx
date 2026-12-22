import React, { memo } from 'react'
import { Check, LoaderCircle, Undo2, X } from 'lucide-react'
import type { TimelineItem } from '../../../utils/agentTimeline'
import { MessageBox } from '../../nova/Feedback'
import { Icon } from '../../nova/Icon'
import { BARE_ROW_BUTTON } from '../../nova/button-classes'
import { AiMarkdown } from '../AiMarkdown'

interface AgentItemProps {
  item: TimelineItem
  canUndo: boolean
  onUndo: (messageId: string) => Promise<void>
  onOpenFile: (path: string) => void
}

/** One entry in the agent's transcript. */
export const AgentItem = memo(function AgentItem({ item, canUndo, onUndo, onOpenFile }: AgentItemProps) {
  switch (item.kind) {
    case 'user':
      return (
        <div
          className="group/msg pl-3 pr-1.5 py-1.5 flex items-start gap-2 rounded-lg bg-elevated border border-line"
          data-testid="agent-user"
        >
          <p className="flex-1 min-w-0 py-0.5 whitespace-pre-wrap break-words text-xs text-fg select-text">
            {item.text}
            {item.imageCount > 0 && (
              <span className="text-fg-tertiary"> ({item.imageCount === 1 ? '1 image' : `${item.imageCount} images`})</span>
            )}
          </p>
          <button
            type="button"
            className={BARE_ROW_BUTTON}
            disabled={!canUndo}
            onClick={() => void onUndo(item.id)}
            data-tip="Undo file changes since here"
            aria-label="Undo file changes since this message"
            data-testid="agent-undo"
          >
            <Icon icon={Undo2} size={14} />
          </button>
        </div>
      )
    case 'text':
      return (
        <div data-testid="agent-text">
          <AiMarkdown text={item.text} />
        </div>
      )
    case 'tool':
      return <ToolRow item={item} onOpenFile={onOpenFile} />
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

const STATUS_ICON = {
  running: { icon: LoaderCircle, className: 'animate-spin text-fg-tertiary', label: 'Running' },
  done: { icon: Check, className: 'text-success-text', label: 'Done' },
  failed: { icon: X, className: 'text-danger-text', label: 'Failed' }
} as const

/** Longer than this is cut off in the row, so it's repeated in the fold. */
const MAX_ROW_CHARS = 50

type ToolItem = Extract<TimelineItem, { kind: 'tool' }>

function ToolRow({ item, onOpenFile }: { item: ToolItem; onOpenFile: (path: string) => void }): React.ReactElement {
  const status = STATUS_ICON[item.status]
  const { path } = item
  const firstLine = item.detail.split('\n')[0]
  const isLong = item.detail !== firstLine || firstLine.length > MAX_ROW_CHARS
  const hasBody = isLong || item.patch.length > 0 || item.result.length > 0
  return (
    <div className={`min-w-0 ${item.nested ? 'pl-4' : ''}`} data-testid="agent-tool" data-status={item.status}>
      {/* An edit shows what it changed; anything else stays folded. */}
      <details open={item.patch.length > 0} className="group/tool">
        <summary className={`flex items-center gap-1.5 min-h-6 text-[11px] font-medium text-fg-secondary list-none ${hasBody ? 'cursor-pointer hover:text-fg' : ''}`}>
          <Icon icon={status.icon} size={14} className={`shrink-0 ${status.className}`} label={status.label} />
          <span className="shrink-0 max-w-[60%] truncate">{item.title}</span>
          {path ? (
            <button
              type="button"
              className="min-w-0 truncate font-mono text-accent-text hover:underline"
              onClick={(e) => {
                e.preventDefault()
                onOpenFile(path)
              }}
            >
              {item.detail}
            </button>
          ) : (
            <span className="min-w-0 truncate font-mono text-fg-tertiary">{firstLine}</span>
          )}
        </summary>
        {hasBody && (
          <div className="mt-1 max-h-[260px] overflow-auto rounded-lg bg-toolbar border border-line-subtle font-mono text-[11px] leading-4 select-text">
            {isLong && <pre className="px-2.5 py-1.5 whitespace-pre-wrap break-all text-fg-secondary">{item.detail}</pre>}
            {item.patch.length > 0 ? (
              <Patch lines={item.patch} />
            ) : (
              item.result && <pre className="px-2.5 py-1.5 whitespace-pre-wrap break-words text-fg-tertiary">{item.result}</pre>
            )}
          </div>
        )}
      </details>
    </div>
  )
}

function Patch({ lines }: { lines: string[] }): React.ReactElement {
  return (
    <pre className="py-1.5 w-max min-w-full" data-testid="agent-patch">
      {lines.map((line, i) => (
        <div
          key={i}
          className={`px-2.5 ${line.startsWith('+') ? 'text-diff-add-text' : line.startsWith('-') ? 'text-diff-del-text' : 'text-fg-tertiary'}`}
        >
          {line || ' '}
        </div>
      ))}
    </pre>
  )
}
