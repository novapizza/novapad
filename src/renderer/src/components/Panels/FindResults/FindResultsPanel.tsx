import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ArrowUpRight, ChevronDown, ChevronRight, Copy, Files, Link, ListChecks, SearchX, X } from 'lucide-react'
import { useSearchStore, FindResultLine, FindResultFile } from '../../../store/searchStore'
import { useEditorStore } from '../../../store/editorStore'
import { useFileOps } from '../../../hooks/useFileOps'
import { editorRegistry } from '../../../utils/editorRegistry'
import { formatBinding } from '../../../utils/shortcutCatalog'
import { cn } from '../../../lib/utils'
import { useCopy } from '../../Tools/shared'
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut
} from '../../ui/context-menu'
import { Icon } from '../../nova/Icon'
import { EmptyState, Wait } from '../../nova/Feedback'
import * as monaco from 'monaco-editor'

// ─── Row types for flat virtual list ─────────────────────────────────────────
/** Stable identity for a result line: `${fileIndex}:${resultIndex}`. Streaming only appends files, so keys stay valid. */
type RowKey = `${number}:${number}`

type Row =
  | { kind: 'file-header'; file: FindResultFile; hitCount: number; fileIndex: number }
  | { kind: 'result-line'; file: FindResultFile; result: FindResultLine; fileIndex: number; resultIndex: number; key: RowKey }

/** Keyboard-focus identity for any row: headers are `h:${fileIndex}`, lines reuse RowKey. */
type FocusKey = RowKey | `h:${number}`

/** Right-click target: file headers and result lines get different menu items. */
type CtxTarget = { kind: 'line'; key: RowKey } | { kind: 'header'; fileIndex: number } | null

const keyOfRow = (row: Row): FocusKey => (row.kind === 'file-header' ? `h:${row.fileIndex}` : row.key)

// Nova › Dense lists: 28px rows for both the file group rows and the matches.
const ROW_HEIGHT_HEADER = 28
const ROW_HEIGHT_LINE = 28

/** A row's own action: a 24px bare button, shown while the row is under the
 *  pointer or focused (Nova › Dense lists). */
const ROW_ACTION =
  'w-6 h-6 inline-flex items-center justify-center rounded-md border border-transparent text-fg-secondary hover:bg-toolbar-hover hover:border-line-subtle hover:text-fg'

// ─── Highlight match text within a line ──────────────────────────────────────
function HighlightedLine({
  lineText,
  column,
  endColumn
}: {
  lineText: string
  column: number
  endColumn: number
}) {
  const before = lineText.slice(0, column - 1)
  const match = lineText.slice(column - 1, endColumn - 1)
  const after = lineText.slice(endColumn - 1)

  const MAX = 200
  const trimmed = lineText.length > MAX
  const displayBefore = trimmed ? before.slice(-60) : before
  const displayAfter = trimmed ? after.slice(0, 60) : after

  // The line in the editor font (design/STYLEGUIDE.md › Differs), the match
  // marked in find-match.
  return (
    <span className="min-w-0 truncate whitespace-pre font-mono text-[11px] text-fg-secondary">
      {trimmed && before.length > 60 && <span className="text-fg-tertiary">…</span>}
      {displayBefore}
      <span className="bg-find-match text-fg">{match}</span>
      {displayAfter}
      {trimmed && after.length > 60 && <span className="text-fg-tertiary">…</span>}
    </span>
  )
}

