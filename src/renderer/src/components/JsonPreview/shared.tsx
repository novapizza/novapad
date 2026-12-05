import React, { useMemo, useState } from 'react'
import { Braces, Check, ChevronDown, ChevronRight, Copy } from 'lucide-react'
import { highlightJson } from '../../utils/jsonTools'
import { Icon } from '../nova/Icon'
import { BUTTON } from '../nova/button-classes'
import { EmptyState, MessageBox } from '../nova/Feedback'

/** A tab's controls row: a bar under the tools, p-2.5, controls gap-3. */
export const TAB_BAR = 'p-2.5 shrink-0 flex items-center gap-3 flex-wrap bg-toolbar edge-b'
/** TAB_BAR with its rows stacked (a field over a row of controls). */
export const TAB_BAR_STACK = 'p-2.5 shrink-0 flex flex-col gap-3 bg-toolbar edge-b'

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      onClick={() => {
        if (!text) return
        navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
      disabled={!text}
      className={BUTTON}
    >
      {copied ? <Icon icon={Check} size={16} className="text-success-text" /> : <Icon icon={Copy} size={16} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

/** An error under a tab's controls: Nova's message box, the raw reason on
 *  its second line. */
export function ErrorRow({ title, detail }: { title: string; detail?: string }) {
  return <MessageBox kind="error" title={title} detail={detail} className="mx-2.5 mt-2.5 shrink-0" />
}

// Skip syntax highlighting beyond this size: the tokenizer produces ~3× the
// input as HTML, then dangerouslySetInnerHTML has to parse it. For an 18 MB
// pretty-printed payload that's 50+ MB of HTML, which freezes the renderer.
// Plain <pre> handles multi-MB text fine, so we fall back to that.
export const HIGHLIGHT_MAX_BYTES = 500_000

export function HighlightedJsonOutput({ value }: { value: string }) {
  const html = useMemo(() => {
    if (!value || value.length > HIGHLIGHT_MAX_BYTES) return null
    return highlightJson(value)
  }, [value])
  if (!value) {
    return <EmptyState icon={Braces} label="No output yet" className="h-full" />
  }
  if (html === null) {
    return (
      <>
        <p className="mb-2 text-[10px] font-medium text-fg-secondary">
          {`Shown without colours (${(value.length / 1024 / 1024).toFixed(1)} MB)`}
        </p>
        <pre className="font-mono text-[13px] whitespace-pre-wrap leading-relaxed text-fg select-text">
          {value}
        </pre>
      </>
    )
  }
  return (
    <pre
      className="font-mono text-[13px] whitespace-pre-wrap leading-relaxed text-fg select-text"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

// Lazy/collapsing tree renderer for the Format tab. Nodes beyond depth 2 start
// collapsed so a 10k-key payload doesn't try to render 10k DOM rows up front.
// Ported from exifmaster-pro/components/JsonTools.tsx (TreeNode).
function primitiveColorClass(value: unknown): string {
  if (value === null) return 'text-syn-literal'
  if (typeof value === 'string') return 'text-syn-string'
  if (typeof value === 'number') return 'text-syn-number'
  if (typeof value === 'boolean') return 'text-syn-literal'
  return 'text-fg-secondary'
}

// A single navigable search hit. Each match is identified by the entry it
// lives in (`parent` + `key`) and whether the matching characters are on the
// key side or the value side (`kind`). The ancestor chain is captured at
// collection time so callers can force-expand exactly the path needed to
// reveal this match without expanding unrelated siblings.
export type JsonMatch = {
  ancestors: object[]
  parent: object
  key: string | number
  kind: 'key' | 'value'
}

// Depth-first, pre-order walk that returns an ordered list of search hits.
// Document order is what users expect when stepping through matches with the
// next/prev buttons. Key matches are emitted before the value-side check on
// the same entry so an entry whose key AND value both match yields two hits
// adjacent in the list. `needle` must already be lower-cased by the caller.
export function collectMatches(root: unknown, needle: string): JsonMatch[] {
  const matches: JsonMatch[] = []
  if (!needle || root === null || typeof root !== 'object') return matches
  function walk(v: unknown, chain: object[], parent: object | null, key: string | number | null) {
    if (parent !== null && key !== null && typeof key === 'string' && key.toLowerCase().includes(needle)) {
      matches.push({ ancestors: chain.slice(), parent, key, kind: 'key' })
    }
    if (v === null || typeof v !== 'object') {
      if (parent !== null && key !== null) {
        const s = v === null ? 'null' : typeof v === 'string' ? v : String(v)
        if (s.toLowerCase().includes(needle)) {
          matches.push({ ancestors: chain.slice(), parent, key, kind: 'value' })
        }
      }
      return
    }
    const container = v as object
    const nextChain = chain
    nextChain.push(container)
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) walk(v[i], nextChain, container, i)
    } else {
      for (const [k, vv] of Object.entries(v as Record<string, unknown>)) walk(vv, nextChain, container, k)
    }
    nextChain.pop()
  }
  walk(root, [], null, null)
  return matches
}

// Wraps every case-insensitive occurrence of `needle` inside `text` with a
// <mark> span. Returns the plain string when there's no needle so the common
// non-search render path stays allocation-free.
export function highlightText(text: string, needle: string): React.ReactNode {
  if (!needle) return text
  const lower = text.toLowerCase()
  const parts: React.ReactNode[] = []
  let i = 0
  let key = 0
  while (i <= text.length) {
    const idx = lower.indexOf(needle, i)
    if (idx === -1) {
      if (i < text.length) parts.push(text.slice(i))
      break
    }
    if (idx > i) parts.push(text.slice(i, idx))
    parts.push(
      <mark
        key={key++}
        className="bg-find-match text-fg rounded-sm"
      >
        {text.slice(idx, idx + needle.length)}
      </mark>
    )
    i = idx + needle.length
  }
  return <>{parts}</>
}

// Cap the number of child rows mounted at once. A 50k-item array would
// otherwise create 50k <div>s on first expand: even as collapsed
// placeholders that locks up the renderer. Users page through with the
// "Show N more" button below.
const TREE_PAGE_SIZE = 100

// Auto-expansion follows a "single-child spine": a node opens by default only
// when its parent is open AND has exactly one container child (i.e. there are
// no siblings competing for attention). The root always opens. Once we hit a
// container with multiple children (e.g. an array of records), every child
// stays collapsed so we don't render thousands of placeholder rows on first
// paint: clicking a chevron is required to drill further.
// DOM id for the currently focused search hit. FormatTab uses this id to
// scrollIntoView after the tree re-renders following a next/prev step. The
// id is global because at most one match is "active" at a time.
export const ACTIVE_MATCH_DOM_ID = 'json-active-match'

export type ActiveMatchKey = {
  parent: object | null
  key: string | number
  kind: 'key' | 'value'
}

export function JsonTreeNode({
  keyName,
  value,
  depth,
  autoExpand = true,
  search = '',
  forceExpandSet,
  activeKey,
  parentRef = null,
}: {
  keyName?: string | number
  value: unknown
  depth: number
  autoExpand?: boolean
  // Lower-cased search needle. Used purely for highlighting every needle
  // occurrence inside the displayed key/value strings: does not affect
  // expand/collapse on its own (force-expand is driven by forceExpandSet,
  // which holds the ancestors of the currently active match).
  search?: string
  // Containers (object/array refs) that should force-expand because they
  // lie on the path to the active match. Empty/undefined when no match is
  // active.
  forceExpandSet?: Set<object>
  // The currently focused match: used to tag a single row with the active
  // DOM id and a focus ring so FormatTab can scrollIntoView.
  activeKey?: ActiveMatchKey | null
  // Immediate parent container ref, forwarded by the parent recursion. Used
  // to identify whether this entry is the active match (parent + key must
  // both match).
  parentRef?: object | null
}) {
  const [expanded, setExpanded] = useState(autoExpand)
  const [visibleCount, setVisibleCount] = useState(TREE_PAGE_SIZE)
  const isObj = typeof value === 'object' && value !== null
  const isArr = Array.isArray(value)

  const searchActive = search.length > 0
  const inMatchPath = isObj && !!forceExpandSet?.has(value as object)
  // Force-expand wins over the local toggle while a path-to-active-match
  // node is reached so the active hit is always visible. Clear the search
  // (or step away) to collapse again.
  const effectiveExpanded = inMatchPath || expanded
  // This row is the active match when its parent + entry key both match the
  // navigated location. Both key-side and value-side matches at the same
  // entry land on the same DOM row, which is what we want for scroll-to.
  const isActive = !!activeKey
    && activeKey.parent === parentRef
    && activeKey.key === keyName

  const keyText = keyName === undefined ? null : (typeof keyName === 'number' ? String(keyName) : `"${keyName}"`)
  const keyLabel = keyText !== null ? (
    <span className="text-syn-keyword text-[13px] font-mono mr-1">
      {searchActive && typeof keyName === 'string' ? highlightText(keyText, search) : keyText}:
    </span>
  ) : null

  if (!isObj) {
    const rendered = JSON.stringify(value)
    return (
      <div
        id={isActive ? ACTIVE_MATCH_DOM_ID : undefined}
        className={
          'flex items-baseline gap-1 py-0.5 pl-1 rounded-md ' +
          (isActive ? 'selection-ring' : '')
        }
      >
        {keyLabel}
        <span className={`text-[13px] font-mono ${primitiveColorClass(value)}`}>
          {searchActive ? highlightText(rendered, search) : rendered}
        </span>
      </div>
    )
  }

  const entries = Object.entries(value as Record<string, unknown>)
  const openBrace = isArr ? '[' : '{'
  const closeBrace = isArr ? ']' : '}'
  const preview = isArr ? `${entries.length} items` : `${entries.length} keys`
  // Pass autoExpand=true to children only when there's exactly one: that's
  // the spine rule. Branches (multi-key objects, arrays of records) stop.
  const childAutoExpand = entries.length === 1
  // When this container sits on the path to the active match, find which
  // child index needs to be visible and bump pagination past it. Cheap O(N)
  // scan only walks while inMatchPath is true and the active match's next
  // step lies inside this container; untouched subtrees take the short path.
  let lastMatchIdx = -1
  if (inMatchPath && activeKey) {
    // The next ancestor on the path is the child whose value is in
    // forceExpandSet (interior container on the path) or the leaf whose
    // (parent, key) matches activeKey (the active match itself).
    for (let i = 0; i < entries.length; i++) {
      const [k, v] = entries[i]
      const entryKey: string | number = isArr ? Number(k) : k
      if (activeKey.parent === value && activeKey.key === entryKey) {
        lastMatchIdx = i
        break
      }
      if (v !== null && typeof v === 'object' && forceExpandSet?.has(v as object)) {
        lastMatchIdx = i
        break
      }
    }
  }
  const effectiveVisibleCount = Math.max(visibleCount, lastMatchIdx + 1)
  const visibleEntries = entries.slice(0, effectiveVisibleCount)
  const remaining = entries.length - visibleEntries.length

  return (
    <div>
      <button
        type="button"
        aria-expanded={effectiveExpanded}
        aria-label={effectiveExpanded ? 'Collapse' : 'Expand'}
        id={isActive ? ACTIVE_MATCH_DOM_ID : undefined}
        className={
          'hover-overlay flex items-center gap-1 py-0.5 px-1 rounded-md group w-full text-left ' +
          (isActive ? 'selection-ring' : '')
        }
        onClick={() => setExpanded(!effectiveExpanded)}
      >
        <span className="text-fg-tertiary group-hover:text-fg shrink-0">
          <Icon icon={effectiveExpanded ? ChevronDown : ChevronRight} size={14} />
        </span>
        {keyLabel}
        <span className="text-syn-punctuation text-[13px] font-mono">{openBrace}</span>
        {!effectiveExpanded && <span className="text-fg-tertiary text-[11px] font-medium mx-1">{preview}</span>}
        {!effectiveExpanded && <span className="text-syn-punctuation text-[13px] font-mono">{closeBrace}</span>}
      </button>
      {effectiveExpanded && (
        <div className="ml-3 border-l border-line-subtle pl-2">
          {visibleEntries.map(([k, v]) => (
            <JsonTreeNode
              key={k}
              keyName={isArr ? Number(k) : k}
              value={v}
              depth={depth + 1}
              autoExpand={childAutoExpand}
              search={search}
              forceExpandSet={forceExpandSet}
              activeKey={activeKey}
              parentRef={value as object}
            />
          ))}
          {remaining > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setVisibleCount((c) => c + TREE_PAGE_SIZE)
              }}
              className="h-7 px-1 text-xs font-medium text-fg-secondary hover:text-fg"
            >
              {`Show ${Math.min(remaining, TREE_PAGE_SIZE)} more (${remaining.toLocaleString()} hidden)`}
            </button>
          )}
          <div className="text-syn-punctuation text-[13px] font-mono py-0.5 pl-1">{closeBrace}</div>
        </div>
      )}
    </div>
  )
}
