import React, { useEffect, useRef, useState } from 'react'
import { CaseSensitive, ChevronDown, FolderTree, LoaderCircle, Pilcrow, TextSelect, WholeWord, WrapText, X } from 'lucide-react'
import { useUIStore } from '../../../store/uiStore'
import { useSearchStore, SearchMode } from '../../../store/searchStore'
import { useSearchEngine } from '../../../hooks/useSearchEngine'
import { useAltHeld } from '../../../hooks/useAltHeld'
import { useAltMnemonics, MnemonicHandlers } from '../../../hooks/useAltMnemonics'
import { MnemonicLabel } from '../../../utils/mnemonic'
import { usesAltMnemonics } from '../../../utils/platform'
import { editorRegistry } from '../../../utils/editorRegistry'
import { Icon, type IconComponent } from '../../nova/Icon'
import { OnStrip } from '../../nova/OnStrip'
import { Segmented } from '../../nova/Segmented'
import { ACCENT_BUTTON, BARE_ICON_BUTTON, BUTTON, ICON_BUTTON, TEXT_FIELD } from '../../nova/button-classes'
import { swatchClass, swatchFill, SWATCH_ROW } from '../../../lib/swatch'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu'

/*
 * The Find panel (design/STYLEGUIDE.md › Find panel): floats over the editor
 * without a scrim and stays open while you type in the editor, like
 * Notepad++. Nova's callout panel without a triangle: elevated, inset line
 * ring, rounded-lg, p-2.5, no shadow. Draggable by its header, first placed
 * 10px under the tab bar at the right. Esc closes it.
 */

type DialogTab = 'find' | 'replace' | 'findInFiles' | 'mark'

/** The five mark styles' colours, as the editor paints them
 *  (hooks/useSearchEngine.ts MARK_COLORS): content colours, the marks on the
 *  user's text, like Notepad++'s mark styles. */
const MARK_COLORS_CSS = ['#FF8000', '#00C864', '#0080FF', '#DC00DC', '#FFDC00']

/** How far the panel sits from the tab bar and the window's right edge. */
const PANEL_INSET = 10

type Status = { msg: string; type: 'found' | 'none-found' | 'info' | 'none' }

/** A result line takes its kind's text colour: found green, nothing found
 *  orange (not as asked, nothing broke), a note grey. */
const STATUS_COLOR: Record<Status['type'], string> = {
  found: 'text-success-text',
  'none-found': 'text-warning-text',
  info: 'text-fg-secondary',
  none: ''
}

const matches = (n: number): string => (n === 0 ? 'No matches' : `${n} ${n === 1 ? 'match' : 'matches'}`)

// ─── Search field with history ───────────────────────────────────────────────
interface SearchInputProps {
  value: string
  onChange: (v: string) => void
  placeholder: string
  history: string[]
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void
  autoFocus?: boolean
  inputRef?: React.RefObject<HTMLInputElement>
}

/** Nova's text field in the editor font (the user's text; app guide ›
 *  Differs). Recent entries open as a menu callout under the field. */
