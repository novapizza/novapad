import { useConfigStore } from '../store/configStore'
import { useUIStore } from '../store/uiStore'
import type { EditorColours, ModeColours, PresetId, ThemeMode, ThemeSource } from '../utils/themes'
import { applyEditorColours } from './themePicks'

/**
 * The colour scheme: NovaPad's own (Settings › Appearance picks plus the
 * NovaPad presets in config.editorColours) or one VS Code theme
 * (config.vscodeColours: a bundled theme or an import per mode), chosen by
 * config.themeSource. Each source keeps its own choices, so switching
 * loses nothing. Choosing a VS Code theme also switches to its mode.
 */

type Config = ReturnType<typeof useConfigStore.getState>

/** The colours on screen for a config. */
export function activeColours(cfg: Pick<Config, 'themeSource' | 'editorColours' | 'vscodeColours'>): EditorColours {
  return cfg.themeSource === 'vscode' ? cfg.vscodeColours : cfg.editorColours
}

/** Draw the config's scheme (startup, and after any change here). */
export function applyScheme(save = true): void {
  const cfg = useConfigStore.getState()
  applyEditorColours(activeColours(cfg), save, cfg.themeSource)
}

function setMode(mode: ThemeMode): void {
  useConfigStore.getState().setProp('theme', mode)
  useUIStore.getState().setTheme(mode)
}

/** Settings › Appearance › Theme kind. */
export function setThemeSource(source: ThemeSource): void {
  useConfigStore.getState().setProp('themeSource', source)
  applyScheme()
}

/** Save one mode's colours for a source and draw them. */
export function saveModeColours(source: ThemeSource, mode: ThemeMode, colours: ModeColours): void {
  const cfg = useConfigStore.getState()
  const key = source === 'vscode' ? 'vscodeColours' : 'editorColours'
  cfg.setProp(key, { ...cfg[key], [mode]: colours })
  applyScheme()
}

/** Choose a preset (its card, its palette command, Reset): the whole
 *  preset, the mode's changed roles dropped. A VS Code theme makes that
 *  source current and switches to the theme's mode. */
export function choosePreset(source: ThemeSource, mode: ThemeMode, id: PresetId): void {
  if (source === 'vscode') {
    useConfigStore.getState().setProp('themeSource', 'vscode')
    setMode(mode)
  }
  saveModeColours(source, mode, { preset: id, overrides: {} })
}

/** What an import replaces, for its Undo. */
export interface SchemeSnapshot {
  themeSource: ThemeSource
  vscodeColours: EditorColours
  theme: string
}

export function snapshotScheme(): SchemeSnapshot {
  const { themeSource, vscodeColours, theme } = useConfigStore.getState()
  return { themeSource, vscodeColours, theme }
}

export function restoreScheme(s: SchemeSnapshot): void {
  const cfg = useConfigStore.getState()
  cfg.setProp('themeSource', s.themeSource)
  cfg.setProp('vscodeColours', s.vscodeColours)
  setMode(s.theme === 'light' ? 'light' : 'dark')
  applyScheme()
}

/** An imported VS Code theme becomes its mode's VS Code theme, current. */
export function applyImportedTheme(mode: ThemeMode, colours: ModeColours): void {
  useConfigStore.getState().setProp('themeSource', 'vscode')
  setMode(mode)
  saveModeColours('vscode', mode, colours)
}

/** Show the imported VS Code theme of a mode (its card): that source,
 *  that mode, the import kept as it is. */
export function chooseImported(mode: ThemeMode): void {
  useConfigStore.getState().setProp('themeSource', 'vscode')
  setMode(mode)
  applyScheme()
}