// ─── Main panel ───────────────────────────────────────────────────────────────
export function FindResultsPanel() {
  const { findResults, findResultsNonce, isSearching, removeFindResultFile } = useSearchStore()
  const { buffers, setActive } = useEditorStore()
  const { openFiles } = useFileOps()

  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const toggleCollapse = useCallback((key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const rows = useMemo<Row[]>(() => {
    if (!findResults) return []
    const out: Row[] = []
    for (let i = 0; i < findResults.files.length; i++) {
      const file = findResults.files[i]
      const key = file.filePath ?? file.title
      out.push({ kind: 'file-header', file, hitCount: file.results.length, fileIndex: i })
      if (!collapsed.has(key)) {
        for (let r = 0; r < file.results.length; r++) {
          out.push({ kind: 'result-line', file, result: file.results[r], fileIndex: i, resultIndex: r, key: `${i}:${r}` })
        }
      }
    }
    return out
  }, [findResults, collapsed])

  const parentRef = useRef<HTMLDivElement>(null)

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (i) => rows[i].kind === 'file-header' ? ROW_HEIGHT_HEADER : ROW_HEIGHT_LINE,
    overscan: 10,
  })

  // ─── Selection & focus (view-local; cleared when a new search starts) ───────
  const [selected, setSelected] = useState<Set<RowKey>>(new Set())
  const [anchorKey, setAnchorKey] = useState<RowKey | null>(null)
  const [ctxTarget, setCtxTarget] = useState<CtxTarget>(null)
  const [focusKey, setFocusKey] = useState<FocusKey | null>(null)

  // findResultsNonce only bumps for a brand-new result set (not streaming appends or dismissals).
  useEffect(() => {
    setSelected(new Set())
    setAnchorKey(null)
    setCtxTarget(null)
    setFocusKey(null)
  }, [findResultsNonce])

  const rowIndexByKey = useMemo(() => {
    const m = new Map<FocusKey, number>()
    rows.forEach((r, i) => m.set(keyOfRow(r), i))
    return m
  }, [rows])

  /** Visible result-line keys in display order (collapsed files excluded): drives shift-range. */
  const visibleResultKeys = useMemo<RowKey[]>(
    () => rows.flatMap((r) => (r.kind === 'result-line' ? [r.key] : [])),
    [rows]
  )

  /** Every result-line key in file+line order, regardless of collapse: drives Copy all / Select all / output order. */
  const allKeys = useMemo<RowKey[]>(
    () =>
      findResults
        ? findResults.files.flatMap((f, fi) => f.results.map((_, ri) => `${fi}:${ri}` as RowKey))
        : [],
    [findResults]
  )

  // ─── Copy helpers (raw line text only, newline-joined, Notepad++ style) ─────
  const { copy } = useCopy()

  const buildText = useCallback(
    (keys: RowKey[]): string => {
      if (!findResults) return ''
      const order = new Map(allKeys.map((k, i) => [k, i]))
      return keys
        .slice()
        .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
        .map((key) => {
          const [fi, ri] = key.split(':').map(Number)
          return findResults.files[fi]?.results[ri]?.lineText
        })
        .filter((t): t is string => t != null)
        .join('\n')
    },
    [findResults, allKeys]
  )

  const copyKeys = useCallback(
    (keys: RowKey[]) => {
      const text = buildText(keys)
      if (!text) return
      copy(text, `${keys.length} line${keys.length !== 1 ? 's' : ''}`)
    },
    [buildText, copy]
  )

  const copySelected = useCallback(() => copyKeys([...selected]), [copyKeys, selected])
  const copyAll = useCallback(() => copyKeys(allKeys), [copyKeys, allKeys])
  const selectAll = useCallback(() => setSelected(new Set(allKeys)), [allKeys])

  const handleNavigate = useCallback(
    async (file: FindResultFile, lineNumber: number, column: number) => {
      if (file.bufferId) {
        setActive(file.bufferId)
      } else if (file.filePath) {
        const existing = buffers.find((b) => b.filePath === file.filePath)
        if (existing) {
          setActive(existing.id)
        } else {
          await openFiles([file.filePath])
        }
      }

      setTimeout(() => {
        const editor = editorRegistry.get()
        if (!editor) return
        const range = new monaco.Range(lineNumber, column, lineNumber, column)
        editor.setPosition({ lineNumber, column })
        editor.revealLineInCenter(lineNumber)
        editor.setSelection(range)
        editor.focus()
      }, 50)
    },
    [buffers, setActive, openFiles]
  )

  /** Open a file from its header row (jump to the first hit). */
  const openFile = useCallback(
    (file: FindResultFile) => {
      const first = file.results[0]
      void handleNavigate(file, first?.lineNumber ?? 1, first?.column ?? 1)
    },
    [handleNavigate]
  )

  /** Remove one file from the results and remap the view-local keys (indices above it shift down). */
  const dismissFile = useCallback(
    (fi: number) => {
      const remapLine = (key: RowKey | null): RowKey | null => {
        if (!key) return null
        const [f, r] = key.split(':').map(Number)
        if (f === fi) return null
        return f > fi ? (`${f - 1}:${r}` as RowKey) : key
      }
      setSelected((prev) => new Set([...prev].map(remapLine).filter((k): k is RowKey => k != null)))
      setAnchorKey((k) => remapLine(k))
      setCtxTarget(null)
      setFocusKey((k) => {
        if (!k) return null
        if (k.startsWith('h:')) {
          const f = Number(k.slice(2))
          if (f === fi) return null
          return f > fi ? `h:${f - 1}` : k
        }
        return remapLine(k as RowKey)
      })
      removeFindResultFile(fi)
    },
    [removeFindResultFile]
  )

  const handleRowClick = useCallback(
    (e: React.MouseEvent, row: Extract<Row, { kind: 'result-line' }>) => {
      const meta = e.metaKey || e.ctrlKey
      setFocusKey(row.key)
      if (e.shiftKey && anchorKey) {
        // Range select over visible rows between the anchor and the clicked row; no navigation.
        const a = visibleResultKeys.indexOf(anchorKey)
        const b = visibleResultKeys.indexOf(row.key)
        if (a !== -1 && b !== -1) {
          const [lo, hi] = a < b ? [a, b] : [b, a]
          setSelected(new Set(visibleResultKeys.slice(lo, hi + 1)))
        }
        parentRef.current?.focus({ preventScroll: true })
      } else if (meta) {
        // Toggle membership; no navigation.
        setSelected((prev) => {
          const next = new Set(prev)
          if (next.has(row.key)) next.delete(row.key)
          else next.add(row.key)
          return next
        })
        setAnchorKey(row.key)
        parentRef.current?.focus({ preventScroll: true })
      } else {
        // Plain click: select this row and navigate (existing behavior).
        setSelected(new Set([row.key]))
        setAnchorKey(row.key)
        void handleNavigate(row.file, row.result.lineNumber, row.result.column)
      }
    },
    [anchorKey, visibleResultKeys, handleNavigate]
  )

  /** Move keyboard focus to rows[i] (clamped) and keep it scrolled into view. */
  const focusRowAt = useCallback(
    (i: number): Row => {
      const idx = Math.max(0, Math.min(rows.length - 1, i))
      const row = rows[idx]
      setFocusKey(keyOfRow(row))
      virtualizer.scrollToIndex(idx)
      return row
    },
    [rows, virtualizer]
  )

  // Scoped to the panel container (fires only when it has DOM focus) so Monaco's own keys are untouched.
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        const k = e.key.toLowerCase()
        if (k === 'c' && selected.size > 0) {
          e.preventDefault()
          copySelected()
        } else if (k === 'a' && allKeys.length > 0) {
          e.preventDefault()
          selectAll()
        }
        return
      }

      // ── VSCode-style tree navigation ──
      if (rows.length === 0) return
      const idx = focusKey != null ? (rowIndexByKey.get(focusKey) ?? -1) : -1
      const focusedRow = idx >= 0 ? rows[idx] : null

      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowUp': {
          e.preventDefault()
          const next = focusRowAt(idx === -1 ? 0 : idx + (e.key === 'ArrowDown' ? 1 : -1))
          if (next.kind === 'result-line') {
            if (e.shiftKey && anchorKey) {
              const a = visibleResultKeys.indexOf(anchorKey)
              const b = visibleResultKeys.indexOf(next.key)
              if (a !== -1 && b !== -1) {
                const [lo, hi] = a < b ? [a, b] : [b, a]
                setSelected(new Set(visibleResultKeys.slice(lo, hi + 1)))
              }
            } else {
              setSelected(new Set([next.key]))
              setAnchorKey(next.key)
            }
          }
          break
        }
        case 'ArrowRight': {
          if (!focusedRow) break
          e.preventDefault()
          if (focusedRow.kind === 'file-header') {
            const ck = focusedRow.file.filePath ?? focusedRow.file.title
            if (collapsed.has(ck)) toggleCollapse(ck)
            else if (focusedRow.hitCount > 0) focusRowAt(idx + 1) // step into the first hit
          }
          break
        }
        case 'ArrowLeft': {
          if (!focusedRow) break
          e.preventDefault()
          if (focusedRow.kind === 'file-header') {
            const ck = focusedRow.file.filePath ?? focusedRow.file.title
            if (!collapsed.has(ck)) toggleCollapse(ck)
          } else {
            // Jump back to the parent file header.
            const headerIdx = rowIndexByKey.get(`h:${focusedRow.fileIndex}`)
            if (headerIdx != null) focusRowAt(headerIdx)
          }
          break
        }
        case 'Enter': {
          if (!focusedRow) break
          e.preventDefault()
          if (focusedRow.kind === 'file-header') openFile(focusedRow.file)
          else void handleNavigate(focusedRow.file, focusedRow.result.lineNumber, focusedRow.result.column)
          break
        }
      }
    },
    [selected, copySelected, selectAll, allKeys, rows, focusKey, rowIndexByKey, focusRowAt, anchorKey, visibleResultKeys, collapsed, toggleCollapse, openFile, handleNavigate]
  )

  const copyKey = formatBinding('Mod+C')
  const selectAllKey = formatBinding('Mod+A')

  // Rows per design/STYLEGUIDE.md › Bottom panel and Nova › Dense lists: the
  // file as a 28px group row at the Item rank, each match a 28px row with
  // the line in the editor font. hover-overlay under the pointer; the
  // selected match (and a file row with keyboard focus) the selection ring.
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div
        data-testid="find-results-list"
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-2.5 outline-none focus-visible:outline-none"
        ref={parentRef}
        tabIndex={0}
        onKeyDown={handleKeyDown}
      >
        {!findResults || findResults.files.length === 0 ? (
          isSearching ? <Wait label="Searching…" /> : <EmptyState icon={SearchX} label="No matches" />
        ) : (
          <ContextMenu>
            <ContextMenuTrigger asChild>
              <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                {virtualizer.getVirtualItems().map((vItem) => {
                  const row = rows[vItem.index]

                  if (row.kind === 'file-header') {
                    const key = row.file.filePath ?? row.file.title
                    const isCollapsed = collapsed.has(key)
                    const isFocused = focusKey === `h:${row.fileIndex}`
                    return (
                      <div
                        key={vItem.key}
                        data-testid="find-result-header"
                        data-file-index={row.fileIndex}
                        style={{ position: 'absolute', top: vItem.start, left: 0, right: 0, height: ROW_HEIGHT_HEADER }}
                        className={cn(
                          'group hover-overlay flex items-center gap-1.5 px-2.5 rounded-md text-fg',
                          isFocused && 'selection-ring'
                        )}
                        onClick={() => {
                          toggleCollapse(key)
                          setFocusKey(`h:${row.fileIndex}`)
                          parentRef.current?.focus({ preventScroll: true })
                        }}
                        onContextMenu={() => setCtxTarget({ kind: 'header', fileIndex: row.fileIndex })}
                        aria-expanded={!isCollapsed}
                      >
                        <Icon icon={isCollapsed ? ChevronRight : ChevronDown} size={14} className="text-fg-secondary" />
                        <span className="flex-1 truncate text-[11px] font-semibold">{row.file.filePath ?? row.file.title}</span>
                        <span className={cn('shrink-0 text-[10px] font-medium text-fg-secondary tabular-nums group-hover:hidden', isFocused && 'hidden')}>
                          {row.hitCount.toLocaleString('en-US')}
                        </span>
                        {/* The row's own actions replace the count while the
                            row is under the pointer or focused. */}
                        <div className={cn('items-center gap-1 shrink-0', isFocused ? 'flex' : 'hidden group-hover:flex')}>
                          <button
                            type="button"
                            data-testid="find-result-open"
                            data-tip="Open"
                            aria-label="Open file"
                            className={ROW_ACTION}
                            onClick={(e) => {
                              e.stopPropagation()
                              openFile(row.file)
                            }}
                          >
                            <Icon icon={ArrowUpRight} size={16} />
                          </button>
                          <button
                            type="button"
                            data-testid="find-result-dismiss"
                            data-tip="Dismiss"
                            aria-label="Dismiss file from results"
                            className={ROW_ACTION}
                            onClick={(e) => {
                              e.stopPropagation()
                              dismissFile(row.fileIndex)
                            }}
                          >
                            <Icon icon={X} size={16} />
                          </button>
                        </div>
                      </div>
                    )
                  }

                  // result-line
                  const isSel = selected.has(row.key)
                  return (
                    <div
                      key={vItem.key}
                      data-testid="find-result-line"
                      data-key={row.key}
                      style={{ position: 'absolute', top: vItem.start, left: 0, right: 0, height: ROW_HEIGHT_LINE }}
                      className={cn(
                        'hover-overlay flex items-center gap-2 pl-[30px] pr-2.5 rounded-md',
                        isSel && 'selection-ring'
                      )}
                      onClick={(e) => handleRowClick(e, row)}
                      onMouseDown={(e) => {
                        if (e.shiftKey) e.preventDefault()
                      }}
                      onContextMenu={() => setCtxTarget({ kind: 'line', key: row.key })}
                      aria-selected={isSel}
                    >
                      <span className="shrink-0 min-w-8 text-right text-[10px] font-medium text-fg-tertiary tabular-nums">{row.result.lineNumber}</span>
                      <HighlightedLine
                        lineText={row.result.lineText}
                        column={row.result.column}
                        endColumn={row.result.endColumn}
                      />
                    </div>
                  )
                })}
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent>
              {(() => {
                const ctxFile =
                  ctxTarget == null
                    ? null
                    : ctxTarget.kind === 'header'
                      ? findResults.files[ctxTarget.fileIndex]
                      : findResults.files[Number(ctxTarget.key.split(':')[0])]
                return (
                  <>
                    {ctxTarget?.kind === 'line' && !selected.has(ctxTarget.key) ? (
                      <ContextMenuItem icon={Copy} onSelect={() => copyKeys([ctxTarget.key])}>
                        Copy
                        <ContextMenuShortcut>{copyKey}</ContextMenuShortcut>
                      </ContextMenuItem>
                    ) : (
                      <ContextMenuItem icon={Copy} disabled={selected.size === 0} onSelect={copySelected}>
                        Copy selected{selected.size > 0 ? ` (${selected.size})` : ''}
                        <ContextMenuShortcut>{copyKey}</ContextMenuShortcut>
                      </ContextMenuItem>
                    )}
                    <ContextMenuItem icon={Files} disabled={allKeys.length === 0} onSelect={copyAll}>
                      Copy all
                    </ContextMenuItem>
                    <ContextMenuItem
                      icon={Link}
                      disabled={!ctxFile?.filePath}
                      onSelect={() => ctxFile?.filePath && copy(ctxFile.filePath, 'Path')}
                    >
                      Copy path
                    </ContextMenuItem>
                    {ctxTarget?.kind === 'header' && ctxFile && (
                      <>
                        <ContextMenuSeparator />
                        <ContextMenuItem icon={ArrowUpRight} onSelect={() => openFile(ctxFile)}>Open file</ContextMenuItem>
                        <ContextMenuItem icon={X} onSelect={() => dismissFile(ctxTarget.fileIndex)}>Dismiss</ContextMenuItem>
                      </>
                    )}
                    <ContextMenuSeparator />
                    <ContextMenuItem icon={ListChecks} disabled={allKeys.length === 0} onSelect={selectAll}>
                      Select all
                      <ContextMenuShortcut>{selectAllKey}</ContextMenuShortcut>
                    </ContextMenuItem>
                  </>
                )
              })()}
            </ContextMenuContent>
          </ContextMenu>
        )}
      </div>
    </div>
  )
}
