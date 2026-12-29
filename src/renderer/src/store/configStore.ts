import { create } from 'zustand'
import type { DiagramLook } from 'merslim'
import { isAgentMode, type AgentEffort, type AgentMode } from '../../../shared/claudeAgent'
import {
  EDITOR_COLOURS_DEFAULT, VSCODE_COLOURS_DEFAULT, cleanEditorColours, cleanVscodeColours, migrateTheme,
  type EditorColours, type ThemeSource
} from '../utils/themes'
import { isDiagramLook } from '../utils/diagramLook'

export interface AppConfig {
  // General
  maxRecentFiles: number

  /** Light or dark ('light' | 'dark'). A named theme saved before
   *  2026-12-05 ('paper', 'solarized-light', 'dracula') migrates on load to
   *  its mode plus that editor-colour preset (utils/themes.ts). */
  theme: string
  /** Settings › Editor colours, per mode: a preset and the roles the user
   *  changed (utils/themes.ts). */
  editorColours: EditorColours
  /** Settings › Appearance › Theme kind: NovaPad's own colours, or one VS
   *  Code theme for everything (lib/colourScheme.ts). */
  themeSource: ThemeSource
  /** The VS Code theme per mode: a bundled preset, or an import (the
   *  NovaPad preset with the theme as overrides, plus its name). */
  vscodeColours: EditorColours

  // Editor
  fontSize: number
  fontFamily: string
  tabSize: number
  insertSpaces: boolean
  wordWrap: boolean
  /** Auto-enable wordWrap when beautifying/pasting content with over-long lines. */
  autoWrapLongLines: boolean
  showLineNumbers: boolean
  renderWhitespace: 'none' | 'boundary' | 'all'
  renderIndentGuides: boolean
  highlightCurrentLine: boolean
  bracketPairColorization: boolean
  showMinimap: boolean
  /** Double-click a block in the Markdown preview to edit its source. Off = no
   *  source-range stamping and no handler, so the preview renders as before. */
  mdPreviewEdit: boolean
  /** `$…$` is inline LaTeX math (Markdown preview + AI chat). Off = only
   *  `$$…$$` / ```math, so prices like "$5 and $10" stay plain text. */
  mdMathSingleDollar: boolean
  /** The style Mermaid diagrams are drawn in (merslim's `look`), unless the
   *  diagram's own source names one. */
  mdDiagramLook: DiagramLook

  // Auto-Completion
  autoCompleteEnabled: boolean
  autoCloseBrackets: boolean
  autoCloseQuotes: boolean
  wordBasedSuggestions: boolean

  // New Document defaults
  defaultEol: 'CRLF' | 'LF' | 'CR'
  defaultEncoding: string
  defaultLanguage: string

  // Backup / AutoSave
  autoSaveEnabled: boolean
  autoSaveIntervalMs: number
  backupEnabled: boolean
  backupDir: string
  /** Notepad++-style snapshot: keep dirty/untitled buffers across restarts via backup files. */
  rememberUnsavedOnExit: boolean
  /** Snapshot timer interval for the remember-unsaved feature. Min 1000ms. */
  snapshotIntervalMs: number

  // Release notes
  /** The version whose release notes the user last saw in Settings ›
   *  Release notes; another installed version shows the new-things dot. */
  lastSeenVersion: string | null

  /** Settings › About › Auto-update NovaPad: found updates download by
   *  themselves and install on quit. Off: About offers Update, then Restart
   *  (Nova › Updates and release notes). Main reads it from config.json. */
  autoUpdate: boolean

  /** Keyboard-shortcut overrides keyed by command id (see shortcutCatalog).
   *  Absent entries fall back to the catalog default. */
  shortcuts: Record<string, string>

  // AI Assistant
  // NOTE: the API key is NOT here. It lives encrypted via Electron safeStorage in
  // userData/config/ai-credentials.enc and is only ever handled in the main
  // process — see src/main/ai/credentials.ts. Never add a key field to this file:
  // config.json is plaintext and gets copied around in bug reports.
  /** Master switch. Off by default — nothing is sent anywhere until the user opts in. */
  aiEnabled: boolean
  /** Provider id from src/main/ai/gemini.ts PROVIDERS. */
  aiProvider: string
  aiModel: string
  /** Play the pixel skirmish in the chat box while an answer streams. */
  aiComposerAnimation: boolean
  /** How hard Claude thinks; '' leaves it to Claude Code. */
  aiClaudeEffort: AgentEffort | ''
  /** What Claude may do without asking, as last picked in the panel. */
  aiClaudeMode: AgentMode
  /** Tell the user when Claude is done or needs them, while they're in another app. */
  aiClaudeNotify: boolean
  /** What document context accompanies a prompt by default.
   *  'auto' = selection when one exists, otherwise the whole document. */
  aiDefaultContext: 'auto' | 'selection' | 'document' | 'none'
  /** Upper bound on characters of document text sent per request. */
  aiMaxContextChars: number
}

