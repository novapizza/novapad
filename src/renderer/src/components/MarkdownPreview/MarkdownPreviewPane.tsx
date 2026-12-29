import React, { useCallback, useEffect, useRef, useState } from 'react'
import * as monaco from 'monaco-editor'
import ReactMarkdown, { type Options as MarkdownOptions } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { ChevronDown, ChevronUp, Search, X, FileCode, FileDown } from 'lucide-react'
import {
  DiagramRenderer,
  bootstrapDiagramRenderers,
  isDarkMode,
  parseToIR,
  watchDarkMode,
  type DiagramLook,
  type RendererHandle,
} from 'merslim'
import { editorRegistry } from '../../utils/editorRegistry'
import { useUIStore } from '../../store/uiStore'
import { useEditorStore } from '../../store/editorStore'
import { useConfigStore } from '../../store/configStore'
import { runCommand } from '../../commands/registry'
import { usePreviewFullscreen, PreviewHeader } from '../preview/previewFullscreen'
import { Icon } from '../nova/Icon'
import { OnStrip } from '../nova/OnStrip'
import { MessageBox } from '../nova/Feedback'
import { BARE_ICON_BUTTON, ICON_BUTTON, TEXT_FIELD } from '../nova/button-classes'
import { downloadText, buildStandaloneHtml } from '../../utils/exportDoc'
import { cn } from '../../lib/utils'
import { MarkdownBlockEditor } from './MarkdownBlockEditor'
import { DIAGRAM_LOOK_ATTR, DIAGRAM_SOURCE_ATTR, htmlWithLightDiagrams } from './lightDiagrams'
import { remarkMathPlugin, REHYPE_MATH_PLUGINS, MATH_HIDDEN_SELECTOR, MATH_BLOCK_CLASS } from '../../lib/markdown/math'
import {
  SOURCE_ATTR,
  findEditableBlock,
  parseSourceRange,
  rehypeSourceRange,
  stripSourceRanges,
} from './sourceRange'

// Code-block colours: the .hljs-* rules in styles/tailwind.css map
// highlight.js's classes to the syntax roles (syn-*), so both themes and
// Settings › Editor colours apply. No highlight.js stylesheet.

// ── Mermaid block: ported from exifmaster-pro's MarkdownPreview, trimmed to
//    the essentials (no zoom modal / export toolbar for v1). merslim's
//    <DiagramRenderer/> handles parsing + rendering, and redraws when the
//    look or dark mode changes. Exports redraw in light (lightDiagrams.ts).
const MermaidBlock = React.memo(function MermaidBlock({ code }: { code: string }) {
  const [error, setError] = useState('')
  const [dark, setDark] = useState(isDarkMode)
  const handleRef = useRef<RendererHandle | null>(null)
  const look = useConfigStore((s) => s.mdDiagramLook)
  // The `look` prop beats the source's own `config: look:`, so read that first.
  const [sourceLook, setSourceLook] = useState<DiagramLook | undefined>()
  useEffect(() => {
    let cancelled = false
    void parseToIR(code).then((r) => {
      if (!cancelled) setSourceLook(r.ok ? r.look : undefined)
    })
    return () => { cancelled = true }
  }, [code])
  useEffect(() => watchDarkMode(setDark), [])

  if (error) {
    return (
      <MessageBox kind="error" title="Couldn't draw diagram" detail={error} className="my-3" />
    )
  }
  const drawnLook = sourceLook ?? look
  return (
    <div
      className="my-3 flex justify-center overflow-x-auto p-2"
      {...{ [DIAGRAM_SOURCE_ATTR]: code, [DIAGRAM_LOOK_ATTR]: drawnLook }}
    >
      <DiagramRenderer source={code} dark={dark} look={drawnLook} handleRef={handleRef} onError={setError} />
    </div>
  )
})

