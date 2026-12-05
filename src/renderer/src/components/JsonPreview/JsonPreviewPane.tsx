import React, { Suspense, lazy, useEffect, useState } from 'react'
import { FileJson, FileCode } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { useEditorStore } from '../../store/editorStore'
import { usePreviewFullscreen, PreviewHeader } from '../preview/previewFullscreen'
import { Icon } from '../nova/Icon'
import { Segmented } from '../nova/Segmented'
import { Wait } from '../nova/Feedback'
import { ICON_BUTTON } from '../nova/button-classes'
import { downloadText } from '../../utils/exportDoc'
import { inferJsonSchema } from '../../utils/inferJsonSchema'
import { FormatTab } from './FormatTab'

// Format is the default tab, bundled with the pane shell so the first render
// has no Suspense flash. Every other tab is code-split into its own chunk and
// only fetched when the user clicks that tab. This keeps the initial pane
// payload to ~Format + shell instead of ~all 8 tabs at once.
const RepairTab = lazy(() => import('./RepairTab'))
const DiagramTab = lazy(() => import('./DiagramTab'))
const ExtractTab = lazy(() => import('./ExtractTab'))
const DiffTab = lazy(() => import('./DiffTab'))
const SchemaTab = lazy(() => import('./SchemaTab'))
const TsTab = lazy(() => import('./TsTab'))
const UnescapeTab = lazy(() => import('./UnescapeTab'))

type JsonTab = 'format' | 'repair' | 'diagram' | 'extract' | 'diff' | 'schema' | 'ts' | 'unescape'

const TABS: Array<{ key: JsonTab; label: string }> = [
  { key: 'format', label: 'Format' },
  { key: 'repair', label: 'Repair' },
  { key: 'diff', label: 'Diff' },
  { key: 'extract', label: 'Extract' },
  { key: 'schema', label: 'Schema' },
  { key: 'ts', label: 'TS' },
  { key: 'unescape', label: 'Unescape' },
  { key: 'diagram', label: 'Diagram' },
]

/**
 * JSON preview pane: opens via Ctrl+P on a JSON buffer. Subscribes to
 * the active Monaco model so its content tracks every keystroke. Renders a
 * tab strip at the top; each tab is a self-contained operation against the
 * current buffer (and, for Diff, optionally a second buffer or pasted JSON).
 */
export const JsonPreviewPane: React.FC = () => {
  const [content, setContent] = useState('')
  const { sectionClass } = usePreviewFullscreen()
  const [tab, setTab] = useState<JsonTab>('format')

  // Subscribe to whichever buffer is active in the editor store rather than to
  // editorRegistry.get(). For very large files the editor instance may not be
  // registered at pane-mount time (Monaco is still building the model), and
  // the previous approach silently bailed out leaving content empty. The
  // store-driven subscription re-fires whenever the active model swaps in.
  const activeModel = useEditorStore((s) => {
    const buf = s.buffers.find((b) => b.id === s.activeId)
    return buf?.model ?? null
  })
  const title = useEditorStore((s) => {
    const buf = s.buffers.find((b) => b.id === s.activeId)
    return buf?.title ?? 'data.json'
  })
  const baseName = title.replace(/\.[^.]+$/, '') || 'data'

  // Export the formatted (pretty-printed) JSON; falls back to the raw text if
  // the buffer isn't valid JSON.
  const exportJson = () => {
    let out = content
    try {
      out = JSON.stringify(JSON.parse(content), null, 2)
    } catch {
      /* save as-is */
    }
    downloadText(`${baseName}.json`, out, 'application/json;charset=utf-8')
  }

  // Infer a JSON Schema from the current content and export it.
  const exportSchema = () => {
    try {
      const schema = inferJsonSchema(JSON.parse(content))
      downloadText(`${baseName}.schema.json`, JSON.stringify(schema, null, 2), 'application/json;charset=utf-8')
    } catch {
      useUIStore.getState().addToast("Couldn't infer schema", 'error', { detail: "The file isn't valid JSON" })
    }
  }

  useEffect(() => {
    if (!activeModel) {
      setContent('')
      return
    }
    setContent(activeModel.getValue())
    const disposer = activeModel.onDidChangeContent(() => setContent(activeModel.getValue()))
    return () => disposer.dispose()
  }, [activeModel])

  return (
    <section className={sectionClass}>
      <PreviewHeader kind="JSON">
        <button type="button" onClick={exportJson} aria-label="Export formatted JSON" data-tip="Export JSON" className={ICON_BUTTON}>
          <Icon icon={FileJson} size={16} />
        </button>
        <button type="button" onClick={exportSchema} aria-label="Export inferred JSON Schema" data-tip="Export schema" className={ICON_BUTTON}>
          <Icon icon={FileCode} size={16} />
        </button>
      </PreviewHeader>

      {/* The tools, one segmented control; scrolls sideways in a narrow pane. */}
      <div className="h-[53px] pb-px px-2.5 shrink-0 flex items-center overflow-x-auto bg-toolbar edge-b">
        <Segmented<JsonTab> value={tab} onChange={setTab} options={TABS} />
      </div>

      <div className="flex-1 overflow-hidden">
        {tab === 'format' && <FormatTab content={content} />}
        {tab !== 'format' && (
          <Suspense fallback={<Wait label="Loading…" className="h-full" />}>
            {tab === 'repair' && <RepairTab content={content} />}
            {tab === 'diagram' && <DiagramTab content={content} />}
            {tab === 'extract' && <ExtractTab content={content} />}
            {tab === 'diff' && <DiffTab content={content} />}
            {tab === 'schema' && <SchemaTab content={content} />}
            {tab === 'ts' && <TsTab content={content} />}
            {tab === 'unescape' && <UnescapeTab content={content} />}
          </Suspense>
        )}
      </div>
    </section>
  )
}