export const CONFIG_DEFAULTS: AppConfig = {
  maxRecentFiles: 10,
  theme: 'dark',
  editorColours: EDITOR_COLOURS_DEFAULT,
  themeSource: 'novapad',
  vscodeColours: VSCODE_COLOURS_DEFAULT,
  fontSize: 14,
  fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, 'Courier New', monospace",
  tabSize: 4,
  insertSpaces: true,
  wordWrap: false,
  autoWrapLongLines: true,
  showLineNumbers: true,
  renderWhitespace: 'none',
  renderIndentGuides: true,
  highlightCurrentLine: true,
  bracketPairColorization: true,
  showMinimap: false,
  mdPreviewEdit: true,
  mdMathSingleDollar: true,
  mdDiagramLook: 'modern',
  autoCompleteEnabled: true,
  autoCloseBrackets: true,
  autoCloseQuotes: true,
  wordBasedSuggestions: true,
  defaultEol: 'LF',
  defaultEncoding: 'UTF-8',
  defaultLanguage: 'plaintext',
  autoSaveEnabled: true,
  autoSaveIntervalMs: 60000,
  backupEnabled: true,
  backupDir: '',
  rememberUnsavedOnExit: true,
  snapshotIntervalMs: 7000,
  lastSeenVersion: null,
  autoUpdate: false,
  shortcuts: {},
  aiEnabled: false,
  aiProvider: 'gemini',
  aiModel: 'gemini-3.5-flash',
  aiComposerAnimation: true,
  aiClaudeEffort: '',
  aiClaudeMode: 'default',
  aiClaudeNotify: true,
  aiDefaultContext: 'auto',
  aiMaxContextChars: 200000
}

let saveTimer: ReturnType<typeof setTimeout> | null = null

interface ConfigState extends AppConfig {
  loaded: boolean
  load: () => Promise<void>
  save: () => Promise<void>
  setProp: <K extends keyof AppConfig>(key: K, value: AppConfig[K]) => void
}

export const useConfigStore = create<ConfigState>((set, get) => ({
  ...CONFIG_DEFAULTS,
  loaded: false,

  load: async () => {
    try {
      const raw = await window.api.config.readRaw('config.json')
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AppConfig>
        const editorColours = cleanEditorColours(parsed.editorColours)
        // A named theme from before 2026-12-05 becomes its mode plus that
        // editor-colour preset (Jasper, 2026-12-05).
        const migrated = migrateTheme(String(parsed.theme ?? ''))
        if (migrated) editorColours[migrated.mode] = { ...editorColours[migrated.mode], preset: migrated.preset }
        const theme = migrated ? migrated.mode : parsed.theme === 'light' ? 'light' : 'dark'
        // windowZoomLevel (before 2026-12-11) is now main's interface size,
        // migrated there before this window opened; saving drops the key.
        const legacyZoom = 'windowZoomLevel' in parsed
        delete (parsed as Record<string, unknown>).windowZoomLevel
        const vscodeColours = cleanVscodeColours(parsed.vscodeColours)
        const themeSource: ThemeSource = parsed.themeSource === 'vscode' ? 'vscode' : 'novapad'
        // A damaged or hand-edited value must not reach Claude Code: ask before edits.
        const aiClaudeMode = isAgentMode(parsed.aiClaudeMode) ? parsed.aiClaudeMode : CONFIG_DEFAULTS.aiClaudeMode
        // merslim throws on a look it doesn't know.
        const mdDiagramLook = isDiagramLook(parsed.mdDiagramLook) ? parsed.mdDiagramLook : CONFIG_DEFAULTS.mdDiagramLook
        set({ ...CONFIG_DEFAULTS, ...parsed, theme, editorColours, vscodeColours, themeSource, aiClaudeMode, mdDiagramLook, loaded: true })
        if (migrated || legacyZoom) void get().save()
      } else {
        set({ loaded: true })
      }
    } catch {
      set({ loaded: true })
    }
  },

  save: async () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    const state = get()
    const cfg: Record<string, unknown> = {}
    for (const k of Object.keys(CONFIG_DEFAULTS) as (keyof AppConfig)[]) cfg[k] = state[k]
    try {
      await window.api.config.writeRaw('config.json', JSON.stringify(cfg, null, 2))
    } catch (e) {
      console.error('config save failed', e)
    }
  },

  setProp: (key, value) => {
    set({ [key]: value } as Partial<ConfigState>)
    // Debounced save
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => get().save(), 500)
  }
}))
