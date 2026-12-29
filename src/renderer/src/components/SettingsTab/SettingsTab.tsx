import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Bot, Brush, FilePlus2, Info, Keyboard, Palette, Puzzle, Save, Settings2, Sparkles, SquarePen, TextCursorInput,
} from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { useConfigStore, CONFIG_DEFAULTS, type AppConfig } from '../../store/configStore'
import { useUpdateStore } from '../../store/updateStore'
import { Group, Row, Select } from '../nova/SettingsRows'
import { Segmented } from '../nova/Segmented'
import { Icon, type IconComponent } from '../nova/Icon'
import { TEXT_FIELD } from '../nova/button-classes'
import { useAltHeld } from '../../hooks/useAltHeld'
import { useAltMnemonics, type MnemonicHandlers } from '../../hooks/useAltMnemonics'
import { MnemonicLabel, parseMnemonic, stripMnemonic } from '../../utils/mnemonic'
import { usesAltMnemonics } from '../../utils/platform'
import { DIAGRAM_LOOK_OPTIONS } from '../../utils/diagramLook'
import { ShortcutsSection } from './ShortcutsSection'
import { AiSection } from './AiSection'
import { AppearanceSection } from './AppearanceSection'
import { EditorColoursSection } from './EditorColoursSection'
import { PluginsSection } from './PluginsSection'
import { ReleaseNotesSection } from './ReleaseNotesSection'
import { AboutSection } from './AboutSection'
import { Controls, NewDot, NumberField, ResetButton, ToggleRow } from './parts'

/* Settings (Nova › Settings; design/STYLEGUIDE.md › Settings): a page in
   place of everything under the top bar, built like Lumia's and
   NovaFinder's (copied from NovaFinder's SettingsPage). A nav column at the
   left jumps to a section and marks the one in view; every section sits on
   one scrolling page in a centred column, each under a heading at the
   Section rank. Changes save as they're made. */

export type SettingsSectionId =
  | 'general' | 'editor' | 'appearance' | 'editor-colours' | 'new-files' | 'backup'
  | 'completion' | 'keyboard' | 'ai' | 'plugins' | 'release-notes' | 'about'

/** Labels carry Windows' Alt mnemonic (&). */
const SECTIONS: { id: SettingsSectionId; label: string; icon: IconComponent }[] = [
  { id: 'general', label: '&General', icon: Settings2 },
  { id: 'editor', label: '&Editor', icon: SquarePen },
  { id: 'appearance', label: '&Appearance', icon: Palette },
  { id: 'editor-colours', label: 'Editor &colours', icon: Brush },
  { id: 'new-files', label: '&New files', icon: FilePlus2 },
  { id: 'backup', label: '&Backup and autosave', icon: Save },
  { id: 'completion', label: 'A&uto-completion', icon: TextCursorInput },
  { id: 'keyboard', label: '&Keyboard', icon: Keyboard },
  { id: 'ai', label: 'A&I assistant', icon: Bot },
  { id: 'plugins', label: '&Plugins', icon: Puzzle },
  { id: 'release-notes', label: '&Release notes', icon: Sparkles },
  { id: 'about', label: 'Ab&out', icon: Info },
]

/** Section ids callers used before the page (the old category ids). */
const ALIASES: Record<string, SettingsSectionId> = {
  shortcuts: 'keyboard',
  newDoc: 'new-files',
  extensions: 'plugins',
  whatsNew: 'release-notes',
  pluginManager: 'plugins',
}

export function resolveSection(id: string | null | undefined): SettingsSectionId | null {
  if (!id) return null
  if (SECTIONS.some((s) => s.id === id)) return id as SettingsSectionId
  return ALIASES[id] ?? null
}

const ENCODINGS = ['UTF-8', 'UTF-8 BOM', 'UTF-16 LE', 'UTF-16 BE', 'Windows-1252', 'ISO-8859-1', 'ASCII']

