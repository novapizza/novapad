import React from 'react'
import type { ChangeBlock } from '../../../../../shared/changeBlocks'
import { showHidden } from '../../../../../shared/showHidden'

const place = ({ start, removed }: ChangeBlock): string => {
  if (removed.length === 0) return start === 0 ? 'At the top' : `After line ${start}`
  return removed.length === 1 ? `Line ${start + 1}` : `Lines ${start + 1}–${start + removed.length}`
}

const preview = ({ added, removed }: ChangeBlock): string =>
  showHidden([...added, ...removed].map((line) => line.trim()).find(Boolean) ?? 'Blank lines')

/** Which parts of an edit to take. The diff under it shows only the ticked ones. */
export function ChangePicker({ blocks, skipped, onSkip }: {
  blocks: ChangeBlock[]
  skipped: readonly number[]
  onSkip: (skipped: number[]) => void
}): React.ReactElement {
  return (
    <fieldset className="px-2.5 py-1.5 min-w-0 max-h-[168px] overflow-auto border-t border-line" data-testid="agent-changes">
      <legend className="sr-only">Changes to accept</legend>
      {blocks.map((block, index) => {
        const isSkipped = skipped.includes(index)
        return (
          <label key={index} className="flex items-center gap-2 h-6 text-[11px] text-fg-secondary cursor-pointer hover:text-fg">
            <input
              type="checkbox"
              checked={!isSkipped}
              onChange={() => onSkip(isSkipped ? skipped.filter((i) => i !== index) : [...skipped, index])}
              className="shrink-0 accent-accent"
              data-testid="agent-change"
            />
            <span className="shrink-0 font-medium text-fg">{place(block)}</span>
            <span className={`flex-1 min-w-0 truncate font-mono ${isSkipped ? 'line-through text-fg-tertiary' : ''}`}>{preview(block)}</span>
            <span className="shrink-0 text-[10px] font-medium tabular-nums">
              <span className="text-diff-add-text">+{block.added.length}</span> <span className="text-diff-del-text">−{block.removed.length}</span>
            </span>
          </label>
        )
      })}
    </fieldset>
  )
}
