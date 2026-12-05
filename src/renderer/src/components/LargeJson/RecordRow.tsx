import React, { memo, useMemo } from 'react'
import { ChevronDown, ChevronRight, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { JsonTreeNode } from '../JsonPreview/shared'
import { Icon } from '../nova/Icon'
import { MessageBox, Wait } from '../nova/Feedback'

/** A row's own actions are 24px bare buttons (Nova › Dense lists):
 *  BARE_ICON_BUTTON / BARE_DANGER_ICON_BUTTON at 24px with a 14px icon. */
const ROW_BUTTON_BASE =
  'w-6 h-6 inline-flex items-center justify-center rounded-md flex-shrink-0 border border-transparent text-fg-secondary enabled:hover:bg-toolbar-hover enabled:hover:border-line-subtle disabled:text-fg-disabled'
const ROW_BUTTON = `${ROW_BUTTON_BASE} enabled:hover:text-fg`
const ROW_DANGER_BUTTON = `${ROW_BUTTON_BASE} enabled:hover:text-danger-text`

export type RowStatus = 'original' | 'edited' | 'deleted'

interface Props {
  index: number
  /** Raw record text after the overlay is applied; undefined while loading. */
  text: string | undefined
  status: RowStatus
  expanded: boolean
  onToggle: (index: number) => void
  onEdit: (index: number) => void
  onDelete: (index: number) => void
  onRevert: (index: number) => void
}

const PREVIEW_CHARS = 160

function preview(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ')
  return oneLine.length > PREVIEW_CHARS ? oneLine.slice(0, PREVIEW_CHARS) + '…' : oneLine
}

export const RecordRow = memo(function RecordRow({ index, text, status, expanded, onToggle, onEdit, onDelete, onRevert }: Props) {
  const parsed = useMemo(() => {
    if (!expanded || text === undefined) return { value: undefined as unknown, error: null as string | null }
    try {
      return { value: JSON.parse(text) as unknown, error: null }
    } catch (e) {
      return { value: undefined, error: e instanceof Error ? e.message : 'Parse error' }
    }
  }, [expanded, text])

  const deleted = status === 'deleted'
  const state = status === 'edited' ? 'Edited' : deleted ? 'Deleted' : null
  // A dense row (Nova › Cards, lists › Dense lists): 40px with its second
  // line, line-subtle between rows, the hover-overlay layer under the
  // pointer, the row's own 24px bare buttons shown while it's under the
  // pointer. A deleted record reads struck through in fg-tertiary, not faded.
  return (
    <div
      className="border-b border-line-subtle"
      data-testid="ljson-row"
      data-record-index={index}
      data-record-status={status}
    >
      <div className="group hover-overlay h-10 flex items-center gap-2 pr-2.5">
        <button
          type="button"
          aria-expanded={expanded}
          className="h-full flex items-center gap-2 flex-1 min-w-0 pl-2.5 text-left outline-none focus-visible:outline-none"
          onClick={() => onToggle(index)}
        >
          <Icon icon={expanded ? ChevronDown : ChevronRight} size={14} className="text-fg-secondary" />
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="flex items-center gap-2 text-[10px] font-medium tabular-nums">
              <span className="text-fg-secondary">Record {index.toLocaleString()}</span>
              {state && (
                <span className={deleted ? 'text-danger-text' : 'text-accent-text'}>{state}</span>
              )}
            </span>
            <span className={`truncate font-mono text-[11px] ${deleted ? 'line-through text-fg-tertiary' : 'text-fg'}`}>
              {text === undefined ? <span className="text-fg-tertiary">Loading…</span> : preview(text)}
            </span>
          </span>
        </button>
        <div className="flex items-center gap-1 shrink-0 invisible group-hover:visible group-focus-within:visible">
          {status !== 'original' && (
            <button
              type="button"
              data-tip="Revert"
              aria-label="Revert record"
              className={ROW_BUTTON}
              onClick={() => onRevert(index)}
            >
              <Icon icon={RotateCcw} size={14} />
            </button>
          )}
          {!deleted && (
            <button
              type="button"
              data-tip="Edit"
              aria-label="Edit record"
              className={ROW_BUTTON}
              onClick={() => onEdit(index)}
            >
              <Icon icon={Pencil} size={14} />
            </button>
          )}
          {!deleted && (
            <button
              type="button"
              data-tip="Delete"
              aria-label="Delete record"
              className={ROW_DANGER_BUTTON}
              onClick={() => onDelete(index)}
            >
              <Icon icon={Trash2} size={14} />
            </button>
          )}
        </div>
      </div>
      {expanded && (
        <div className="pl-8 pr-2.5 pb-2 select-text">
          {text === undefined ? (
            <Wait label="Loading record…" />
          ) : parsed.error ? (
            <MessageBox kind="error" title="Couldn't read this record" detail={parsed.error} />
          ) : (
            <JsonTreeNode value={parsed.value} depth={0} autoExpand />
          )}
        </div>
      )}
    </div>
  )
})
