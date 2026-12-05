import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeftRight, ArrowRight, Columns2, AlignJustify, ChevronUp, ChevronDown,
  WrapText, ChevronsUpDown, Copy, CaseSensitive, Pilcrow, FoldVertical, GitCompare,
} from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import {
  diffNormalised, buildSideBySide, buildUnifiedDisplayRows, buildUnifiedPatch,
  inlineDiff, type SideBySideRow, type UnifiedDisplayRow, type InlineOp,
} from '../../utils/textDiff'
import { Icon, type IconComponent } from '../nova/Icon'
import { OnStrip } from '../nova/OnStrip'
import { Segmented } from '../nova/Segmented'
import { EmptyState } from '../nova/Feedback'
import { ICON_BUTTON } from '../nova/button-classes'

/**
 * Compare: a page over the editor (design/STYLEGUIDE.md › Pages over the
 * editor), launched from a tab's right-click → "Compare with…" → pick another
 * open tab. It covers everything between the top bar (53px) and the bottom
 * bar (15px). Its header is a 53px toolbar bar with the title at the Section
 * rank and the controls at the right. No close button of its own: the top
 * bar's gear turns into a Back arrow that calls `closeCompare`, and Esc does
 * the same. Both buffer contents come in via uiStore.
 *
 * Inline highlights and side-by-side / unified algorithms are ported from
 * exifmaster-pro/components/TextDiff.tsx. Changed lines use the diff roles
 * (design/STYLEGUIDE.md › Extra colours).
 */
type ViewMode = 'sidebyside' | 'unified'

export const CompareOverlay: React.FC = () => {
  const compareLeft = useUIStore((s) => s.compareLeft)
  const compareRight = useUIStore((s) => s.compareRight)
  const closeCompare = useUIStore((s) => s.closeCompare)
  const openCompare = useUIStore((s) => s.openCompare)

  const [ignoreWs, setIgnoreWs] = useState(false)
  const [ignoreCase, setIgnoreCase] = useState(false)
  const [hideEqual, setHideEqual] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('sidebyside')
  const [wordWrap, setWordWrap] = useState(true)
  const [activeHunk, setActiveHunk] = useState(0)
  const [expandedHunks, setExpandedHunks] = useState<Set<number>>(new Set())

  // Esc closes the page. Mirrors usePreviewFullscreen's pattern but kept
  // local because Compare isn't tied to the preview state.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeCompare()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeCompare])

  if (!compareLeft || !compareRight) return null

  return (
    <CompareView
      left={compareLeft}
      right={compareRight}
      onSwap={() => openCompare(compareRight, compareLeft)}
      ignoreWs={ignoreWs}
      setIgnoreWs={setIgnoreWs}
      ignoreCase={ignoreCase}
      setIgnoreCase={setIgnoreCase}
      hideEqual={hideEqual}
      setHideEqual={setHideEqual}
      viewMode={viewMode}
      setViewMode={setViewMode}
      wordWrap={wordWrap}
      setWordWrap={setWordWrap}
      activeHunk={activeHunk}
      setActiveHunk={setActiveHunk}
      expandedHunks={expandedHunks}
      setExpandedHunks={setExpandedHunks}
    />
  )
}

interface CompareViewProps {
  left: { title: string; content: string }
  right: { title: string; content: string }
  onSwap: () => void
  ignoreWs: boolean
  setIgnoreWs: (v: boolean) => void
  ignoreCase: boolean
  setIgnoreCase: (v: boolean) => void
  hideEqual: boolean
  setHideEqual: (v: boolean) => void
  viewMode: ViewMode
  setViewMode: (v: ViewMode) => void
  wordWrap: boolean
  setWordWrap: (v: boolean) => void
  activeHunk: number
  setActiveHunk: (v: number | ((cur: number) => number)) => void
  expandedHunks: Set<number>
  setExpandedHunks: React.Dispatch<React.SetStateAction<Set<number>>>
}

/** A framed icon button that switches an option, with the on strip while
 *  it's on (Nova › Buttons and controls › On state). */