// Stable components prop: referential equality matters here to avoid
// remounting every MermaidBlock on each keystroke.
const MARKDOWN_COMPONENTS = {
  code({ className, children }: { className?: string; children?: React.ReactNode }) {
    const lang = /language-(\w+)/.exec(className || '')?.[1]
    const code = String(children).replace(/\n$/, '')
    if (lang === 'mermaid') return <MermaidBlock code={code} />
    return <code className={className}>{children}</code>
  },
}
type RemarkPlugins = NonNullable<MarkdownOptions['remarkPlugins']>
// Two stable arrays (not built per render) so ReactMarkdown's props stay equal.
const REMARK_PLUGINS_MATH_1: RemarkPlugins = [remarkGfm, remarkMathPlugin(true)]
const REMARK_PLUGINS_MATH_2: RemarkPlugins = [remarkGfm, remarkMathPlugin(false)]

// ── In-preview search ────────────────────────────────────────────────────────
// Highlighting uses the CSS Custom Highlight API (Chromium 105+, so always
// present in our Electron): matches are painted from Range objects without
// touching the DOM ReactMarkdown owns, which would otherwise be clobbered on
// the next keystroke re-render.
const SEARCH_HL = 'md-preview-search'
const SEARCH_HL_ACTIVE = 'md-preview-search-active'

type HighlightRegistryLike = { set: (k: string, v: unknown) => void; delete: (k: string) => void }
const highlightRegistry = (): HighlightRegistryLike | null =>
  typeof CSS !== 'undefined' && 'highlights' in CSS
    ? ((CSS as unknown as { highlights: HighlightRegistryLike }).highlights)
    : null
const HighlightCtor = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight

/** Case-insensitive plain-text matches across the preview's text nodes. */
function collectMatchRanges(root: HTMLElement, needle: string): Range[] {
  const ranges: Range[] = []
  const lower = needle.toLowerCase()
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let node: Node | null
  while ((node = walker.nextNode())) {
    // KaTeX keeps a visually hidden MathML copy of each formula; skip it.
    if (node.parentElement?.closest(MATH_HIDDEN_SELECTOR)) continue
    const hay = (node.textContent ?? '').toLowerCase()
    let idx = hay.indexOf(lower)
    while (idx !== -1) {
      const r = new Range()
      r.setStart(node, idx)
      r.setEnd(node, idx + needle.length)
      ranges.push(r)
      idx = hay.indexOf(lower, idx + needle.length)
    }
  }
  return ranges
}
type RehypePlugins = NonNullable<MarkdownOptions['rehypePlugins']>
// Math first: it consumes ```math blocks before highlight sees them, and wraps
// display math so source-range stamping (last) can still find the block.
const REHYPE_PLUGINS: RehypePlugins = [...REHYPE_MATH_PLUGINS, [rehypeHighlight, { detect: true, ignoreMissing: true }]]
// Edit-in-preview adds source-range stamping; off = the plain pipeline above.
const REHYPE_PLUGINS_EDIT: RehypePlugins = [...REHYPE_PLUGINS, rehypeSourceRange as RehypePlugins[number]]

/** Wait for a pause in typing before re-rendering: every render re-parses and
 *  re-highlights the whole document (~600 ms at 5k lines). */
const RENDER_DEBOUNCE_MS = 150

/** Memoized so search typing and edit-box state don't re-render the document. */
const MarkdownBody = React.memo(function MarkdownBody({
  content,
  editable,
  singleDollarMath,
}: {
  content: string
  editable: boolean
  singleDollarMath: boolean
}) {
  return (
    <ReactMarkdown
      remarkPlugins={singleDollarMath ? REMARK_PLUGINS_MATH_1 : REMARK_PLUGINS_MATH_2}
      rehypePlugins={editable ? REHYPE_PLUGINS_EDIT : REHYPE_PLUGINS}
      components={MARKDOWN_COMPONENTS}
    >
      {content}
    </ReactMarkdown>
  )
})

interface BlockEdit {
  start: number
  end: number
  /** Source slice as rendered: re-checked against the model before applying. */
  original: string
  top: number
  height: number
  multiline: boolean
}

const toLf = (s: string): string => s.replace(/\r\n?/g, '\n')

/**
 * Live Markdown preview pane. Subscribes to Monaco's active model so the
 * preview tracks every keystroke; re-binds when the user switches tabs.
 */
