import React, { useEffect, useRef, useState } from 'react'
import * as monaco from 'monaco-editor'
import { MessageBox } from '../nova/Feedback'
import { ACCENT_BUTTON, BUTTON } from '../nova/button-classes'

interface Props {
  index: number
  initialText: string
  onApply: (text: string) => void
  onCancel: () => void
}

/**
 * Modal editor for a single record. Records are small, so a real Monaco
 * instance is cheap here and gives the user full editing power (add keys,
 * reorder, multi-cursor). Apply validates with JSON.parse before committing.
 */
export const RecordEditor: React.FC<Props> = ({ index, initialText, onApply, onCancel }) => {
  const hostRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const [error, setError] = useState<{ title: string; reason: string } | null>(null)

  useEffect(() => {
    if (!hostRef.current) return
    const ed = monaco.editor.create(hostRef.current, {
      value: initialText,
      language: 'json',
      automaticLayout: true,
      minimap: { enabled: false },
      wordWrap: 'on',
      scrollBeyondLastLine: false,
      fontSize: 13,
      lineNumbersMinChars: 3,
      renderLineHighlight: 'none'
    })
    editorRef.current = ed
    ed.focus()
    const sub = ed.onDidChangeModelContent(() => setError(null))
    return () => {
      sub.dispose()
      ed.getModel()?.dispose()
      ed.dispose()
      editorRef.current = null
    }
    // Mount once per record; the parent remounts us with a new key per index.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const apply = (): void => {
    const text = editorRef.current?.getValue() ?? ''
    try {
      JSON.parse(text)
    } catch (e) {
      setError({ title: "Couldn't apply record", reason: e instanceof Error ? e.message : 'Unknown error' })
      return
    }
    onApply(text)
  }

  const format = (): void => {
    const ed = editorRef.current
    if (!ed) return
    try {
      ed.setValue(JSON.stringify(JSON.parse(ed.getValue()), null, 2))
    } catch (e) {
      setError({ title: "Couldn't format record", reason: e instanceof Error ? e.message : 'Unknown error' })
    }
  }

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); onCancel() }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); apply() }
  }

  // Nova's dialog (Nova › Dialogs), drawn here rather than with
  // components/ui/dialog.tsx: Radix's portal mounts its content a render
  // late, after the effect that creates Monaco in hostRef. Scrim bg-scrim,
  // the box on elevated with a line edge, rounded-lg, p-3, gap-3; the title
  // at the Section rank; the record on a content well; the error as a
  // message; buttons bottom right, Apply the accent. No X: Esc cancels.
  return (
    <div
      className="fixed inset-0 z-[60] bg-scrim flex items-center justify-center p-4"
      onKeyDown={onKeyDown}
      data-testid="ljson-record-editor"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Edit record ${index.toLocaleString()}`}
        className="flex flex-col gap-3 w-full max-w-4xl h-[80%] p-3 rounded-lg bg-elevated border border-line"
      >
        <h2 className="text-sm font-semibold text-fg">Edit record {index.toLocaleString()}</h2>
        <div ref={hostRef} className="flex-1 min-h-0 rounded-lg border border-line bg-content overflow-hidden" />
        {error && <MessageBox kind="error" title={error.title} detail={`Invalid JSON: ${error.reason}`} />}
        <div className="flex items-center justify-end gap-3">
          <button type="button" onClick={format} className={BUTTON}>
            Format
          </button>
          <button type="button" onClick={onCancel} className={BUTTON}>
            Cancel
          </button>
          <button type="button" onClick={apply} className={ACCENT_BUTTON} data-testid="ljson-apply">
            Apply
          </button>
        </div>
      </div>
    </div>
  )
}