const OptionButton: React.FC<{
  icon: IconComponent
  tip: string
  label: string
  on: boolean
  onChange: (v: boolean) => void
}> = ({ icon, tip, label, on, onChange }) => (
  <button
    type="button"
    onClick={() => onChange(!on)}
    className={`${ICON_BUTTON} relative group/on`}
    data-tip={tip}
    aria-label={label}
    aria-pressed={on}
  >
    <Icon icon={icon} size={16} />
    {on && <OnStrip />}
  </button>
)

const CompareView: React.FC<CompareViewProps> = ({
  left, right, onSwap,
  ignoreWs, setIgnoreWs, ignoreCase, setIgnoreCase, hideEqual, setHideEqual,
  viewMode, setViewMode, wordWrap, setWordWrap,
  activeHunk, setActiveHunk, expandedHunks, setExpandedHunks,
}) => {
  const { ops, stats } = useMemo(
    () => diffNormalised(left.content, right.content, ignoreWs, ignoreCase),
    [left.content, right.content, ignoreWs, ignoreCase]
  )

  const sideRows = useMemo(() => {
    const all = buildSideBySide(ops)
    return hideEqual ? all.filter((r) => r.type !== 'equal') : all
  }, [ops, hideEqual])

  const unifiedRows = useMemo(
    () => buildUnifiedDisplayRows(ops, 3, expandedHunks),
    [ops, expandedHunks]
  )
  const unifiedPatch = useMemo(() => buildUnifiedPatch(ops), [ops])

  const hunkCount = useMemo(() => {
    if (viewMode === 'sidebyside') {
      let count = 0
      for (let i = 0; i < sideRows.length; i++) {
        if (sideRows[i].type !== 'equal' && (i === 0 || sideRows[i - 1].type === 'equal')) count++
      }
      return count
    }
    return unifiedRows.filter((r) => r.type === 'hunk').length
  }, [sideRows, unifiedRows, viewMode])

  // Reset active hunk + expansions whenever the diff itself changes.
  useEffect(() => {
    setActiveHunk(0)
    setExpandedHunks(new Set())
  }, [ops, viewMode, setActiveHunk, setExpandedHunks])

  const onExpandHunk = useCallback(
    (idx: number) => {
      setExpandedHunks((prev) => {
        const next = new Set(prev)
        next.add(idx)
        return next
      })
    },
    [setExpandedHunks]
  )

  const handleCopyPatch = () => {
    if (!unifiedPatch) return
    const { addToast } = useUIStore.getState()
    navigator.clipboard.writeText(unifiedPatch).then(
      () => addToast('Patch copied', 'success'),
      (err: unknown) => addToast("Couldn't copy patch", 'error', { detail: err instanceof Error ? err.message : String(err) })
    )
  }

  const hasDiff = stats.added > 0 || stats.removed > 0

  return (
    <div
      className="fixed inset-x-0 top-[53px] bottom-[15px] z-40 flex flex-col overflow-hidden bg-content"
      data-testid="compare-overlay"
    >
      {/* Header: title, the two files and the counts at the left; the
          controls at the right, groups gap-10, buttons gap-3. */}
      <header className="h-[53px] pb-px pl-3 pr-2.5 shrink-0 flex items-center gap-10 bg-toolbar edge-b app-drag">
        <div className="flex-1 min-w-0 flex items-center gap-3">
          <h2 className="shrink-0 text-sm font-semibold text-fg">Compare</h2>
          <div className="min-w-0 flex items-center gap-1.5 text-xs font-medium text-fg-secondary">
            <span className="truncate" data-tip={left.title}>{left.title}</span>
            <Icon icon={ArrowRight} size={14} className="text-fg-tertiary" />
            <span className="truncate" data-tip={right.title}>{right.title}</span>
          </div>
          <div className="shrink-0 flex items-center gap-2 text-[10px] font-medium tabular-nums">
            <span className="text-diff-add-text" data-testid="compare-stat-added">+{stats.added}</span>
            <span className="text-diff-del-text" data-testid="compare-stat-removed">-{stats.removed}</span>
            <span className="text-fg-secondary" data-testid="compare-stat-equal">{stats.equal} unchanged</span>
            {!hasDiff && <span className="text-fg-secondary">Files are identical</span>}
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-10">
          {hasDiff && hunkCount > 0 && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveHunk((h) => Math.max(0, h - 1))}
                disabled={activeHunk === 0}
                className={ICON_BUTTON}
                data-tip="Previous"
                aria-label="Previous change"
              >
                <Icon icon={ChevronUp} size={16} />
              </button>
              <span className="min-w-8 text-center text-[11px] font-medium text-fg-secondary tabular-nums">
                {activeHunk + 1} of {hunkCount}
              </span>
              <button
                type="button"
                onClick={() => setActiveHunk((h) => Math.min(hunkCount - 1, h + 1))}
                disabled={activeHunk === hunkCount - 1}
                className={ICON_BUTTON}
                data-tip="Next"
                aria-label="Next change"
              >
                <Icon icon={ChevronDown} size={16} />
              </button>
            </div>
          )}

          <div className="flex items-center gap-3">
            <OptionButton icon={Pilcrow} tip="Whitespace" label="Ignore whitespace" on={ignoreWs} onChange={setIgnoreWs} />
            <OptionButton icon={CaseSensitive} tip="Case" label="Ignore case" on={ignoreCase} onChange={setIgnoreCase} />
            <OptionButton icon={FoldVertical} tip="Unchanged" label="Hide unchanged lines" on={hideEqual} onChange={setHideEqual} />
            <OptionButton icon={WrapText} tip="Wrap" label="Wrap long lines" on={wordWrap} onChange={setWordWrap} />
            <Segmented<ViewMode>
              value={viewMode}
              onChange={setViewMode}
              options={[
                { key: 'sidebyside', icon: Columns2, title: 'Side by side', tip: 'Split' },
                { key: 'unified', icon: AlignJustify, title: 'Unified' },
              ]}
            />
          </div>

          <div className="flex items-center gap-3">
            <button type="button" onClick={onSwap} className={ICON_BUTTON} data-tip="Swap" aria-label="Swap sides">
              <Icon icon={ArrowLeftRight} size={16} />
            </button>
            <button
              type="button"
              onClick={handleCopyPatch}
              disabled={!unifiedPatch}
              className={ICON_BUTTON}
              data-tip="Copy patch"
              aria-label="Copy unified patch"
            >
              <Icon icon={Copy} size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* Diff body */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {viewMode === 'sidebyside' ? (
          <SideBySideView
            rows={sideRows}
            activeHunk={activeHunk}
            wordWrap={wordWrap}
            leftTitle={left.title}
            rightTitle={right.title}
          />
        ) : (
          <UnifiedView
            rows={unifiedRows}
            activeHunk={activeHunk}
            wordWrap={wordWrap}
            onExpandHunk={onExpandHunk}
          />
        )}
      </div>
    </div>
  )
}