const MONO_FONTS = [
  CONFIG_DEFAULTS.fontFamily,
  "'Cascadia Code', 'Fira Code', Consolas, 'Courier New', monospace",
  "Consolas, 'Courier New', monospace",
  "'Fira Code', monospace",
  "'Source Code Pro', monospace",
  'monospace',
]
const fontName = (f: string) => f.split(',')[0].replace(/'/g, '').trim()

export function SettingsTab() {
  const loaded = useConfigStore((s) => s.loaded)
  const closeSettings = useUIStore((s) => s.closeSettings)
  const section = useUIStore((s) => s.settingsSection)
  const notesUnseen = useUIStore((s) => s.releaseNotesUnseen)
  const updateDot = useUpdateStore((s) => s.status === 'available' || s.status === 'downloaded')
  const [active, setActive] = useState<SettingsSectionId>('general')
  const [installed, setInstalled] = useState('')
  // The installed release while its notes carry the dot, taken when the
  // page opens: its fold stays open for this visit after the dot goes.
  const [badged, setBadged] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  // Set by a jump so the scroll it causes doesn't move the mark; a wheel,
  // key or press in the page hands back to the scroll spy.
  const jumpLock = useRef(false)
  // Set while a Keyboard row records, so Esc cancels that instead.
  const recordingRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    void window.api.app.getVersion().then((v) => {
      if (cancelled) return
      setInstalled(v)
      if (useUIStore.getState().releaseNotesUnseen) setBadged(v)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  // Esc closes Settings (Nova › Keyboard and focus), unless focus is in a
  // text field or something inside handled it (a picker, a recording).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || recordingRef.current) return
      // A dialog over the page takes its own Esc.
      const ui = useUIStore.getState()
      if (ui.commandPaletteMode || ui.toolsPanelOpen) return
      const el = document.activeElement
      if (el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      closeSettings()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeSettings])

  // Jump to a section: instant (no motion in the UI).
  const jumpTo = (id: SettingsSectionId) => {
    setActive(id)
    jumpLock.current = true
    document.getElementById(`settings-${id}`)?.scrollIntoView({ block: 'start' })
  }

  // A caller asked for a section (openSettings('about')): jump once the
  // page is laid out, then clear the request.
  useEffect(() => {
    const id = resolveSection(section)
    if (!loaded || !section) return
    const raf = requestAnimationFrame(() => {
      if (id) jumpTo(id)
      useUIStore.setState({ settingsSection: null })
    })
    return () => cancelAnimationFrame(raf)
  }, [section, loaded])

  // Scroll spy: the last section whose heading reached the top of the
  // area, or the last one once the area is scrolled to the bottom.
  const onScroll = () => {
    if (jumpLock.current) return
    const area = scrollRef.current
    if (!area) return
    const top = area.getBoundingClientRect().top
    let current: SettingsSectionId = SECTIONS[0].id
    if (area.scrollTop + area.clientHeight >= area.scrollHeight - 2) {
      current = SECTIONS[SECTIONS.length - 1].id
    } else {
      for (const { id } of SECTIONS) {
        const el = document.getElementById(`settings-${id}`)
        if (el && el.getBoundingClientRect().top - top <= 48) current = id
      }
    }
    setActive(current)
  }
  const releaseJumpLock = () => { jumpLock.current = false }

  // Release notes seen once their section is on screen: the dot goes and
  // the installed version is remembered (config.lastSeenVersion).
  useEffect(() => {
    if (!loaded || !installed || !notesUnseen) return
    const el = document.getElementById('settings-release-notes')
    if (!el || !scrollRef.current) return
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      useUIStore.getState().setReleaseNotesUnseen(false)
      useConfigStore.getState().setProp('lastSeenVersion', installed)
    }, { root: scrollRef.current })
    io.observe(el)
    return () => io.disconnect()
  }, [loaded, installed, notesUnseen])

  // Windows: Alt + a label's letter jumps to its section.
  const altHeld = useAltHeld()
  const handlers: MnemonicHandlers = {}
  for (const s of SECTIONS) {
    const { letter } = parseMnemonic(s.label)
    if (letter && !(letter in handlers)) handlers[letter] = () => jumpTo(s.id)
  }
  useAltMnemonics(usesAltMnemonics(), handlers, { allowInsideInputs: true, priority: true })

  // Loading: a blank page, no spinner (Nova › Settings › Loading).
  if (!loaded) return <div className="flex-1 min-h-0 bg-content" data-testid="settings-tab" />

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden" data-testid="settings-tab">
      <nav className="w-48 shrink-0 bg-toolbar border-r border-line px-3 pt-3 flex flex-col gap-1 overflow-y-auto" aria-label="Settings sections">
        {SECTIONS.map(({ id, label, icon }) => {
          const on = active === id
          const dot = (id === 'about' && updateDot) || (id === 'release-notes' && notesUnseen)
          return (
            <button
              key={id}
              type="button"
              onClick={() => jumpTo(id)}
              aria-current={on ? 'true' : undefined}
              data-testid={`settings-category-${id}`}
              className={`h-8 px-2.5 shrink-0 flex items-center gap-2 rounded-lg text-xs font-medium text-left whitespace-nowrap ${
                on ? 'bg-accent text-on-accent' : 'text-fg-secondary hover:text-fg'
              }`}
            >
              <Icon icon={icon} size={16} />
              <span className="truncate"><MnemonicLabel label={label} show={altHeld} /></span>
              {dot && <NewDot className={`ml-auto ${on ? 'bg-on-accent' : ''}`} />}
            </button>
          )
        })}
      </nav>
      <main
        ref={scrollRef}
        className="flex-1 min-w-0 overflow-y-auto bg-content"
        onScroll={onScroll}
        onWheel={releaseJumpLock}
        onKeyDown={releaseJumpLock}
        onPointerDown={releaseJumpLock}
      >
        <div className="max-w-xl mx-auto px-5 pt-5 pb-8 space-y-6">
          <Section id="general"><GeneralSection /></Section>
          <Section id="editor"><EditorSection /></Section>
          <Section id="appearance"><AppearanceSection /></Section>
          <Section id="editor-colours"><EditorColoursSection /></Section>
          <Section id="new-files"><NewFilesSection /></Section>
          <Section id="backup"><BackupSection /></Section>
          <Section id="completion"><CompletionSection /></Section>
          <Section id="keyboard"><ShortcutsSection recordingRef={recordingRef} /></Section>
          <Section id="ai"><AiSection /></Section>
          <Section id="plugins"><PluginsSection /></Section>
          <Section id="release-notes"><ReleaseNotesSection installed={installed} badged={badged} /></Section>
          <Section id="about"><AboutSection installed={installed} /></Section>
        </div>
      </main>
    </div>
  )
}

