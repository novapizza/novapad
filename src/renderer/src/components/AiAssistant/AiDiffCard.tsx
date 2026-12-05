import React, { useEffect, useRef, useState } from 'react'
import * as monaco from 'monaco-editor'
import { Check, ExternalLink, Maximize2, Minimize2, X } from 'lucide-react'
import { useAiStore } from '../../store/aiStore'
import { useConfigStore } from '../../store/configStore'
import { bindingDisplay } from '../../utils/shortcutCatalog'
import { cn } from '../../lib/utils'
import { Icon } from '../nova/Icon'
import { ACCENT_BUTTON, BARE_ICON_BUTTON, BUTTON, DANGER_BUTTON } from '../nova/button-classes'

/**
 * Review gate for a proposed document rewrite (design/STYLEGUIDE.md › Side
 * panels: the diff card follows Compare's diff roles).
 *
 * Nothing the model produces reaches the buffer without passing through here.
 * A hallucinated rewrite of a 50k-line file is technically undoable, but seeing
 * it land first is a bad experience, so the diff comes first, always.
 */

/** Cheap line-level tally for the header, so users can gauge scale before reading. */
function countChanges(oldText: string, newText: string): { added: number; removed: number } {
  const a = oldText.split('\n')
  const b = newText.split('\n')
  const aCounts = new Map<string, number>()
  for (const line of a) aCounts.set(line, (aCounts.get(line) ?? 0) + 1)
  let added = 0
  for (const line of b) {
    const n = aCounts.get(line) ?? 0
    if (n > 0) aCounts.set(line, n - 1)
    else added++
  }
  let removed = 0
  for (const n of aCounts.values()) removed += n
  return { added, removed }
}

export function AiDiffCard({ editId }: { editId: string }): React.ReactElement | null {
  const edit = useAiStore((s) => s.pendingEdits[editId])
  const applyEdit = useAiStore((s) => s.applyEdit)
  const discardEdit = useAiStore((s) => s.discardEdit)
  const openEditInNewTab = useAiStore((s) => s.openEditInNewTab)

  const hostRef = useRef<HTMLDivElement | null>(null)
  const diffRef = useRef<monaco.editor.IStandaloneDiffEditor | null>(null)
  const [expanded, setExpanded] = useState(false)
  const undoKey = bindingDisplay('edit.undo', useConfigStore((s) => s.shortcuts))

  useEffect(() => {
    if (!hostRef.current || !edit) return

    const original = monaco.editor.createModel(edit.oldText, edit.language)
    const modified = monaco.editor.createModel(edit.newText, edit.language)

    const diff = monaco.editor.createDiffEditor(hostRef.current, {
      readOnly: true,
      originalEditable: false,
      renderSideBySide: false, // inline: the panel is narrow
      automaticLayout: true,
      renderOverviewRuler: false,
      scrollBeyondLastLine: false,
      minimap: { enabled: false },
      lineNumbers: 'on',
      fontSize: 12,
      folding: false,
      // The panel scrolls; let the diff own only its own vertical scrollbar.
      scrollbar: { alwaysConsumeMouseWheel: false }
    })
    diff.setModel({ original, modified })
    diffRef.current = diff

    return () => {
      diff.dispose()
      original.dispose()
      modified.dispose()
      diffRef.current = null
    }
    // Models are immutable per proposal, so this runs once per editId.
  }, [editId, edit?.language])

  // No theme wiring needed: Monaco themes are global, so this diff already uses
  // whatever applyTheme() set for the main editor. Calling setTheme() here would
  // clobber the app's custom theme.

  if (!edit) return null

  const { added, removed } = countChanges(edit.oldText, edit.newText)

  return (
    // A card on the content layer (Nova › Cards): toolbar fill, an inset line
    // ring; the counts and the diff use the diff roles.
    <div
      className="overflow-hidden rounded-lg bg-toolbar ring-1 ring-inset ring-line"
      data-testid="ai-diff-card"
    >
      <div className="h-11 pl-3 pr-1.5 flex items-center gap-2 border-b border-line">
        <span className="text-[11px] font-semibold text-fg">Proposed change</span>
        <span className="text-[10px] font-medium tabular-nums">
          <span className="text-diff-add-text">+{added}</span>{' '}
          <span className="text-diff-del-text">−{removed}</span>
        </span>
        <button
          type="button"
          className={`${BARE_ICON_BUTTON} ml-auto`}
          onClick={() => setExpanded((v) => !v)}
          data-tip={expanded ? 'Shrink' : 'Expand'}
          aria-label={expanded ? 'Shrink diff' : 'Expand diff'}
        >
          <Icon icon={expanded ? Minimize2 : Maximize2} size={16} />
        </button>
      </div>

      <div
        ref={hostRef}
        className={cn('w-full', expanded ? 'h-[420px]' : 'h-[180px]')}
        data-testid="ai-diff-editor"
      />

      <div className="p-2.5 flex flex-wrap items-center gap-3 border-t border-line">
        <button type="button" className={ACCENT_BUTTON} onClick={() => applyEdit(editId)} data-testid="ai-apply">
          <Icon icon={Check} size={16} /> Apply
        </button>
        <button type="button" className={DANGER_BUTTON} onClick={() => discardEdit(editId)} data-testid="ai-discard">
          <Icon icon={X} size={16} /> Discard
        </button>
        <button
          type="button"
          className={BUTTON}
          onClick={() => openEditInNewTab(editId)}
          aria-label="Open the result in a new tab and leave this file alone"
        >
          <Icon icon={ExternalLink} size={16} /> Open in new tab
        </button>
        {undoKey && <span className="ml-auto text-[10px] font-medium text-fg-tertiary">{undoKey} undoes Apply</span>}
      </div>
    </div>
  )
}