// ── Inline span renderer ────────────────────────────────────────────────────

/** Changed words inside a changed line: the diff role one step stronger. */
const InlineSpans: React.FC<{ ops: InlineOp[] }> = ({ ops }) => (
  <>
    {ops.map((op, i) => {
      if (op.type === 'equal') return <span key={i}>{op.text}</span>
      return (
        <mark
          key={i}
          className={`rounded-sm text-inherit ${op.type === 'del' ? 'bg-diff-del-word' : 'bg-diff-add-word'}`}
        >
          {op.text}
        </mark>
      )
    })}
  </>
)

/** Instant scroll to a change (Nova › Motion: scrolling jumps, no glide). */
function scrollToHunk(container: HTMLElement | null, el: HTMLElement | null | undefined): void {
  if (!el || !container) return
  container.scrollTo({ top: Math.max(0, el.offsetTop - 48) })
}

const NO_CHANGES = (
  <div className="h-full flex items-center justify-center">
    <EmptyState icon={GitCompare} label="No changes" />
  </div>
)

// Shared cell looks. Code keeps the editor font (design/STYLEGUIDE.md ›
// Differs); line numbers are Meta-rank Manrope.
const NUM_CELL = 'px-2 py-0.5 text-right align-top select-none text-[10px] font-medium tabular-nums'
const codeCell = (wordWrap: boolean) =>
  'px-3 py-0.5 align-top ' + (wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre')

// ── Side-by-side view ──────────────────────────────────────────────────────

const SideBySideView: React.FC<{
  rows: SideBySideRow[]
  activeHunk: number
  wordWrap: boolean
  leftTitle: string
  rightTitle: string
}> = ({ rows, activeHunk, wordWrap, leftTitle, rightTitle }) => {
  const scrollRef = useRef<HTMLDivElement>(null)
  const hunkRefs = useRef<(HTMLTableRowElement | null)[]>([])

  // Precompute which row index begins each hunk so we can scroll into view
  // when the user clicks the previous / next change buttons.
  const rowToHunkId = useMemo(() => {
    const map = new Map<number, number>()
    let hunkId = 0
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].type !== 'equal' && (i === 0 || rows[i - 1].type === 'equal')) {
        map.set(i, hunkId++)
      }
    }
    return map
  }, [rows])

  useEffect(() => {
    scrollToHunk(scrollRef.current, hunkRefs.current[activeHunk])
  }, [activeHunk])

  if (rows.length === 0) return NO_CHANGES

  // A table header per Nova › Dense lists: on toolbar at the Meta rank,
  // fg-secondary, a line edge under it, staying put while rows scroll.
  const TH = 'h-7 px-3 text-left text-[10px] font-medium text-fg-secondary truncate'

  return (
    <div ref={scrollRef} className="overflow-auto h-full">
      <table className={'w-full border-collapse font-mono text-xs text-fg ' + (wordWrap ? 'table-fixed' : '')}>
        <colgroup>
          <col className="w-12" />
          <col className="w-1/2" />
          <col className="w-12" />
          <col className="w-1/2" />
        </colgroup>
        <thead className="sticky top-0 z-10">
          <tr className="bg-toolbar">
            <th className={NUM_CELL}><span className="sr-only">Line</span></th>
            <th className={`${TH} font-sans`} data-tip={leftTitle}>{leftTitle}</th>
            <th className={NUM_CELL}><span className="sr-only">Line</span></th>
            <th className={`${TH} font-sans`} data-tip={rightTitle}>{rightTitle}</th>
          </tr>
          {/* The header's line edge, inside the sticky head so it stays. */}
          <tr aria-hidden><td colSpan={4} className="h-px p-0 bg-line" /></tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const hunkId = rowToHunkId.get(idx)
            const inline =
              row.type === 'change' && row.left !== null && row.right !== null
                ? inlineDiff(row.left, row.right)
                : null

            const isDelRow = row.type === 'delete' || row.type === 'change'
            const isInsRow = row.type === 'insert' || row.type === 'change'

            // A side with no line (the other side added one) sits on toolbar.
            const leftFill = isDelRow ? 'bg-diff-del text-diff-del-text' : row.left === null ? 'bg-toolbar' : ''
            const rightFill = isInsRow ? 'bg-diff-add text-diff-add-text' : row.right === null ? 'bg-toolbar' : ''

            return (
              <tr
                key={idx}
                ref={hunkId !== undefined ? (el) => { hunkRefs.current[hunkId] = el } : undefined}
                className="border-b border-line-subtle"
              >
                <td className={`${NUM_CELL} border-r border-line-subtle ${leftFill || 'text-fg-tertiary'}`}>
                  {row.leftNo}
                </td>
                <td className={`${codeCell(wordWrap)} ${leftFill}`}>
                  {isDelRow && row.left !== null ? (
                    <span>
                      <span className="select-none mr-1">-</span>
                      {inline ? <InlineSpans ops={inline.left} /> : row.left}
                    </span>
                  ) : row.left !== null ? (
                    <span>{row.left}</span>
                  ) : null}
                </td>
                <td className={`${NUM_CELL} border-x border-line-subtle ${rightFill || 'text-fg-tertiary'}`}>
                  {row.rightNo}
                </td>
                <td className={`${codeCell(wordWrap)} ${rightFill}`}>
                  {isInsRow && row.right !== null ? (
                    <span>
                      <span className="select-none mr-1">+</span>
                      {inline ? <InlineSpans ops={inline.right} /> : row.right}
                    </span>
                  ) : row.right !== null ? (
                    <span>{row.right}</span>
                  ) : null}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Unified view ───────────────────────────────────────────────────────────

const UnifiedView: React.FC<{
  rows: UnifiedDisplayRow[]
  activeHunk: number
  wordWrap: boolean
  onExpandHunk: (idx: number) => void
}> = ({ rows, activeHunk, wordWrap, onExpandHunk }) => {
  const scrollRef = useRef<HTMLDivElement>(null)
  const hunkRefs = useRef<(HTMLTableRowElement | null)[]>([])

  useEffect(() => {
    scrollToHunk(scrollRef.current, hunkRefs.current[activeHunk])
  }, [activeHunk])

  if (rows.length === 0) return NO_CHANGES

  let hunkCounter = -1
  return (
    <div ref={scrollRef} className="overflow-auto h-full">
      <table className={'w-full border-collapse font-mono text-xs text-fg ' + (wordWrap ? 'table-fixed' : '')}>
        <colgroup>
          <col className="w-8" />
          <col className="w-full" />
        </colgroup>
        <tbody>
          {rows.map((row, i) => {
            if (row.type === 'hunk') {
              hunkCounter++
              const currentHunk = hunkCounter
              return (
                <tr
                  key={i}
                  ref={(el) => { hunkRefs.current[currentHunk] = el }}
                  className="bg-toolbar border-b border-line"
                >
                  <td className={`${NUM_CELL} text-center text-fg-tertiary`}>…</td>
                  <td className="h-7 px-3 py-0.5 text-[11px] text-fg-tertiary">
                    <span className="mr-3">{row.hunkHeader}</span>
                    {row.canExpand && (
                      // A fold's Show more (Nova › Settings › Folds):
                      // Control rank, 14px chevron, gap-1.
                      <button
                        type="button"
                        onClick={() => onExpandHunk(row.hunkIndex!)}
                        className="inline-flex items-center gap-1 font-sans text-xs font-medium text-fg-secondary hover:text-fg"
                        aria-label="Show more context"
                      >
                        <Icon icon={ChevronsUpDown} size={14} /> Show more
                      </button>
                    )}
                  </td>
                </tr>
              )
            }

            if (row.type === 'context') {
              return (
                <tr key={i} className="border-b border-line-subtle">
                  <td className={`${NUM_CELL} border-r border-line-subtle`} />
                  <td className={codeCell(wordWrap)}>{row.text}</td>
                </tr>
              )
            }

            if (row.type === 'delete') {
              const ops = row.pairText !== undefined ? inlineDiff(row.text, row.pairText).left : null
              return (
                <tr key={i} className="bg-diff-del text-diff-del-text border-b border-line-subtle">
                  <td className={`${NUM_CELL} text-center border-r border-line-subtle`}>-</td>
                  <td className={codeCell(wordWrap)}>
                    {ops ? <InlineSpans ops={ops} /> : row.text}
                  </td>
                </tr>
              )
            }

            // insert
            const ops = row.pairText !== undefined ? inlineDiff(row.pairText, row.text).right : null
            return (
              <tr key={i} className="bg-diff-add text-diff-add-text border-b border-line-subtle">
                <td className={`${NUM_CELL} text-center border-r border-line-subtle`}>+</td>
                <td className={codeCell(wordWrap)}>
                  {ops ? <InlineSpans ops={ops} /> : row.text}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