/** A section: its heading at the Section rank (the nav's jump target). */
function Section({ id, children }: { id: SettingsSectionId; children: ReactNode }) {
  const label = stripMnemonic(SECTIONS.find((s) => s.id === id)!.label)
  return (
    <section id={`settings-${id}`} className="scroll-mt-5" aria-label={label}>
      <h2 className="mb-2 px-1 text-sm font-semibold text-fg">{label}</h2>
      {children}
    </section>
  )
}

/** A config setter with the store's debounced save. */
function useSet() {
  const setProp = useConfigStore((s) => s.setProp)
  return <K extends keyof AppConfig>(key: K, val: AppConfig[K]) => setProp(key, val)
}

/** A config toggle row: Reset when it differs from CONFIG_DEFAULTS. */
function ConfigToggle({ k, label, description }: { k: { [K in keyof AppConfig]: AppConfig[K] extends boolean ? K : never }[keyof AppConfig]; label: string; description?: string }) {
  const value = useConfigStore((s) => s[k]) as boolean
  const set = useSet()
  return <ToggleRow label={label} description={description} checked={value} def={CONFIG_DEFAULTS[k] as boolean} onChange={(v) => set(k, v as AppConfig[typeof k])} />
}

/** A config number row: Reset when it differs from CONFIG_DEFAULTS. `scale`
 *  shows milliseconds as seconds. */
