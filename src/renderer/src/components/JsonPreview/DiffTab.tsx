import React, { useMemo, useState } from 'react'
import { ArrowLeftRight, ChevronDown, ChevronRight, GitCompare } from 'lucide-react'
import { computeDiff, countDiffStats, type DiffEntry } from '../../utils/jsonTools'
import { useEditorStore } from '../../store/editorStore'
import { ErrorRow, TAB_BAR_STACK } from './shared'
import { Icon } from '../nova/Icon'
import { OnStrip } from '../nova/OnStrip'
import { Select } from '../nova/SettingsRows'
import { EmptyState, MessageBox } from '../nova/Feedback'
import { BUTTON, TEXT_AREA } from '../nova/button-classes'

export function DiffTab({ content }: { content: string }) {
  const [otherText, setOtherText] = useState('')
  const [otherSource, setOtherSource] = useState<'paste' | string>('paste')
  const [swap, setSwap] = useState(false)

  // Buffers that COULD be the "B" side: any open JSON file other than the
  // active one (which is what `content` already mirrors).
  const buffers = useEditorStore((s) => s.buffers)
  const activeId = useEditorStore((s) => s.activeId)
  const candidateBuffers = useMemo(
    () => buffers.filter((b) => b.kind === 'file' && b.id !== activeId && b.language === 'json'),
    [buffers, activeId]
  )

  const otherContent = useMemo(() => {
    if (otherSource === 'paste') return otherText
    const buf = buffers.find((b) => b.id === otherSource)
    return buf?.model?.getValue() ?? buf?.content ?? ''
  }, [otherSource, otherText, buffers])

  const { entries, error } = useMemo(() => {
    if (!content.trim() || !otherContent.trim()) {
      return { entries: null as DiffEntry[] | null, error: null as string | null }
    }
    try {
      const a = JSON.parse(swap ? otherContent : content)
      const b = JSON.parse(swap ? content : otherContent)
      return { entries: computeDiff(a, b), error: null }
    } catch (e) {
      return { entries: null, error: e instanceof Error ? e.message : 'Invalid JSON' }
    }
  }, [content, otherContent, swap])

  const stats = entries ? countDiffStats(entries) : null

  const total = stats ? stats.added + stats.removed + stats.changed : 0

  return (
    <div className="flex flex-col h-full">
      <div className={TAB_BAR_STACK}>
        <div className="flex items-center gap-3 flex-wrap">
          <Select<string>
            value={otherSource}
            onChange={setOtherSource}
            label="Compare with"
            className="min-w-0 max-w-full"
            options={[
              { value: 'paste', label: 'Pasted JSON' },
              ...candidateBuffers.map((b) => ({ value: b.id, label: `Compare with ${b.title}` })),
            ]}
          />
          <button
            type="button"
            onClick={() => setSwap((s) => !s)}
            aria-pressed={swap}
            aria-label="Swap A and B"
            className={`${BUTTON} relative group/on`}
          >
            <Icon icon={ArrowLeftRight} size={16} />
            Swap
            {swap && <OnStrip />}
          </button>
          {stats && (
            <span className="flex items-center gap-2 text-[10px] font-medium tabular-nums whitespace-nowrap">
              <span className="text-fg-secondary">{total === 1 ? '1 difference' : `${total} differences`}</span>
              <span className="text-diff-add-text">+{stats.added}</span>
              <span className="text-diff-del-text">-{stats.removed}</span>
              <span className="text-fg-secondary">~{stats.changed}</span>
            </span>
          )}
        </div>
        {otherSource === 'paste' && (
          <textarea
            value={otherText}
            onChange={(e) => setOtherText(e.target.value)}
            placeholder="Paste JSON to compare with this file"
            aria-label="JSON to compare"
            spellCheck={false}
            className={`${TEXT_AREA} w-full h-24 font-mono`}
          />
        )}
      </div>
      {error && <ErrorRow title="Invalid JSON" detail={error} />}
      <div className="flex-1 overflow-auto select-text">
        {entries === null ? (
          error ? null : (
            <EmptyState
              icon={GitCompare}
              label={otherSource === 'paste' ? 'Paste JSON to compare' : 'Pick a JSON tab to compare'}
              className="h-full"
            />
          )
        ) : entries.length === 0 ? (
          <MessageBox kind="success" title="No differences" className="m-2.5" />
        ) : (
          <div className="divide-y divide-line-subtle">
            {entries.map((entry, i) => (
              <DiffRow key={i} entry={entry} depth={0} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function DiffRow({ entry, depth }: { entry: DiffEntry; depth: number }) {
  // Collapse deep diffs by default: top two levels expanded so changes are
  // visible at a glance; nested children stay collapsed until clicked to keep
  // big diffs from rendering thousands of rows up front.
  const [expanded, setExpanded] = useState(depth < 2)
  const indent = depth * 16 + 10

  const formatVal = (v: unknown) => {
    if (typeof v === 'object' && v !== null) {
      const s = JSON.stringify(v)
      return s.length > 80 ? s.slice(0, 80) + '…' : s
    }
    return JSON.stringify(v)
  }

  if (entry.type === 'nested') {
    return (
      <div>
        <button
          type="button"
          aria-expanded={expanded}
          className="hover-overlay w-full min-h-7 flex items-center gap-1 py-1 pr-2.5 text-left text-[13px] font-mono"
          onClick={() => setExpanded(!expanded)}
          style={{ paddingLeft: indent }}
        >
          <Icon icon={expanded ? ChevronDown : ChevronRight} size={14} className="text-fg-tertiary" />
          <span className="text-syn-keyword">&quot;{entry.key}&quot;</span>
          <span className="ml-1 text-fg-tertiary">{`{ changes inside }`}</span>
        </button>
        {expanded && entry.children?.map((child, i) => <DiffRow key={i} entry={child} depth={depth + 1} />)}
      </div>
    )
  }

  // Diff roles (design/STYLEGUIDE.md › Extra colours): added on diff-add,
  // removed on diff-del; a changed value shows old (del) → new (add).
  const rowCls =
    entry.type === 'added'
      ? 'bg-diff-add text-diff-add-text'
      : entry.type === 'removed'
        ? 'bg-diff-del text-diff-del-text'
        : 'text-fg'

  return (
    <div className={`min-h-7 py-1 pr-2.5 text-[13px] font-mono ${rowCls}`} style={{ paddingLeft: indent }}>
      <span className="font-semibold">&quot;{entry.key}&quot;</span>
      {entry.type === 'changed' && (
        <span className="ml-2">
          <span className="line-through text-diff-del-text">{formatVal(entry.oldVal)}</span>
          <span className="mx-1.5 text-fg-tertiary">→</span>
          <span className="text-diff-add-text">{formatVal(entry.newVal)}</span>
        </span>
      )}
      {entry.type === 'added' && <span className="ml-2">{formatVal(entry.newVal)}</span>}
      {entry.type === 'removed' && <span className="ml-2 line-through">{formatVal(entry.oldVal)}</span>}
    </div>
  )
}

export default DiffTab
