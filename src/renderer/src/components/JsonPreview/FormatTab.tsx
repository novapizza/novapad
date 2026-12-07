import React, { useEffect, useMemo, useState } from 'react'
import { Braces, ChevronDown, ChevronUp, Search as SearchIcon, X } from 'lucide-react'
import {
  ACTIVE_MATCH_DOM_ID, CopyButton, ErrorRow, HighlightedJsonOutput, JsonTreeNode, collectMatches,
} from './shared'
import { Icon } from '../nova/Icon'
import { Segmented } from '../nova/Segmented'
import { EmptyState, Wait } from '../nova/Feedback'
import { ICON_BUTTON, TEXT_FIELD } from '../nova/button-classes'

type Indent = '2' | '4' | 'tab'

export function FormatTab({ content }: { content: string }) {
  const [indent, setIndent] = useState<Indent>('2')
  // Tree is the default: it's the only view that stays responsive on big
  // JSON (the spine-expansion + pagination renders ~100 rows regardless of
  // payload size). Text view is still available for raw inspection but the
  // pretty-printed string of a multi-megabyte payload stalls the renderer.
  const [view, setView] = useState<'text' | 'tree'>('tree')
  const [mode, setMode] = useState<'beautify' | 'minify'>('beautify')

  const [parsed, setParsed] = useState<unknown>(null)
  const [parseError, setParseError] = useState<string | null>(null)
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)
  // Search is committed on Enter rather than running on every keystroke.
  // `searchInput` is the live input value; `query` is the committed needle
  // that actually drives the walk + active-match navigation. Splitting them
  // keeps typing snappy on huge payloads (no walk per character) and lines
  // up with the Ctrl+F idiom users expect.
  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)

  const indentVal = (): string | number => (indent === 'tab' ? '\t' : Number(indent))

  // Defer parse + stringify off the render path. Without this, JSON.parse on
  // an 18 MB payload runs inside useMemo during commit and freezes the UI
  // for ~3 s before any feedback can paint. requestAnimationFrame lets the
  // "Parsing…" busy state render first; the synchronous parse then blocks
  // afterwards, but at least the user knows work is happening.
  //
  // Stringify is skipped when the user is in Tree view: for 18 MB JSON
  // that saves ~2 s of wasted work since JsonTreeNode reads `parsed`, not
  // the formatted string.
  useEffect(() => {
    if (!content.trim()) {
      setParsed(null)
      setParseError(null)
      setOutput('')
      setBusy(false)
      return
    }
    setBusy(true)
    const handle = requestAnimationFrame(() => {
      try {
        const p = JSON.parse(content)
        setParsed(p)
        setParseError(null)
        if (view === 'text') {
          setOutput(
            mode === 'minify'
              ? JSON.stringify(p)
              : JSON.stringify(p, null, indentVal())
          )
        } else {
          setOutput('')
        }
      } catch (e) {
        setParsed(null)
        setOutput('')
        setParseError(e instanceof Error ? e.message : 'Parse error')
      } finally {
        setBusy(false)
      }
    })
    return () => cancelAnimationFrame(handle)
  }, [content, view, mode, indent])

  const sizeMB = content.length / 1024 / 1024

  // Total count of object keys + array indices across the whole tree. Cheap
  // single-pass walk over the already-parsed value; for an 18 MB payload it
  // takes ~150 ms and runs once per parse. Iterative stack so deep JSON
  // can't blow the call stack.
  const itemCount = useMemo(() => {
    if (parsed === null || typeof parsed !== 'object') return 0
    let n = 0
    const stack: unknown[] = [parsed]
    while (stack.length > 0) {
      const v = stack.pop()
      if (v === null || typeof v !== 'object') continue
      if (Array.isArray(v)) {
        n += v.length
        for (let i = 0; i < v.length; i++) stack.push(v[i])
      } else {
        const entries = Object.values(v as Record<string, unknown>)
        n += entries.length
        for (let i = 0; i < entries.length; i++) stack.push(entries[i])
      }
    }
    return n
  }, [parsed])

  const topLevelLabel = useMemo(() => {
    if (parsed === null || typeof parsed !== 'object') return null
    if (Array.isArray(parsed)) return `${parsed.length.toLocaleString()} items`
    return `${Object.keys(parsed as Record<string, unknown>).length.toLocaleString()} keys`
  }, [parsed])

  // Ordered list of search hits. Recomputed only when the parse result or
  // committed query changes: typing into the input does not trigger this
  // walk. Skipped entirely in Text view since highlighting only flows
  // through JsonTreeNode.
  const needle = query.trim().toLowerCase()
  const matches = useMemo(() => {
    if (view !== 'tree' || !needle || parsed === null || typeof parsed !== 'object') {
      return []
    }
    return collectMatches(parsed, needle)
  }, [parsed, needle, view])
  const matchCount = matches.length
  // Clamp activeIdx if the match set shrank (e.g. the file changed under us
  // while a query was committed). If there are no matches at all, fall back
  // to 0 so the counter shows "0 / 0".
  const safeActiveIdx = matchCount === 0 ? 0 : Math.min(activeIdx, matchCount - 1)
  const activeMatch = matchCount > 0 ? matches[safeActiveIdx] : null
  // Force-expand only the active match's ancestor chain. Other matches stay
  // collapsed in the tree: the user reaches them by clicking next/prev.
  const forceExpandSet = useMemo(() => {
    return new Set<object>(activeMatch ? activeMatch.ancestors : [])
  }, [activeMatch])
  const activeKey = activeMatch
    ? { parent: activeMatch.parent, key: activeMatch.key, kind: activeMatch.kind }
    : null

  // Scroll the focused match into view after the tree commits the new
  // expand state. The element with ACTIVE_MATCH_DOM_ID is rendered by
  // whichever JsonTreeNode matches (parent + key); if its ancestors aren't
  // yet expanded the id won't be in the DOM, which is why this runs after
  // render rather than during.
  useEffect(() => {
    if (!activeMatch) return
    const el = document.getElementById(ACTIVE_MATCH_DOM_ID)
    if (el) el.scrollIntoView({ block: 'center' })
  }, [activeMatch])

  function commitSearch() {
    const trimmed = searchInput.trim()
    if (!trimmed) {
      setQuery('')
      setActiveIdx(0)
      return
    }
    if (trimmed.toLowerCase() === needle && matchCount > 0) {
      // Same query: step to next match (wrap at the end).
      setActiveIdx((i) => (i + 1) % matchCount)
    } else {
      // New query: commit it and reset to the first match.
      setQuery(trimmed)
      setActiveIdx(0)
    }
  }

  function stepPrev() {
    if (matchCount === 0) return
    setActiveIdx((i) => (i - 1 + matchCount) % matchCount)
  }

  function stepNext() {
    if (matchCount === 0) return
    setActiveIdx((i) => (i + 1) % matchCount)
  }

  function clearSearch() {
    setSearchInput('')
    setQuery('')
    setActiveIdx(0)
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-2.5 shrink-0 flex items-center gap-3 flex-wrap bg-toolbar edge-b">
        <Segmented<Indent>
          value={indent}
          onChange={setIndent}
          options={[
            { key: '2', label: '2 spaces' },
            { key: '4', label: '4 spaces' },
            { key: 'tab', label: 'Tabs' },
          ]}
        />
        <Segmented<'beautify' | 'minify'>
          value={mode}
          onChange={setMode}
          options={[
            { key: 'beautify', label: 'Beautify' },
            { key: 'minify', label: 'Minify' },
          ]}
        />
        <Segmented<'text' | 'tree'>
          value={view}
          onChange={setView}
          options={[
            { key: 'text', label: 'Text' },
            { key: 'tree', label: 'Tree' },
          ]}
        />
        {!busy && topLevelLabel && (
          <span className="text-[10px] font-medium text-fg-secondary tabular-nums whitespace-nowrap">
            {`${topLevelLabel}, ${itemCount.toLocaleString()} in all`}
          </span>
        )}
        {busy && (
          <span className="text-[10px] font-medium text-fg-secondary whitespace-nowrap">
            {`Parsing ${sizeMB.toFixed(1)} MB…`}
          </span>
        )}
        {view === 'tree' && (
          <div className="ml-auto flex items-center gap-3">
            <div className="relative w-[200px]">
              <Icon icon={SearchIcon} size={16} className="absolute left-[7px] top-1/2 -translate-y-1/2 text-fg-tertiary pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    if (e.shiftKey) stepPrev()
                    else commitSearch()
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    clearSearch()
                  }
                }}
                placeholder="Search keys and values"
                aria-label="Search nodes"
                className={`${TEXT_FIELD} w-full pl-[30px] pr-7`}
              />
              {(searchInput || query) && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  data-tip="Clear (Esc)"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 inline-flex items-center justify-center text-fg-tertiary hover:text-fg"
                >
                  <Icon icon={X} size={14} />
                </button>
              )}
            </div>
            {needle && (
              <span className="text-[10px] font-medium text-fg-secondary tabular-nums whitespace-nowrap">
                {matchCount === 0 ? 'No matches' : `${(safeActiveIdx + 1).toLocaleString()} of ${matchCount.toLocaleString()}`}
              </span>
            )}
            <button
              type="button"
              onClick={stepPrev}
              disabled={matchCount === 0}
              aria-label="Previous match"
              data-tip="Previous (⇧↩)"
              className={ICON_BUTTON}
            >
              <Icon icon={ChevronUp} size={16} />
            </button>
            <button
              type="button"
              onClick={stepNext}
              disabled={matchCount === 0}
              aria-label="Next match"
              data-tip="Next (↩)"
              className={ICON_BUTTON}
            >
              <Icon icon={ChevronDown} size={16} />
            </button>
          </div>
        )}
        <div className={view === 'tree' ? '' : 'ml-auto'}>
          <CopyButton text={output} />
        </div>
      </div>
      {parseError && <ErrorRow title="Invalid JSON" detail={parseError} />}
      <div className="flex-1 overflow-auto p-3 select-text">
        {busy && parsed === null ? (
          <Wait label={`Parsing ${sizeMB.toFixed(1)} MB…`} className="h-full" />
        ) : view === 'tree' ? (
          parsed === null ? (
            parseError ? null : <EmptyState icon={Braces} label="No JSON yet" className="h-full" />
          ) : (
            <JsonTreeNode
              value={parsed}
              depth={0}
              search={needle}
              forceExpandSet={forceExpandSet}
              activeKey={activeKey}
              parentRef={null}
            />
          )
        ) : (
          <HighlightedJsonOutput value={output} />
        )}
      </div>
    </div>
  )
}