function ConfigNumber({ k, label, description, min, max, unit, scale = 1, step }: {
  k: 'maxRecentFiles' | 'fontSize' | 'tabSize' | 'autoSaveIntervalMs' | 'snapshotIntervalMs'
  label: string
  description?: string
  min: number
  max: number
  unit?: string
  scale?: number
  step?: number
}) {
  const value = useConfigStore((s) => s[k])
  const set = useSet()
  return (
    <Row label={label} description={description}>
      <Controls>
        {value !== CONFIG_DEFAULTS[k] && <ResetButton label={label} onClick={() => set(k, CONFIG_DEFAULTS[k])} />}
        <NumberField label={label} value={Math.round(value / scale)} min={min} max={max} step={step} unit={unit} onCommit={(v) => set(k, v * scale)} />
      </Controls>
    </Row>
  )
}

function GeneralSection() {
  return (
    <Group>
      <ConfigNumber k="maxRecentFiles" label="Keep recent files" description="The number of files File › Recent Files lists." min={1} max={50} unit="files" />
    </Group>
  )
}

function EditorSection() {
  const fontFamily = useConfigStore((s) => s.fontFamily)
  const diagramLook = useConfigStore((s) => s.mdDiagramLook)
  const set = useSet()
  const fonts = MONO_FONTS.includes(fontFamily) ? MONO_FONTS : [fontFamily, ...MONO_FONTS]
  return (
    <div className="space-y-4">
      <Group>
        <Row label="Choose font" description="For the editor and code in previews.">
          <Controls>
            {fontFamily !== CONFIG_DEFAULTS.fontFamily && <ResetButton label="Choose font" onClick={() => set('fontFamily', CONFIG_DEFAULTS.fontFamily)} />}
            <Select label="Font" value={fontFamily} onChange={(v) => set('fontFamily', v)} options={fonts.map((f) => ({ value: f, label: fontName(f) }))} />
          </Controls>
        </Row>
        <ConfigNumber k="fontSize" label="Set font size" min={8} max={32} unit="px" />
        <ConfigNumber k="tabSize" label="Set tab size" min={1} max={16} unit="spaces" />
        <ConfigToggle k="insertSpaces" label="Indent with spaces" description="Tab types spaces instead of a tab character." />
        <ConfigToggle k="wordWrap" label="Wrap long lines" description="Breaks lines at the editor's edge." />
        <ConfigToggle k="autoWrapLongLines" label="Wrap after beautify or paste" description="Turns on wrapping when beautified or pasted text has very long lines." />
        <ConfigToggle k="showLineNumbers" label="Show line numbers" />
        <ConfigToggle k="highlightCurrentLine" label="Highlight current line" />
        <ConfigToggle k="renderIndentGuides" label="Show indentation guides" />
        <ConfigToggle k="bracketPairColorization" label="Colour bracket pairs" description="Gives each level of nested brackets its own colour." />
        <ConfigToggle k="showMinimap" label="Show minimap" />
      </Group>
      <Group title="Markdown">
        <ConfigToggle k="mdPreviewEdit" label="Edit in preview" description="Double-click a block in the preview to edit its source." />
        <ConfigToggle k="mdMathSingleDollar" label="Read $…$ as math" description="Shows LaTeX between single dollar signs as a formula. Type \$ for a dollar sign." />
        <Row label="Choose diagram style" description="For Mermaid diagrams in the preview. A diagram that sets its own look keeps it.">
          <Controls>
            {diagramLook !== CONFIG_DEFAULTS.mdDiagramLook && <ResetButton label="Choose diagram style" onClick={() => set('mdDiagramLook', CONFIG_DEFAULTS.mdDiagramLook)} />}
            <Select label="Diagram style" value={diagramLook} onChange={(v) => set('mdDiagramLook', v)} options={DIAGRAM_LOOK_OPTIONS} />
          </Controls>
        </Row>
      </Group>
    </div>
  )
}