export const MarkdownPreviewPane: React.FC = () => {
  const [content, setContent] = useState('')
  const { sectionClass } = usePreviewFullscreen()
  const bodyRef = useRef<HTMLDivElement>(null)
  // The rendered document only: search and export must not see the edit box.
  const mdRef = useRef<HTMLDivElement>(null)
  const title = useEditorStore((s) => {
    const buf = s.buffers.find((b) => b.id === s.activeId)
    return buf?.title ?? 'document.md'
  })
  const readOnly = useEditorStore((s) => s.buffers.find((b) => b.id === s.activeId)?.isReadOnly ?? false)
  const editEnabled = useConfigStore((s) => s.mdPreviewEdit)
  const singleDollarMath = useConfigStore((s) => s.mdMathSingleDollar)
  const [edit, setEdit] = useState<BlockEdit | null>(null)
  const modelRef = useRef<monaco.editor.ITextModel | null>(null)
  const renderTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Render the model's current text now, dropping any pending debounced render.
  const renderNow = useCallback(() => {
    if (renderTimer.current) clearTimeout(renderTimer.current)
    renderTimer.current = null
    const model = modelRef.current
    setContent(model && !model.isDisposed() ? model.getValue() : '')
  }, [])

  useEffect(() => {
    if (!editEnabled) setEdit(null)
  }, [editEnabled])

  useEffect(() => {
    bootstrapDiagramRenderers()
  }, [])

  // ── Search state ──
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [matchCount, setMatchCount] = useState(0)
  const [activeIdx, setActiveIdx] = useState(0)
  const rangesRef = useRef<Range[]>([])
  const searchInputRef = useRef<HTMLInputElement>(null)

  const openSearch = () => {
    setSearchOpen(true)
    // Already open → just refocus (Ctrl+F pressed again).
    setTimeout(() => searchInputRef.current?.select(), 0)
  }
  const closeSearch = () => {
    setSearchOpen(false)
    setQuery('')
  }

  // Ctrl+F is routed here by the `search.find` command when the preview owns
  // focus (or is fullscreen): see commands/definitions.ts.
  useEffect(() => {
    const onFind = (): void => openSearch()
    window.addEventListener('md-preview:find', onFind)
    return () => window.removeEventListener('md-preview:find', onFind)
  }, [])

  // Recompute matches whenever the query or the rendered document changes.
  // Runs post-commit, so bodyRef holds the DOM for the current `content`.
  useEffect(() => {
    const registry = highlightRegistry()
    const clear = (): void => {
      registry?.delete(SEARCH_HL)
      registry?.delete(SEARCH_HL_ACTIVE)
    }
    if (!searchOpen || !query || !mdRef.current) {
      rangesRef.current = []
      setMatchCount(0)
      clear()
      return
    }
    const ranges = collectMatchRanges(mdRef.current, query)
    rangesRef.current = ranges
    setMatchCount(ranges.length)
    setActiveIdx((i) => Math.min(i, Math.max(0, ranges.length - 1)))
    if (registry && HighlightCtor && ranges.length > 0) {
      registry.set(SEARCH_HL, new HighlightCtor(...ranges))
    } else {
      registry?.delete(SEARCH_HL)
    }
    return clear
  }, [searchOpen, query, content])

  // Paint + reveal the active match.
  useEffect(() => {
    const registry = highlightRegistry()
    const range = rangesRef.current[activeIdx]
    if (!range) {
      registry?.delete(SEARCH_HL_ACTIVE)
      return
    }
    if (registry && HighlightCtor) registry.set(SEARCH_HL_ACTIVE, new HighlightCtor(range))
    range.startContainer.parentElement?.scrollIntoView({ block: 'center' })
  }, [activeIdx, matchCount, query, searchOpen])

  const gotoMatch = (dir: 1 | -1): void => {
    const n = rangesRef.current.length
    if (n === 0) return
    setActiveIdx((i) => (i + dir + n) % n)
  }

  const searchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault()
      gotoMatch(e.shiftKey ? -1 : 1)
    } else if (e.key === 'Escape') {
      // Don't let Escape fall through to the fullscreen-exit listener.
      e.preventDefault()
      e.stopPropagation()
      closeSearch()
    }
  }

  // Export the rendered preview. innerHTML is markup produced by our own
  // ReactMarkdown render, wrapped in a self-contained, styled document.
  const baseName = title.replace(/\.[^.]+$/, '') || 'document'
  const renderedHtml = async () => {
    const body = mdRef.current ? await htmlWithLightDiagrams(mdRef.current, isDarkMode()) : ''
    return buildStandaloneHtml(title, stripSourceRanges(body))
  }
  const exportHtml = async () =>
    downloadText(`${baseName}.html`, await renderedHtml(), 'text/html;charset=utf-8')
  const exportPdf = async () => {
    const res = await window.api.print.toPdf(await renderedHtml(), `${baseName}.pdf`)
    if (res?.error) useUIStore.getState().addToast("Couldn't export PDF", 'error', { detail: res.error })
    else if (!res?.canceled) useUIStore.getState().addToast('Exported to PDF', 'success')
  }

  // Read the editor's current model + watch content changes. Re-runs when the
  // editor instance changes (rare) or when the active model changes (every
  // tab switch). monaco emits onDidChangeModelContent on the model, not the
  // editor, so we also have to re-subscribe whenever the model changes.
  useEffect(() => {
    const editor = editorRegistry.get()
    if (!editor) return

    let modelDisposer: monaco.IDisposable | null = null
    const attach = (model: monaco.editor.ITextModel | null) => {
      modelDisposer?.dispose()
      modelDisposer = null
      modelRef.current = model
      setEdit(null)
      renderNow()
      if (!model) return
      modelDisposer = model.onDidChangeContent(() => {
        if (renderTimer.current) clearTimeout(renderTimer.current)
        renderTimer.current = setTimeout(renderNow, RENDER_DEBOUNCE_MS)
      })
    }

    attach(editor.getModel())
    const modelChange = editor.onDidChangeModel(() => attach(editor.getModel()))

    return () => {
      modelChange.dispose()
      modelDisposer?.dispose()
      if (renderTimer.current) clearTimeout(renderTimer.current)
    }
  }, [renderNow])

  // ── Edit in preview ──
  // Double-click a block → edit its raw Markdown → write the slice back into
  // the Monaco model (one undo step; dirty/save/AutoSave follow the model).
  const onBodyMouseDown = (e: React.MouseEvent<HTMLDivElement>): void => {
    // Second click of a double-click: skip the word selection it would paint.
    if (e.detail > 1 && mdRef.current?.contains(e.target as Node)) e.preventDefault()
  }

  const onBodyDoubleClick = (e: React.MouseEvent<HTMLDivElement>): void => {
    const md = mdRef.current
    if (!md) return
    const block = findEditableBlock(e.target as Element, md)
    const range = parseSourceRange(block?.getAttribute(SOURCE_ATTR))
    if (!block || !range) return
    if (readOnly) {
      useUIStore.getState().addToast('File is read-only', 'warn')
      return
    }
    window.getSelection()?.removeAllRanges()
    setEdit({
      ...range,
      original: content.slice(range.start, range.end),
      top: block.getBoundingClientRect().top - md.getBoundingClientRect().top,
      height: block.offsetHeight,
      // Code and display-math blocks are multi-line source: Enter = newline.
      multiline: block.tagName === 'PRE' || block.classList.contains(MATH_BLOCK_CLASS),
    })
  }

  /** Apply the edit; false when the source moved underneath it. */
  const applyEdit = (text: string): boolean => {
    const cur = edit
    setEdit(null)
    const model = modelRef.current
    if (!cur || !model || model.isDisposed() || toLf(text) === toLf(cur.original)) return true
    const range = monaco.Range.fromPositions(model.getPositionAt(cur.start), model.getPositionAt(cur.end))
    if (model.getValueInRange(range) !== cur.original) {
      useUIStore.getState().addToast("Couldn't apply edit", 'error', { detail: 'The file changed while you edited the block' })
      return false
    }
    model.pushStackElement()
    model.pushEditOperations([], [{ range, text: toLf(text).replace(/\n/g, model.getEOL()) }], () => null)
    model.pushStackElement()
    renderNow()
    return true
  }

  const commitEdit = (text: string, fromKey: boolean): void => {
    applyEdit(text)
    if (fromKey) bodyRef.current?.focus()
  }
  const cancelEdit = (): void => {
    setEdit(null)
    bodyRef.current?.focus()
  }
  const saveEdit = (text: string, saveAs: boolean): void => {
    const ok = applyEdit(text)
    bodyRef.current?.focus()
    if (ok) runCommand(saveAs ? 'file.saveAs' : 'file.save')
  }

  return (
    <section className={sectionClass} data-md-preview>
      <PreviewHeader kind="Markdown">
        <button
          type="button"
          onClick={() => (searchOpen ? closeSearch() : openSearch())}
          aria-label="Search in preview"
          aria-pressed={searchOpen}
          data-tip="Search"
          className={`${ICON_BUTTON} relative group/on`}
        >
          <Icon icon={Search} size={16} />
          {searchOpen && <OnStrip />}
        </button>
        <button type="button" onClick={exportHtml} aria-label="Export as HTML" data-tip="Export HTML" className={ICON_BUTTON}>
          <Icon icon={FileCode} size={16} />
        </button>
        <button type="button" onClick={exportPdf} aria-label="Export as PDF" data-tip="Export PDF" className={ICON_BUTTON}>
          <Icon icon={FileDown} size={16} />
        </button>
      </PreviewHeader>
      {searchOpen && (
        <div className="h-[53px] pb-px px-2.5 shrink-0 flex items-center gap-3 bg-toolbar edge-b">
          <div className="relative flex-1 min-w-0">
            <Icon icon={Search} size={16} className="absolute left-[7px] top-1/2 -translate-y-1/2 text-fg-tertiary pointer-events-none" />
            <input
              ref={searchInputRef}
              className={`${TEXT_FIELD} w-full pl-[30px]`}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActiveIdx(0)
              }}
              onKeyDown={searchKeyDown}
              placeholder="Search in preview"
              autoFocus
              spellCheck={false}
              data-testid="md-preview-search-input"
            />
          </div>
          <span className="shrink-0 text-[10px] font-medium text-fg-secondary tabular-nums" data-testid="md-preview-search-count">
            {matchCount > 0 ? `${activeIdx + 1} of ${matchCount}` : query ? 'No matches' : ''}
          </span>
          <button
            type="button"
            onClick={() => gotoMatch(-1)}
            disabled={matchCount === 0}
            aria-label="Previous match"
            data-tip="Previous (⇧↩)"
            className={ICON_BUTTON}
          >
            <Icon icon={ChevronUp} size={16} />
          </button>
          <button
            type="button"
            onClick={() => gotoMatch(1)}
            disabled={matchCount === 0}
            aria-label="Next match"
            data-tip="Next (↩)"
            className={ICON_BUTTON}
          >
            <Icon icon={ChevronDown} size={16} />
          </button>
          <button type="button" onClick={closeSearch} aria-label="Close search" data-tip="Close (Esc)" className={BARE_ICON_BUTTON}>
            <Icon icon={X} size={16} />
          </button>
        </div>
      )}
      {/* tabIndex: clicking the body must focus it so Ctrl+F routes here. */}
      <div
        ref={bodyRef}
        tabIndex={-1}
        className={cn('flex-1 overflow-auto p-4 markdown-body select-text outline-none', editEnabled && 'md-editable')}
        onMouseDown={editEnabled ? onBodyMouseDown : undefined}
        onDoubleClick={editEnabled ? onBodyDoubleClick : undefined}
      >
        {/* relative: the edit box is positioned over its block and scrolls with it. */}
        <div className="relative">
          <div ref={mdRef}>
            <MarkdownBody content={content} editable={editEnabled} singleDollarMath={singleDollarMath} />
          </div>
          {edit && (
            <MarkdownBlockEditor
              key={`${edit.start}-${edit.end}`}
              initial={toLf(edit.original)}
              top={edit.top}
              minHeight={edit.height}
              multiline={edit.multiline}
              onCommit={commitEdit}
              onCancel={cancelEdit}
              onSave={saveEdit}
            />
          )}
        </div>
      </div>
    </section>
  )
}
