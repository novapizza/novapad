import { TOAST_ACTION } from '../components/nova/Toast'
import { useUIStore } from '../store/uiStore'
import { editorBackground, type ModeColours, type ThemeMode } from '../utils/themes'
import { themeToEditorColours } from '../utils/vscodeTheme'
import { applyImportedTheme, restoreScheme, snapshotScheme } from './colourScheme'
import { dismissToast, UNDO_TOAST_MS } from './toast'

/**
 * Settings › Editor colours › Import VS Code theme, and its palette command:
 * pick a theme file, map it (utils/vscodeTheme.ts) and make it the VS Code
 * theme for the mode it was made for, current, in that mode. Its editor
 * background is kept exactly (moved only if NovaPad's text wouldn't read on
 * it); the window's base follows it (lib/colourScheme.ts). The toast offers
 * Undo.
 */
export async function importVscodeTheme(): Promise<void> {
  const ui = useUIStore.getState()
  const res = await window.api.theme.importVscode()
  if (res.canceled) return
  if (res.error || !res.theme) {
    ui.addToast('Could not import the theme', 'error', { detail: res.error ?? undefined })
    return
  }

  applyVscodeTheme(res.theme, 'Imported')
}

/** A VS Code theme's JSON mapped for NovaPad (background kept exactly
 *  unless NovaPad's text wouldn't read on it); null if it has no colours
 *  NovaPad can use. Also what Browse Open VSX previews. */
export function mapVscodeTheme(theme: Record<string, unknown>): { mode: ThemeMode; colours: ModeColours } | null {
  const imported = themeToEditorColours(theme)
  if (Object.keys(imported.overrides).length === 0) return null
  const bg = imported.overrides.background
  const overrides = bg ? { ...imported.overrides, background: editorBackground(bg, imported.mode) } : imported.overrides
  return {
    mode: imported.mode,
    colours: {
      preset: 'novapad', overrides, name: imported.name, styles: imported.styles,
      ...(imported.accent ? { accent: imported.accent } : {}),
    },
  }
}

/** Make a VS Code theme current in its mode, with a toast that offers Undo.
 *  `verb` leads the toast ("Imported", "Installed"). */
export function applyVscodeTheme(theme: Record<string, unknown>, verb: string): void {
  const ui = useUIStore.getState()
  const mapped = mapVscodeTheme(theme)
  const name = themeToEditorColours(theme).name
  if (!mapped) {
    ui.addToast(`${name} has no colours NovaPad can use`, 'warn')
    return
  }
  const before = snapshotScheme()
  applyImportedTheme(mapped.mode, mapped.colours)
  ui.addToast(`${verb} ${mapped.colours.name ?? name}`, 'success', {
    duration: UNDO_TOAST_MS,
    action: (
      <button type="button" className={TOAST_ACTION} onClick={() => { dismissToast(); restoreScheme(before) }}>
        Undo
      </button>
    ),
  })
}
