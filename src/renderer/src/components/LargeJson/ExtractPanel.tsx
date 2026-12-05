import React, { useEffect, useRef, useState } from 'react'
import { Download, LoaderCircle, Square, TextSearch } from 'lucide-react'
import { CopyButton } from '../JsonPreview/shared'
import { Icon } from '../nova/Icon'
import { Segmented } from '../nova/Segmented'
import { EmptyState, MessageBox, Wait } from '../nova/Feedback'
import { ACCENT_BUTTON, BUTTON, TEXT_FIELD } from '../nova/button-classes'
import { newOpId, onExtractChunk } from '../../utils/largeJsonOps'
import { useUIStore } from '../../store/uiStore'
import { formatBytes } from '../../utils/largeFileRouting'

const PREVIEW_LIMIT = 1000

interface Props {
  docId: string | null
  indexing: boolean
  fileSize: number
  baseName: string
}

/**
 * Streaming dot-path extraction over every record. Shows the first
 * PREVIEW_LIMIT values inline with a running count; the full result set can
 * be exported to a file without ever passing through the renderer.
 */
export const ExtractPanel: React.FC<Props> = ({ docId, indexing, fileSize, baseName }) => {
  const [path, setPath] = useState('')
  const [format, setFormat] = useState<'plain' | 'json'>('plain')
  const [items, setItems] = useState<string[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [scanned, setScanned] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const opRef = useRef<string | null>(null)
  const addToast = useUIStore((s) => s.addToast)

  useEffect(() => () => {
    if (opRef.current && docId) void window.api.largeJson.cancel(docId, opRef.current)
  }, [docId])

  const run = async (): Promise<void> => {
    if (!docId || !path.trim() || busy) return
    const opId = newOpId('extract')
    opRef.current = opId
    setItems([])
    setTotal(null)
    setScanned(0)
    setError(null)
    setBusy(true)
    onExtractChunk(opId, (m) => {
      if (opRef.current !== opId) return
      if (m.items.length) setItems((prev) => prev.concat(m.items as string[]))
      setScanned(m.scanned)
      if (m.done) {
        setTotal(m.total)
        setBusy(false)
        if (m.error && m.error !== 'cancelled') setError(m.error)
        opRef.current = null
      }
    })
    const r = await window.api.largeJson.extract(docId, opId, path.trim(), PREVIEW_LIMIT)
    if (r.error) {
      setBusy(false)
      setError(r.error)
      opRef.current = null
    }
  }

  const cancel = (): void => {
    if (docId && opRef.current) void window.api.largeJson.cancel(docId, opRef.current)
    setBusy(false)
    opRef.current = null
  }

  const exportToFile = async (): Promise<void> => {
    if (!docId || !path.trim() || exporting) return
    const ext = format === 'json' ? 'json' : 'txt'
    const safePath = path.trim().replace(/[^\w.-]+/g, '_')
    const res = await window.api.file.saveDialog(`${baseName}.${safePath}.${ext}`, ext)
    if (res.canceled || !res.filePath) return
    setExporting(true)
    const r = await window.api.largeJson.extractToFile(docId, path.trim(), res.filePath, format)
    setExporting(false)
    if (r.error) addToast("Couldn't export values", 'error', { detail: r.error })
    else addToast(`Exported ${r.count.toLocaleString()} value${r.count === 1 ? '' : 's'}`, 'success')
  }

  const output = format === 'json'
    ? '[\n' + items.map((s) => '  ' + s).join(',\n') + '\n]'
    : items.join('\n')

  const empty = items.length === 0 && !busy && total === null

  return (
    <div className="flex flex-col h-full bg-content" data-testid="ljson-extract">
      {/* The extract bar: the dot path, the output format, Run (the main
          action) or Stop, Copy and Export. */}
      <div className="p-2.5 shrink-0 flex flex-wrap items-center gap-3 bg-toolbar edge-b">
        <input
          value={path}
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void run() }}
          placeholder="Dot path, like user.email"
          aria-label="Dot path"
          spellCheck={false}
          disabled={indexing}
          className={`${TEXT_FIELD} flex-1 min-w-[200px]`}
          data-testid="ljson-extract-path"
        />
        <Segmented<'plain' | 'json'>
          value={format}
          onChange={setFormat}
          options={[
            { key: 'plain', label: 'Plain' },
            { key: 'json', label: 'JSON' }
          ]}
        />
        {busy ? (
          <button type="button" onClick={cancel} className={BUTTON}>
            <Icon icon={Square} size={16} />
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void run()}
            disabled={indexing || !path.trim()}
            className={ACCENT_BUTTON}
            data-testid="ljson-extract-run"
          >
            Run
          </button>
        )}
        <CopyButton text={output} />
        <button
          type="button"
          onClick={() => void exportToFile()}
          disabled={indexing || !path.trim() || exporting}
          aria-label="Export every matching value to a file"
          className={BUTTON}
        >
          <Icon icon={Download} size={16} />
          {exporting ? 'Exporting…' : 'Export to file'}
        </button>
      </div>

      {(busy || total !== null) && (
        <div className="px-2.5 py-2 shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle text-[10px] font-medium text-fg-secondary tabular-nums">
          {busy && (
            <span className="inline-flex items-center gap-1">
              <Icon icon={LoaderCircle} size={14} className="animate-spin" />
              Scanning ({fileSize ? Math.min(100, Math.round((scanned / fileSize) * 100)) : 0}%)…
            </span>
          )}
          {total !== null && (
            <span className="text-fg" data-testid="ljson-extract-count">
              {total.toLocaleString()} {total === 1 ? 'value' : 'values'} found
              {total > PREVIEW_LIMIT ? `, first ${PREVIEW_LIMIT.toLocaleString()} shown` : ''}
            </span>
          )}
          {total !== null && total > PREVIEW_LIMIT && (
            <span>Export to file writes them all ({formatBytes(fileSize)} to scan)</span>
          )}
        </div>
      )}
      {error && <MessageBox kind="error" title="Couldn't extract values" detail={error} className="mx-2.5 mt-2.5 shrink-0" />}

      {empty ? (
        indexing
          ? <Wait label="Indexing…" className="flex-1" />
          : <EmptyState icon={TextSearch} label="Type a dot path and press Enter" className="flex-1" />
      ) : (
        <pre className="flex-1 overflow-auto p-3 text-xs font-mono text-fg whitespace-pre-wrap break-words select-text" data-testid="ljson-extract-output">
          {output}
        </pre>
      )}
    </div>
  )
}
