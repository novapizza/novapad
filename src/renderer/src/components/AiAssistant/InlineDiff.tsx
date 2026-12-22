import React, { useEffect, useRef, useState } from 'react'
import * as monaco from 'monaco-editor'

/**
 * A read-only, inline Monaco diff for the narrow AI panel. Monaco themes are
 * global, so it already wears the app's theme: don't call setTheme() here.
 */
/** Taller than this, a fitted diff scrolls inside its own, always visible, bar. */
const MAX_FITTED_PX = 480

export interface ChangeCount {
  added: number
  removed: number
}

export function InlineDiff({ before, after, language, forReview = false, onCount, className, testId }: {
  before: string
  after: string
  language: string
  /** Before saying yes: fold what stays the same, grow to fit, and hide nothing else. */
  forReview?: boolean
  onCount?: (count: ChangeCount) => void
  className: string
  testId?: string
}): React.ReactElement {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [height, setHeight] = useState<number | null>(null)

  useEffect(() => {
    if (!hostRef.current) return
    const original = monaco.editor.createModel(before, language)
    const modified = monaco.editor.createModel(after, language)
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
      hideUnchangedRegions: { enabled: forReview, contextLineCount: 3, minimumLineCount: 3 },
      // Indentation can change what code does, and long lines run past the panel.
      ignoreTrimWhitespace: false,
      wordWrap: 'on',
      diffWordWrap: 'on',
      // The panel scrolls; let the diff own only its own vertical scrollbar.
      scrollbar: { alwaysConsumeMouseWheel: false, ...(forReview ? { vertical: 'visible' as const } : {}) }
    })
    const fit = (): void => {
      if (forReview) setHeight(Math.min(diff.getModifiedEditor().getContentHeight(), MAX_FITTED_PX))
    }
    diff.getModifiedEditor().onDidContentSizeChange(fit)
    diff.onDidUpdateDiff(() => {
      const lines = (start: number, end: number): number => (end === 0 ? 0 : end - start + 1)
      const changes = diff.getLineChanges() ?? []
      onCount?.({
        added: changes.reduce((n, c) => n + lines(c.modifiedStartLineNumber, c.modifiedEndLineNumber), 0),
        removed: changes.reduce((n, c) => n + lines(c.originalStartLineNumber, c.originalEndLineNumber), 0)
      })
      fit()
    })
    diff.setModel({ original, modified })
    return () => {
      diff.dispose()
      original.dispose()
      modified.dispose()
    }
    // onCount only reports; a new one is no reason to rebuild the editor.
  }, [before, after, language, forReview])

  return <div ref={hostRef} className={className} style={height === null ? undefined : { height }} data-testid={testId} />
}
