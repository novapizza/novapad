import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Braces, Redo2, Search, SearchX, Undo2, LoaderCircle, ListTree } from 'lucide-react'
import { useEditorStore } from '../../store/editorStore'
import { useLargeJsonStore } from '../../store/largeJsonStore'
import { formatBytes } from '../../utils/largeFileRouting'
import { newOpId, saveLargeJson } from '../../utils/largeJsonOps'
import { useRecordPager } from './useRecordPager'
import { RecordRow, RowStatus } from './RecordRow'
import { RecordEditor } from './RecordEditor'
import { ExtractPanel } from './ExtractPanel'
import { Icon } from '../nova/Icon'
import { PanelHeader } from '../nova/PanelHeader'
import { Segmented } from '../nova/Segmented'
import { EmptyState, MessageBox, Wait } from '../nova/Feedback'
import { ACCENT_BUTTON, ICON_BUTTON } from '../nova/button-classes'
import { SearchField } from '../QuickPick/SearchField'
import { formatBinding } from '../../utils/shortcutCatalog'

const SEARCH_LIMIT = 10000
// A dense row with a second line (Nova › Cards, lists › Dense lists).
const ROW_ESTIMATE = 40

type View = 'records' | 'extract'

/**
 * Tab body for a `kind: 'largeJson'` buffer. Virtualised list of records
 * fetched by page from the worker; per-record expand (tree), edit (Monaco
 * modal) and delete; streaming search filter; Extract tab.
 */