function SearchInput({ value, onChange, placeholder, history, onKeyDown, autoFocus, inputRef }: SearchInputProps) {
  const ownRef = useRef<HTMLInputElement>(null)
  const ref = inputRef ?? ownRef
  return (
    <div className="relative flex-1 min-w-0">
      <input
        ref={ref}
        className={`${TEXT_FIELD} w-full font-mono ${history.length > 0 ? 'pr-8' : ''}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        onKeyDown={onKeyDown}
        autoFocus={autoFocus}
        spellCheck={false}
        autoComplete="off"
      />
      {history.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              tabIndex={-1}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 inline-flex items-center justify-center rounded-md text-fg-tertiary hover:text-fg data-[state=open]:text-fg"
              data-tip="Recent"
              aria-label="Recent searches"
            >
              <Icon icon={ChevronDown} size={16} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="bottom"
            className="max-w-[360px]"
            // Back to the field, not the chevron, so typing goes on.
            onCloseAutoFocus={(e) => { e.preventDefault(); ref.current?.focus() }}
          >
            {history.map((item, i) => (
              <DropdownMenuItem key={i} onSelect={() => onChange(item)} className="font-mono">
                <span className="truncate">{item}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}

// ─── Option buttons ──────────────────────────────────────────────────────────
/** An option as an icon button with the on strip (space is short in a
 *  floating panel; app guide › Find panel). */
function OptionButton({ on, onChange, icon, tip, label }: {
  on: boolean
  onChange: (next: boolean) => void
  icon: IconComponent
  tip: string
  label: string
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      className={`${ICON_BUTTON} relative group/on`}
      aria-pressed={on}
      aria-label={label}
      data-tip={tip}
    >
      <Icon icon={icon} size={16} />
      {on && <OnStrip />}
    </button>
  )
}

const MODE_OPTIONS: { key: SearchMode; label: string }[] = [
  { key: 'normal', label: 'Normal' },
  { key: 'extended', label: 'Extended (\\n, \\t)' },
  { key: 'regex', label: 'Regex' }
]

/** Search mode as a segmented control, then the options as icon buttons. */
function SearchOptionsPanel({ showInSelection, showWrap = true, extra }: {
  showInSelection?: boolean
  showWrap?: boolean
  extra?: React.ReactNode
}) {
  const { options, setOptions } = useSearchStore()
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <Segmented<SearchMode>
        value={options.searchMode}
        onChange={(m) => setOptions({ searchMode: m })}
        options={MODE_OPTIONS}
      />
      <div className="flex items-center gap-3">
        <OptionButton on={options.isCaseSensitive} onChange={(v) => setOptions({ isCaseSensitive: v })} icon={CaseSensitive} tip="Match case" label="Match case" />
        <OptionButton on={options.isWholeWord} onChange={(v) => setOptions({ isWholeWord: v })} icon={WholeWord} tip="Whole word" label="Whole word" />
        {showWrap && (
          <OptionButton on={options.isWrapAround} onChange={(v) => setOptions({ isWrapAround: v })} icon={WrapText} tip="Wrap around" label="Wrap around" />
        )}
        {showWrap && options.searchMode === 'regex' && (
          <OptionButton on={options.dotMatchesNewline} onChange={(v) => setOptions({ dotMatchesNewline: v })} icon={Pilcrow} tip="Dot-all" label=". matches newline" />
        )}
        {showInSelection && (
          <OptionButton on={options.inSelection} onChange={(v) => setOptions({ inSelection: v })} icon={TextSelect} tip="In selection" label="In selection" />
        )}
        {extra}
      </div>
    </div>
  )
}

// ─── Main panel ──────────────────────────────────────────────────────────────
export function FindReplaceDialog() {
  const { showFindReplace, findReplaceMode, closeFind, findInitialTerm, findOpenNonce } = useUIStore()
  const { options, setOptions, patternHistory, replaceHistory, markStyleIndex, setMarkStyleIndex, isSearching, searchProgress, currentSearchId } =
    useSearchStore()
  const engine = useSearchEngine()

  const [activeTab, setActiveTab] = useState<DialogTab>('find')
  // findOpenNonce bumps on every openFind() call, so a shortcut re-asserts its
  // tab even when the user manually switched tabs since the last open.
  useEffect(() => {
    if (showFindReplace) setActiveTab(findReplaceMode as DialogTab)
  }, [showFindReplace, findReplaceMode, findOpenNonce])

  useEffect(() => {
    if (!showFindReplace) return
    // An Esc that a menu callout (the history list) already took only closes
    // that menu: Radix marks it handled.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) closeFind() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showFindReplace, closeFind])

  const [status, setStatus] = useState<Status>({ msg: '', type: 'none' })
  const [fifDir, setFifDir] = useState('')
  // Several workspace roots: search them all unless the user turns it off.
  // Unset, it follows the Folder field (on while that is empty).
  const workspaceFolders = useUIStore((s) => s.workspaceFolders)
  const multiRoot = workspaceFolders.length > 1
  const [fifAllRootsChoice, setFifAllRootsChoice] = useState<boolean | null>(null)
  const fifAllRoots = multiRoot && (fifAllRootsChoice ?? !fifDir)
  // A result line belongs to the mode that made it: clear it on a switch.
  useEffect(() => { setStatus({ msg: '', type: 'none' }) }, [activeTab])
  const [fifFilter, setFifFilter] = useState('*.*')
  const [fifRecursive, setFifRecursive] = useState(true)
  const findInputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null)
  /** Where it first sits: 10px under the lowest tab bar (split view has two). */
  const [anchorTop, setAnchorTop] = useState(0)
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; dialogX: number; dialogY: number } | null>(null)

  // Back to its first place each time the panel opens.
  useEffect(() => {
    if (!showFindReplace) return
    setPosition(null)
    const bars = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="tabbar"]'))
    const bottom = bars.reduce((b, el) => Math.max(b, el.getBoundingClientRect().bottom), 0)
    setAnchorTop((bottom || 106) + PANEL_INSET)
  }, [showFindReplace])

  const handleTitleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    // Controls in the header (modes, close) keep working.
    if ((e.target as HTMLElement).closest('button')) return
    if (e.button !== 0) return
    const rect = dialogRef.current?.getBoundingClientRect()
    if (!rect) return
    e.preventDefault()
    dragStartRef.current = { mouseX: e.clientX, mouseY: e.clientY, dialogX: rect.left, dialogY: rect.top }
    // The closed hand while it moves (Nova › Tooltips and cursors).
    document.body.style.cursor = 'grabbing'
    const onMove = (ev: MouseEvent) => {
      const s = dragStartRef.current
      if (!s) return
      const w = dialogRef.current?.offsetWidth ?? 0
      const h = dialogRef.current?.offsetHeight ?? 0
      const x = Math.max(0, Math.min(s.dialogX + (ev.clientX - s.mouseX), window.innerWidth - w))
      const y = Math.max(0, Math.min(s.dialogY + (ev.clientY - s.mouseY), window.innerHeight - h))
      setPosition({ x, y })
    }
    const onUp = () => {
      dragStartRef.current = null
      document.body.style.cursor = ''
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  // Prefill from the editor selection and focus the find input on every
  // openFind() call, including shortcuts pressed while the panel is already
  // open (mode switch with a new selection), hence the findOpenNonce dep.
  useEffect(() => {
    if (!showFindReplace) return
    if (findInitialTerm) setOptions({ pattern: findInitialTerm })
    setTimeout(() => { findInputRef.current?.focus(); findInputRef.current?.select() }, 50)
  }, [showFindReplace, findOpenNonce]) // eslint-disable-line react-hooks/exhaustive-deps

  // Clear the vivid current-match decoration when the panel closes so
  // the editor returns to its normal appearance, and return keyboard focus
  // to the editor. This panel is hand-rolled (not a Radix dialog), so
  // nothing restores focus automatically: on close the focused control (the
  // close button or an input) unmounts and the browser drops focus to
  // <body>, leaving the editor unable to receive typing or shortcuts until
  // the user clicks it. Refocus in the cleanup: it runs after the panel's
  // DOM is removed, so the editor keeps focus rather than being overwritten.
  useEffect(() => {
    if (showFindReplace) {
      return () => {
        engine.clearCurrentMatchHighlight()
        editorRegistry.get()?.focus()
      }
    }
  }, [showFindReplace]) // eslint-disable-line react-hooks/exhaustive-deps

  // When the user starts a new search or clears the keyword, the previous
  // "Match X of Y" count is stale: clear it. If the keyword becomes empty,
  // also clear the in-editor highlight so the document looks pristine.
  useEffect(() => {
    setStatus({ msg: '', type: 'none' })
    if (!options.pattern) engine.clearCurrentMatchHighlight()
  }, [options.pattern]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Handlers ──
  const handleFindNext = () => {
    const { match, current, total } = engine.findNext()
    setStatus(match ? { msg: `Match ${current} of ${total}`, type: 'found' } : { msg: 'No matches', type: 'none-found' })
  }
  const handleFindPrev = () => {
    const { match, current, total } = engine.findPrev()
    setStatus(match ? { msg: `Match ${current} of ${total}`, type: 'found' } : { msg: 'No matches', type: 'none-found' })
  }
  const handleCount = () => { const n = engine.countAll(); setStatus({ msg: matches(n), type: n > 0 ? 'found' : 'none-found' }) }
  const handleFindAll = () => { engine.findAll(); setStatus({ msg: 'Shown in Find results', type: 'info' }) }
  const handleFindAllOpenDocs = () => { engine.findAllInOpenDocs(); setStatus({ msg: 'Shown in Find results', type: 'info' }) }
  const handleReplaceOne = () => { engine.replaceOne() }
  const handleReplaceAll = () => {
    const n = engine.replaceAll()
    setStatus(n > 0 ? { msg: `Replaced ${matches(n)}`, type: 'found' } : { msg: 'No matches', type: 'none-found' })
  }
  const handleMarkAll = () => { engine.markAll(markStyleIndex) }
  const handleClearMarks = () => { engine.clearMarks(markStyleIndex); setStatus({ msg: `Style ${markStyleIndex + 1} cleared`, type: 'info' }) }
  const handleClearAllMarks = () => { engine.clearMarks(); setStatus({ msg: 'Marks cleared', type: 'info' }) }
  const handleBookmark = () => { engine.bookmarkLines() }
  const handleFindInFiles = () => {
    if (!fifAllRoots && !fifDir) { setStatus({ msg: 'Choose a folder first', type: 'none-found' }); return }
    engine.findInFilesStreaming(fifAllRoots ? workspaceFolders : fifDir, fifFilter, fifRecursive)
    setStatus({ msg: 'Results appear in Find results', type: 'info' })
  }
  const handleCancelSearch = () => { engine.cancelFindInFiles(); setStatus({ msg: '', type: 'none' }) }
  const handleBrowseDir = async () => { const result = await (window.api as any).file.openDirDialog?.(); if (result) setFifDir(result) }

  // preventDefault is essential: handleFindNext/handleReplaceOne may move
  // focus to Monaco via editor.focus(). Without preventing the default
  // action, Chromium dispatches the Enter keydown's default ("insert
  // newline") against whatever element holds focus when the action fires,
  // which is now Monaco's textarea, and the document gets a stray newline.
  const findInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); e.shiftKey ? handleFindPrev() : handleFindNext() }
  }
  const replaceInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); handleReplaceOne() }
  }

  const altHeld = useAltHeld()

  const tabNames: { key: DialogTab; label: string }[] = [
    { key: 'find', label: 'Find' }, { key: 'replace', label: 'Replace' },
    { key: 'findInFiles', label: 'Find in files' }, { key: 'mark', label: 'Mark' },
  ]

  const mnemonicHandlers: MnemonicHandlers = (() => {
    const h: MnemonicHandlers = {
      F: () => setActiveTab('find'),
      P: () => setActiveTab('replace'),
      I: () => setActiveTab('findInFiles'),
      M: () => setActiveTab('mark'),
    }
    if (activeTab !== 'findInFiles') {
      h.N = () => setOptions({ searchMode: 'normal' })
      h.X = () => setOptions({ searchMode: 'extended' })
      h.G = () => setOptions({ searchMode: 'regex' })
      h.C = () => setOptions({ isCaseSensitive: !options.isCaseSensitive })
      h.W = () => setOptions({ isWholeWord: !options.isWholeWord })
      h.R = () => setOptions({ isWrapAround: !options.isWrapAround })
    }
    if (activeTab === 'find') {
      h.V = handleFindPrev
      h.U = handleCount
      h.D = handleFindAll
      h.O = handleFindAllOpenDocs
    } else if (activeTab === 'replace') {
      h.E = handleReplaceOne
      h.A = handleReplaceAll
      h.U = handleCount
    } else if (activeTab === 'findInFiles') {
      h.C = () => setOptions({ isCaseSensitive: !options.isCaseSensitive })
      h.W = () => setOptions({ isWholeWord: !options.isWholeWord })
      h.R = () => setFifRecursive(!fifRecursive)
      h.A = handleFindInFiles
      h.B = handleBrowseDir
      h.N = handleCancelSearch
    } else if (activeTab === 'mark') {
      h.K = handleMarkAll
      h.Y = handleClearMarks
      h.A = handleClearAllMarks
    }
    return h
  })()

  useAltMnemonics(
    showFindReplace && usesAltMnemonics(),
    mnemonicHandlers,
    { allowInsideInputs: true, priority: true },
  )

  if (!showFindReplace) return null

  const label = (text: string) => <MnemonicLabel label={text} show={altHeld} />

  const findField = (placeholder: string, onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void) => (
    <SearchInput
      value={options.pattern}
      onChange={(v) => setOptions({ pattern: v })}
      placeholder={placeholder}
      history={patternHistory}
      onKeyDown={onKeyDown}
      autoFocus
      inputRef={findInputRef}
    />
  )

  /** The bottom row: the result line at the left in its kind's colour, the
   *  buttons at the right, gap-3, the main action last. */
  const footer = (buttons: React.ReactNode) => (
    <div className="flex items-center gap-3">
      <p className={`flex-1 min-w-0 truncate text-xs ${STATUS_COLOR[status.type]}`} role="status">
        {status.msg}
      </p>
      <div className="flex items-center gap-3 flex-wrap justify-end">{buttons}</div>
    </div>
  )

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-label="Find"
      className="fixed z-[60] w-[600px] max-w-[calc(100vw-20px)] flex flex-col gap-3 p-2.5 rounded-lg bg-elevated ring-1 ring-inset ring-line"
      style={position ? { left: position.x, top: position.y } : { top: anchorTop, right: PANEL_INSET }}
    >
      {/* Header (drag handle): the modes, then close. */}
      <div className="flex items-center gap-3 cursor-grab" onMouseDown={handleTitleMouseDown}>
        <Segmented<DialogTab> value={activeTab} onChange={setActiveTab} options={tabNames} />
        <div className="flex-1 self-stretch" />
        <button type="button" className={BARE_ICON_BUTTON} onClick={closeFind} tabIndex={-1} data-tip="Close" aria-label="Close">
          <Icon icon={X} size={16} />
        </button>
      </div>

      {/* ── Find ── */}
      {activeTab === 'find' && (
        <>
          {findField('Find', findInputKeyDown)}
          <SearchOptionsPanel showInSelection />
          {footer(
            <>
              <button type="button" className={BUTTON} onClick={handleFindPrev}>{label('Find pre&vious')}</button>
              <button type="button" className={BUTTON} onClick={handleCount}>{label('Co&unt')}</button>
              <button type="button" className={BUTTON} onClick={handleFindAll}>{label('Fin&d all')}</button>
              <button type="button" className={BUTTON} onClick={handleFindAllOpenDocs}>{label('Find in &open files')}</button>
              <button type="button" className={ACCENT_BUTTON} onClick={handleFindNext}>Find next</button>
            </>
          )}
        </>
      )}

      {/* ── Replace ── */}
      {activeTab === 'replace' && (
        <>
          {findField('Find', findInputKeyDown)}
          <SearchInput value={options.replaceText} onChange={(v) => setOptions({ replaceText: v })} placeholder="Replace with" history={replaceHistory} onKeyDown={replaceInputKeyDown} />
          <SearchOptionsPanel showInSelection />
          {footer(
            <>
              <button type="button" className={BUTTON} onClick={handleCount}>{label('Co&unt')}</button>
              <button type="button" className={BUTTON} onClick={handleReplaceOne}>{label('R&eplace')}</button>
              <button type="button" className={BUTTON} onClick={handleReplaceAll}>{label('Replace &all')}</button>
              <button type="button" className={ACCENT_BUTTON} onClick={handleFindNext}>Find next</button>
            </>
          )}
        </>
      )}

      {/* ── Find in files ── */}
      {activeTab === 'findInFiles' && (
        <>
          {findField('Find', (e) => { if (e.key === 'Enter') { e.preventDefault(); handleFindInFiles() } })}
          <div className="flex items-center gap-3">
            <input
              className={`${TEXT_FIELD} flex-1 min-w-0`}
              value={fifDir}
              onChange={(e) => setFifDir(e.target.value)}
              placeholder={fifAllRoots ? 'All workspace folders' : 'Folder'}
              aria-label="Folder"
              spellCheck={false}
              disabled={fifAllRoots}
            />
            <button type="button" className={BUTTON} onClick={handleBrowseDir} disabled={fifAllRoots}>{label('&Browse…')}</button>
          </div>
          {multiRoot && (
            <label className="flex items-center gap-2 text-xs font-medium text-fg-secondary">
              <input
                type="checkbox"
                className="accent-accent"
                checked={fifAllRoots}
                onChange={(e) => setFifAllRootsChoice(e.target.checked)}
                data-testid="fif-all-roots"
              />
              All workspace folders
            </label>
          )}
          <input
            className={`${TEXT_FIELD} w-full`}
            value={fifFilter}
            onChange={(e) => setFifFilter(e.target.value)}
            placeholder="Files, e.g. *.ts *.js"
            aria-label="Files to search"
            spellCheck={false}
          />
          <SearchOptionsPanel
            showWrap={false}
            extra={<OptionButton on={fifRecursive} onChange={setFifRecursive} icon={FolderTree} tip="Subfolders" label="Search subfolders" />}
          />
          {footer(
            <>
              {isSearching && searchProgress && searchProgress.scanned > 0 && (
                <span className="text-[10px] font-medium text-fg-secondary tabular-nums">Scanning {searchProgress.scanned} files…</span>
              )}
              {isSearching && currentSearchId && (
                <button type="button" className={BUTTON} onClick={handleCancelSearch}>{label('Ca&ncel')}</button>
              )}
              <button type="button" className={ACCENT_BUTTON} onClick={handleFindInFiles} disabled={isSearching}>
                {isSearching && <Icon icon={LoaderCircle} size={16} className="animate-spin" />}
                {isSearching ? 'Searching…' : label('Find &all')}
              </button>
            </>
          )}
        </>
      )}

      {/* ── Mark ── */}
      {activeTab === 'mark' && (
        <>
          {findField('Text to mark', (e) => { if (e.key === 'Enter') { e.preventDefault(); handleMarkAll() } })}
          <SearchOptionsPanel />
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-fg-secondary">Style</span>
            {/* Colour swatches: Nova's one swatch look, on the panel's
                elevated ground. */}
            <div className={SWATCH_ROW} role="radiogroup" aria-label="Mark style">
              {MARK_COLORS_CSS.map((color, i) => (
                <button
                  type="button"
                  key={i}
                  role="radio"
                  aria-checked={markStyleIndex === i}
                  className={swatchClass(markStyleIndex === i, 'elevated')}
                  style={{ background: swatchFill(color) }}
                  onClick={() => setMarkStyleIndex(i)}
                  data-tip={`Style ${i + 1}`}
                  aria-label={`Style ${i + 1}`}
                />
              ))}
            </div>
          </div>
          {footer(
            <>
              <button type="button" className={BUTTON} onClick={handleBookmark}>Bookmark lines</button>
              <button type="button" className={BUTTON} onClick={handleClearMarks}>{label(`Clear st&yle ${markStyleIndex + 1}`)}</button>
              <button type="button" className={BUTTON} onClick={handleClearAllMarks}>{label('Clear &all marks')}</button>
              <button type="button" className={ACCENT_BUTTON} onClick={handleMarkAll}>{label('Mar&k all')}</button>
            </>
          )}
        </>
      )}
    </div>
  )
}