function NewFilesSection() {
  const eol = useConfigStore((s) => s.defaultEol)
  const encoding = useConfigStore((s) => s.defaultEncoding)
  const language = useConfigStore((s) => s.defaultLanguage)
  const set = useSet()
  return (
    <Group>
      <Row label="Use line ending" description="The line ending new files start with.">
        <Controls>
          {eol !== CONFIG_DEFAULTS.defaultEol && <ResetButton label="Use line ending" onClick={() => set('defaultEol', CONFIG_DEFAULTS.defaultEol)} />}
          <Segmented<AppConfig['defaultEol']>
            value={eol}
            onChange={(v) => set('defaultEol', v)}
            options={[{ key: 'LF', label: 'LF' }, { key: 'CRLF', label: 'CRLF' }, { key: 'CR', label: 'CR' }]}
          />
        </Controls>
      </Row>
      <Row label="Use encoding" description="Saves new files in this encoding.">
        <Controls>
          {encoding !== CONFIG_DEFAULTS.defaultEncoding && <ResetButton label="Use encoding" onClick={() => set('defaultEncoding', CONFIG_DEFAULTS.defaultEncoding)} />}
          <Select label="Encoding" value={encoding} onChange={(v) => set('defaultEncoding', v)} options={ENCODINGS.map((e) => ({ value: e, label: e }))} />
        </Controls>
      </Row>
      <Row label="Use language" description="Highlights new files as this language.">
        <Controls>
          {language !== CONFIG_DEFAULTS.defaultLanguage && <ResetButton label="Use language" onClick={() => set('defaultLanguage', CONFIG_DEFAULTS.defaultLanguage)} />}
          <input
            type="text"
            value={language}
            onChange={(e) => set('defaultLanguage', e.target.value)}
            placeholder="plaintext"
            aria-label="Language"
            spellCheck={false}
            className={`${TEXT_FIELD} w-32`}
          />
        </Controls>
      </Row>
    </Group>
  )
}

function BackupSection() {
  const autoSave = useConfigStore((s) => s.autoSaveEnabled)
  const backup = useConfigStore((s) => s.backupEnabled)
  const backupDir = useConfigStore((s) => s.backupDir)
  const keepUnsaved = useConfigStore((s) => s.rememberUnsavedOnExit)
  const set = useSet()
  // Where unsaved files wait between launches: the app's own folder, so the
  // platform's real path (Application Support on macOS, AppData on
  // Windows, .config on Linux).
  const [snapshotDir, setSnapshotDir] = useState('')
  useEffect(() => {
    void window.api.backup.getDir().then((d: unknown) => setSnapshotDir(typeof d === 'string' ? d : '')).catch(() => {})
  }, [])
  return (
    <Group>
      <ConfigToggle k="autoSaveEnabled" label="Autosave files" description="Saves changed files that have a name at the interval below." />
      {autoSave && <ConfigNumber k="autoSaveIntervalMs" label="Save every" min={5} max={600} step={5} unit="seconds" scale={1000} />}
      <ConfigToggle k="backupEnabled" label="Back up on save" description="Keeps a copy of the file as it was before each save." />
      {backup && (
        <Row label="Back up to" description="Empty: NovaPad's own backup folder.">
          <Controls>
            {backupDir !== CONFIG_DEFAULTS.backupDir && <ResetButton label="Back up to" onClick={() => set('backupDir', CONFIG_DEFAULTS.backupDir)} />}
            <input
              type="text"
              value={backupDir}
              onChange={(e) => set('backupDir', e.target.value)}
              placeholder="Default folder"
              aria-label="Backup folder"
              spellCheck={false}
              className={`${TEXT_FIELD} w-48`}
            />
          </Controls>
        </Row>
      )}
      <ConfigToggle
        k="rememberUnsavedOnExit"
        label="Keep unsaved files on quit"
        description={`Quits without asking about unsaved files and opens them again next launch.${snapshotDir ? ` They wait in ${snapshotDir}.` : ''}`}
      />
      {keepUnsaved && <ConfigNumber k="snapshotIntervalMs" label="Snapshot every" min={1} max={600} unit="seconds" scale={1000} />}
    </Group>
  )
}

function CompletionSection() {
  return (
    <Group>
      <ConfigToggle k="autoCompleteEnabled" label="Suggest as you type" description="Shows completions while you type." />
      <ConfigToggle k="autoCloseBrackets" label="Close brackets" description="Types the closing bracket for you." />
      <ConfigToggle k="autoCloseQuotes" label="Close quotes" description="Types the closing quote for you." />
      <ConfigToggle k="wordBasedSuggestions" label="Suggest words from the file" description="Adds the file's own words to the suggestions." />
    </Group>
  )
}