export const LargeJsonTab: React.FC<{ bufferId: string }> = ({ bufferId }) => {
  const doc = useLargeJsonStore((s) => s.docs[bufferId])
  const buf = useEditorStore((s) => s.buffers.find((b) => b.id === bufferId))
  const applyEdit = useLargeJsonStore((s) => s.applyEdit)
  const undo = useLargeJsonStore((s) => s.undo)
  const redo = useLargeJsonStore((s) => s.redo)
  const patchDoc = useLargeJsonStore((s) => s.patchDoc)

  const [view, setView] = useState<View>('records')
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [editing, setEditing] = useState<number | null>(null)
  const [searchInput, setSearchInput] = useState('')

  const docId = doc?.docId ?? null
  const version = doc?.version ?? 0
  const pager = useRecordPager(docId, version)

  // Rows = every record, or only search hits while a filter is active.
  const filtered = doc?.searchResults
  const rowCount = filtered ? filtered.length : (doc?.recordCount ?? 0)
  const indexOfRow = useCallback((row: number) => (filtered ? filtered[row] : row), [filtered])

  const parentRef = useRef<HTMLDivElement>(null)
  // Segmented has no per-option props; give its buttons the test ids the
  // old view strip had (`ljson-view-records`, `ljson-view-extract`).
  const viewBarRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    viewBarRef.current?.querySelectorAll<HTMLButtonElement>('button[data-key]').forEach((b) => {
      b.setAttribute('data-testid', `ljson-view-${b.dataset.key}`)
    })
  })
  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_ESTIMATE,
    overscan: 12,
    getItemKey: (row) => indexOfRow(row)
  })
  const virtualItems = virtualizer.getVirtualItems()

  // Prefetch the visible pages.
  useEffect(() => {
    pager.ensure(virtualItems.map((v) => indexOfRow(v.index)))
  }, [virtualItems, pager, indexOfRow])

  // Reset local view state when the document changes identity.
  useEffect(() => {
    setExpanded(new Set())
    setEditing(null)
  }, [docId, version])

  const toggle = useCallback((index: number) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }, [])

  const textFor = useCallback(
    (index: number): { text: string | undefined; status: RowStatus } => {
      const ov = doc?.overlay.get(index)
      if (doc?.overlay.has(index)) {
        if (ov === null) return { text: pager.get(index), status: 'deleted' }
        return { text: ov ?? undefined, status: 'edited' }
      }
      return { text: pager.get(index), status: 'original' }
    },
    [doc?.overlay, pager]
  )

  const runSearch = useCallback(
    async (q: string) => {
      if (!docId || !doc) return
      if (doc.searchOpId) void window.api.largeJson.cancel(docId, doc.searchOpId)
      const query = q.trim()
      if (!query) {
        patchDoc(bufferId, { searchQuery: '', searchOpId: null, searchResults: null, searchBusy: false, searchTotal: 0, searchTruncated: false })
        return
      }
      const opId = newOpId('search')
      patchDoc(bufferId, { searchQuery: query, searchOpId: opId, searchResults: [], searchBusy: true, searchTotal: 0, searchTruncated: false, searchScanned: 0 })
      const r = await window.api.largeJson.search(docId, opId, query, SEARCH_LIMIT)
      if (r.error) patchDoc(bufferId, { searchBusy: false })
    },
    [bufferId, doc, docId, patchDoc]
  )

  const clearSearch = (): void => {
    setSearchInput('')
    void runSearch('')
  }

  // Keyboard: Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) for the overlay, Ctrl+S to save.
  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (editing !== null) return
    const mod = e.ctrlKey || e.metaKey
    if (!mod) return
    const k = e.key.toLowerCase()
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(bufferId) }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(bufferId) }
    else if (k === 's' && !e.shiftKey) { e.preventDefault(); void saveLargeJson(bufferId, null) }
  }

  const baseName = useMemo(() => (buf?.title ?? 'data.json').replace(/\.[^.]+$/, '') || 'data', [buf?.title])

  if (!doc) {
    return <Wait label="Opening…" className="h-full" />
  }

  const pct = doc.size ? Math.min(100, Math.round((doc.bytesScanned / doc.size) * 100)) : 0
  const editCount = doc.overlay.size

  return (
    <section className="flex flex-col h-full outline-none relative bg-content" tabIndex={-1} onKeyDown={onKeyDown} data-testid="ljson-tab">
      {/* Header (PanelHeader): the name at the Section rank, the file's
          size, kind and record count at the Meta rank, then Undo, Redo and
          Save. */}
      <PanelHeader
        title="Large JSON"
        meta={
          <span className="inline-flex items-center gap-3">
            <span>
              {formatBytes(doc.size)}
              {doc.mode ? `, ${doc.mode === 'array' ? 'array of records' : 'NDJSON'}` : ''}
            </span>
            <span data-testid="ljson-count">
              {doc.indexing ? (
                <span className="inline-flex items-center gap-1">
                  <Icon icon={LoaderCircle} size={14} className="animate-spin" />
                  Indexing ({pct}%, {doc.recordCount.toLocaleString()} records)…
                </span>
              ) : doc.indexError ? (
                <span className="text-danger-text">{"Couldn't index this file"}</span>
              ) : (
                `${doc.recordCount.toLocaleString()} records`
              )}
            </span>
            {editCount > 0 && (
              <span className="text-fg" data-testid="ljson-edit-count">
                {editCount.toLocaleString()} pending {editCount === 1 ? 'change' : 'changes'}
              </span>
            )}
          </span>
        }
      >
        <button
          type="button"
          data-tip={`Undo (${formatBinding('Mod+Z')})`}
          aria-label="Undo"
          disabled={doc.undo.length === 0}
          onClick={() => undo(bufferId)}
          className={ICON_BUTTON}
        >
          <Icon icon={Undo2} size={16} />
        </button>
        <button
          type="button"
          data-tip={`Redo (${formatBinding('Mod+Shift+Z')})`}
          aria-label="Redo"
          disabled={doc.redo.length === 0}
          onClick={() => redo(bufferId)}
          className={ICON_BUTTON}
        >
          <Icon icon={Redo2} size={16} />
        </button>
        <button
          type="button"
          aria-label="Save"
          disabled={editCount === 0 || doc.saving || doc.indexing}
          onClick={() => void saveLargeJson(bufferId, null)}
          className={ACCENT_BUTTON}
          data-testid="ljson-save"
        >
          {doc.saving && <Icon icon={LoaderCircle} size={16} className="animate-spin" />}
          {doc.saving ? 'Saving…' : 'Save'}
        </button>
      </PanelHeader>

      {/* View bar: Records | Extract, and the records filter. */}
      <div ref={viewBarRef} className="h-[53px] pb-px px-2.5 shrink-0 flex items-center gap-3 bg-toolbar edge-b">
        <Segmented<View>
          value={view}
          onChange={setView}
          options={[
            { key: 'records', label: 'Records', icon: ListTree },
            { key: 'extract', label: 'Extract', icon: Search }
          ]}
        />

        {view === 'records' && (
          <>
            <SearchField
              value={searchInput}
              onChange={(v) => {
                setSearchInput(v)
                if (!v) void runSearch('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runSearch(searchInput)
                if (e.key === 'Escape') clearSearch()
              }}
              placeholder="Filter records (Enter)"
              aria-label="Filter records"
              disabled={doc.indexing}
              className="flex-1 min-w-0 max-w-md"
              data-testid="ljson-search"
            />
            {doc.searchQuery && (
              <span className="shrink-0 whitespace-nowrap text-[10px] font-medium text-fg-secondary tabular-nums" data-testid="ljson-search-status">
                {doc.searchBusy ? (
                  <span className="inline-flex items-center gap-1">
                    <Icon icon={LoaderCircle} size={14} className="animate-spin" />
                    Searching ({doc.size ? Math.min(100, Math.round((doc.searchScanned / doc.size) * 100)) : 0}%)…
                  </span>
                ) : (
                  `${doc.searchTotal.toLocaleString()} match${doc.searchTotal === 1 ? '' : 'es'}${doc.searchTruncated ? ' (first ' + SEARCH_LIMIT.toLocaleString() + ')' : ''}`
                )}
              </span>
            )}
          </>
        )}
      </div>

      {/* Body */}
      {view === 'extract' ? (
        <div className="flex-1 min-h-0">
          <ExtractPanel docId={docId} indexing={doc.indexing} fileSize={doc.size} baseName={baseName} />
        </div>
      ) : doc.indexError && doc.recordCount === 0 ? (
        <div className="flex-1 flex items-center justify-center p-3">
          <MessageBox kind="error" title="Couldn't index this file" detail={doc.indexError} className="max-w-md" />
        </div>
      ) : (
        <>
        {doc.indexError && (
          <div className="p-3 shrink-0">
            <MessageBox kind="error" title="Couldn't index the whole file" detail={doc.indexError} />
          </div>
        )}
        <div ref={parentRef} className="flex-1 overflow-auto" data-testid="ljson-list">
          {rowCount === 0 && !doc.indexing && (
            <EmptyState icon={doc.searchQuery ? SearchX : Braces} label={doc.searchQuery ? 'No records match' : 'No records'} className="h-full" />
          )}
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {virtualItems.map((v) => {
              const index = indexOfRow(v.index)
              const { text, status } = textFor(index)
              return (
                <div
                  key={v.key}
                  data-index={v.index}
                  ref={virtualizer.measureElement}
                  style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${v.start}px)` }}
                >
                  <RecordRow
                    index={index}
                    text={text}
                    status={status}
                    expanded={expanded.has(index)}
                    onToggle={toggle}
                    onEdit={setEditing}
                    onDelete={(i) => applyEdit(bufferId, i, null)}
                    onRevert={(i) => applyEdit(bufferId, i, undefined)}
                  />
                </div>
              )
            })}
          </div>
        </div>
        </>
      )}

      {editing !== null && (
        <RecordEditor
          key={editing}
          index={editing}
          initialText={textFor(editing).text ?? ''}
          onApply={(t) => { applyEdit(bufferId, editing, t); setEditing(null) }}
          onCancel={() => setEditing(null)}
        />
      )}
    </section>
  )
}
