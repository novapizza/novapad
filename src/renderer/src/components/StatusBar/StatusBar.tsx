import React, { useState, useEffect, useCallback } from 'react'
import { useEditorStore } from '../../store/editorStore'
import { QuickPick } from '../QuickPick/QuickPick'
import { GoToLineInput } from '../QuickPick/GoToLineInput'
import { OnStrip } from '../nova/OnStrip'
import {
  ENCODINGS,
  LANGUAGES,
  EOLS,
  getEncodingLabel,
  getLanguageLabel,
  getEOLShort
} from '../../constants/registries'

type ActivePicker = 'encoding' | 'language' | 'eol' | 'goto' | null

export const StatusBar: React.FC = () => {
  const { getActive, activeId } = useEditorStore()
  const [cursor, setCursor] = useState({ line: 1, col: 1 })
  const [activePicker, setActivePicker] = useState<ActivePicker>(null)
  const buf = getActive()

  useEffect(() => {
    const handler = (e: Event) => {
      const { line, col } = (e as CustomEvent).detail
      setCursor({ line, col })
    }
    window.addEventListener('editor:cursor', handler)
    return () => window.removeEventListener('editor:cursor', handler)
  }, [])

  // Close picker on tab switch (BR-006)
  useEffect(() => {
    setActivePicker(null)
  }, [activeId])

  const openPicker = useCallback(
    (picker: ActivePicker) => {
      if (buf) setActivePicker(picker)
    },
    [buf]
  )

  const handleEncodingSelect = useCallback(
    (value: string) => {
      window.dispatchEvent(new CustomEvent('editor:set-encoding', { detail: value }))
      setActivePicker(null)
    },
    []
  )

  const handleLanguageSelect = useCallback(
    (value: string) => {
      window.dispatchEvent(new CustomEvent('editor:set-language-local', { detail: value }))
      setActivePicker(null)
    },
    []
  )

  const handleEOLSelect = useCallback(
    (value: string) => {
      window.dispatchEvent(new CustomEvent('editor:set-eol', { detail: value }))
      setActivePicker(null)
    },
    []
  )

  const handleGoToLine = useCallback(
    (line: number, column: number) => {
      window.dispatchEvent(new CustomEvent('editor:goto-line', { detail: { line, column } }))
      setActivePicker(null)
    },
    []
  )

  const closePicker = useCallback(() => setActivePicker(null), [])

  // A picker opener: a bare text button at the Meta rank, toolbar-hover and
  // fg under the pointer (design/STYLEGUIDE.md › Status bar).
  // Each opens its picker as a menu callout above it; while that's open the
  // button shows the on strip (Nova › Callouts and menus › Closing; the
  // toolbar's More button does the same) and no tooltip (aria-expanded).
  const itemClass =
    'relative group/on h-[18px] px-1.5 inline-flex items-center rounded-md hover:bg-toolbar-hover hover:text-fg data-[state=open]:text-fg'
  const onStrip = <span className="hidden group-data-[state=open]/on:contents"><OnStrip rounded="rounded-md" /></span>

  return (
    <div
      className="h-6 pt-px px-2.5 shrink-0 flex items-center gap-3 bg-toolbar edge-t text-[10px] font-medium text-fg-secondary tabular-nums"
      data-testid="statusbar"
    >
      {/* Left: the file's path (or the remote source URL for deeplink tabs) */}
      <span
        data-testid="statusbar-filepath"
        className="flex-1 min-w-0 truncate px-1.5"
        data-tip={buf?.sourceUrl ?? buf?.filePath ?? undefined}
      >
        {buf?.sourceUrl ?? buf?.filePath ?? ''}
      </span>

      <div className="flex items-center gap-1">
        <GoToLineInput
          open={activePicker === 'goto'}
          onOpenChange={(o) => (o ? openPicker('goto') : closePicker())}
          currentLine={cursor.line}
          currentCol={cursor.col}
          onGo={handleGoToLine}
        >
          <button type="button" data-testid="cursor-position" className={itemClass} data-tip="Go to line">
            Ln {cursor.line}, Col {cursor.col}
            {onStrip}
          </button>
        </GoToLineInput>

        <QuickPick
          open={activePicker === 'eol'}
          onOpenChange={(o) => (o ? openPicker('eol') : closePicker())}
          items={EOLS}
          activeValue={buf?.eol ?? null}
          label="Line ending"
          onSelect={handleEOLSelect}
        >
          <button type="button" className={itemClass} data-tip="Line ending" data-testid="statusbar-eol">
            {getEOLShort(buf?.eol ?? 'LF')}
            {onStrip}
          </button>
        </QuickPick>

        <QuickPick
          open={activePicker === 'encoding'}
          onOpenChange={(o) => (o ? openPicker('encoding') : closePicker())}
          items={ENCODINGS}
          activeValue={buf?.encoding ?? null}
          label="Encoding"
          onSelect={handleEncodingSelect}
        >
          <button type="button" className={itemClass} data-tip="Encoding" data-testid="statusbar-encoding">
            {getEncodingLabel(buf?.encoding ?? 'UTF-8')}
            {onStrip}
          </button>
        </QuickPick>

        <QuickPick
          open={activePicker === 'language'}
          onOpenChange={(o) => (o ? openPicker('language') : closePicker())}
          items={LANGUAGES}
          activeValue={buf?.language ?? null}
          label="Language"
          searchable
          placeholder="Search languages"
          onSelect={handleLanguageSelect}
        >
          <button type="button" className={itemClass} data-tip="Language" data-testid="statusbar-language">
            {getLanguageLabel(buf?.language ?? 'plaintext')}
            {onStrip}
          </button>
        </QuickPick>

        <span className="px-1.5 text-fg-tertiary" data-testid="statusbar-state">
          {buf?.isReadOnly ? 'Read-only' : buf?.isDirty ? 'Unsaved' : buf?.filePath ? 'Saved' : 'New file'}
        </span>
      </div>
    </div>
  )
}
