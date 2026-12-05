import { DEFAULTS, contrast, deriveRoles, formatColor, parseColor, validPick, type ThemePicks } from '../lib/theme-colors'

/**
 * NovaPad's theme model (design/STYLEGUIDE.md › Settings › Appearance and
 * Editor colours; Jasper, 2026-12-05).
 *
 * - The **mode** is light or dark (`config.theme`), switched by the top
 *   bar's moon / sun and View › Toggle Theme. The window's colours come from
 *   the Nova roles in tailwind.css plus the user's custom theme picks
 *   (lib/themePicks.ts).
 * - **Editor colours** colour the user's text: per mode a preset (NovaPad,
 *   Dracula; NovaPad, Paper, Solarized Light) and any roles the user changed
 *   (`config.editorColours`). They set the syn-* and editor mark roles, so
 *   Monaco, the JSON preview and Markdown code all follow.
 *
 * Paper, Solarized Light and Dracula used to be whole-app themes; a saved
 * one migrates to its mode plus that preset (migrateTheme).
 */

export type ThemeMode = 'light' | 'dark'

/** `config.theme` as a mode; anything that isn't 'light' reads as dark
 *  (Nova: apps start dark). */
export function modeOf(theme: string | null | undefined): ThemeMode {
  if (theme === 'light' || theme === 'paper' || theme === 'solarized-light') return 'light'
  return 'dark'
}

/** The top bar asks for the theme's base (light or dark). */
export function getTheme(id: string): { id: ThemeMode; base: ThemeMode } {
  const mode = modeOf(id)
  return { id: mode, base: mode }
}

const MODE_KEY = 'novapad-theme-mode'

/** The mode on `<html>`: the `.dark` class (Tailwind darkMode 'class').
 *  Remembered in localStorage for public/theme-prepaint.js. */
export function applyTheme(theme: string): void {
  const mode = modeOf(theme)
  document.documentElement.classList.toggle('dark', mode === 'dark')
  try { localStorage.setItem(MODE_KEY, mode) } catch { /* storage off: no pre-paint mode */ }
}

export function currentMode(): ThemeMode {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

// ── Editor colours ──────────────────────────────────────────────────────────

/** Text styles: the syn-* roles (design/STYLEGUIDE.md › Extra colours). */
export const SYN_ROLES = ['keyword', 'string', 'number', 'literal', 'comment', 'type', 'function', 'punctuation'] as const
export type SynRole = typeof SYN_ROLES[number]

/** Editor marks: role name → CSS variable. Current line and bookmarks
 *  have no role in tailwind.css; their defaults are the fallbacks here. */
export const MARK_ROLES = ['selection', 'find-match', 'find-match-current', 'line', 'bookmark'] as const
export type MarkRole = typeof MARK_ROLES[number]

export const MARK_VAR: Record<MarkRole, string> = {
  'selection': '--color-editor-selection',
  'find-match': '--color-find-match',
  'find-match-current': '--color-find-match-current',
  'line': '--color-editor-line',
  'bookmark': '--color-editor-bookmark',
}

/** A mark's colour in CSS, its default as the fallback. */
export const MARK_CSS: Record<MarkRole, string> = {
  'selection': 'var(--color-editor-selection)',
  'find-match': 'var(--color-find-match)',
  'find-match-current': 'var(--color-find-match-current)',
  'line': 'var(--color-editor-line, var(--color-hover-overlay))',
  'bookmark': 'var(--color-editor-bookmark, var(--color-accent))',
}

export type EditorRole = SynRole | MarkRole
export type PresetId = 'novapad' | 'dracula' | 'paper' | 'solarized-light'

export interface EditorPreset {
  id: PresetId
  name: string
  /** The text styles, content colours (design/STYLEGUIDE.md › Differs). */
  syn: Record<SynRole, string>
}

/** NovaPad's own text styles, exactly as in styles/tailwind.css (keep the
 *  two in step): the cards draw them, and they're the base a changed role
 *  or a custom base starts from. */
const NOVAPAD_SYN: Record<ThemeMode, Record<SynRole, string>> = {
  dark: {
    keyword: '#f0abfc', string: '#9be3b4', number: '#fcd34d', literal: '#67e8f9',
    comment: '#8b86a3', type: '#67e8f9', function: '#93c5fd', punctuation: '#a9a3bf',
  },
  light: {
    keyword: '#a21caf', string: '#237a46', number: '#a94d06', literal: '#0e7490',
    comment: '#6f6a85', type: '#0e7490', function: '#1d4ed8', punctuation: '#5b5672',
  },
}

/** Presets per mode, from the Monaco themes they replace (DRACULA_RULES,
 *  NOVAPAD_PAPER_RULES, SOLARIZED_LIGHT_RULES before 2026-12-05). Each
 *  colour is held to 4.5:1 on content when applied (ensureContrast). */
export const EDITOR_PRESETS: Record<ThemeMode, EditorPreset[]> = {
  dark: [
    { id: 'novapad', name: 'NovaPad', syn: NOVAPAD_SYN.dark },
    {
      // Dracula's official palette (https://draculatheme.com, MIT).
      id: 'dracula', name: 'Dracula',
      syn: {
        keyword: '#ff79c6', string: '#f1fa8c', number: '#bd93f9', literal: '#bd93f9',
        comment: '#6272a4', type: '#8be9fd', function: '#50fa7b', punctuation: '#f8f8f2',
      },
    },
  ],
  light: [
    { id: 'novapad', name: 'NovaPad', syn: NOVAPAD_SYN.light },
    {
      id: 'paper', name: 'Paper',
      syn: {
        keyword: '#a21caf', string: '#237a46', number: '#b45309', literal: '#0e7490',
        comment: '#8c8c8c', type: '#0e7490', function: '#1d4ed8', punctuation: '#666666',
      },
    },
    {
      // Ethan Schoonover's Solarized palette.
      id: 'solarized-light', name: 'Solarized Light',
      syn: {
        keyword: '#859900', string: '#2aa198', number: '#d33682', literal: '#cb4b16',
        comment: '#93a1a1', type: '#b58900', function: '#268bd2', punctuation: '#657b83',
      },
    },
  ],
}

export interface ModeColours {
  preset: PresetId
  /** Roles the user changed, `#rrggbb`. */
  overrides: Partial<Record<EditorRole, string>>
}
export type EditorColours = Record<ThemeMode, ModeColours>

export const EDITOR_COLOURS_DEFAULT: EditorColours = {
  dark: { preset: 'novapad', overrides: {} },
  light: { preset: 'novapad', overrides: {} },
}

const ALL_ROLES: readonly string[] = [...SYN_ROLES, ...MARK_ROLES]

/** A saved value as a clean EditorColours: unknown presets and malformed
 *  colours fall back to the default, never an exception. */
export function cleanEditorColours(raw: unknown): EditorColours {
  const out: EditorColours = { dark: { preset: 'novapad', overrides: {} }, light: { preset: 'novapad', overrides: {} } }
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  for (const mode of ['dark', 'light'] as const) {
    const m = (src[mode] && typeof src[mode] === 'object' ? src[mode] : {}) as Record<string, unknown>
    if (EDITOR_PRESETS[mode].some((p) => p.id === m.preset)) out[mode].preset = m.preset as PresetId
    const ov = (m.overrides && typeof m.overrides === 'object' ? m.overrides : {}) as Record<string, unknown>
    for (const [role, v] of Object.entries(ov)) {
      const hex = validPick(v)
      if (hex && ALL_ROLES.includes(role)) out[mode].overrides[role as EditorRole] = hex
    }
  }
  return out
}

/** A saved named theme ('paper', 'solarized-light', 'dracula') as its mode
 *  plus that editor-colour preset; null for 'light' / 'dark'. */
export function migrateTheme(theme: string): { mode: ThemeMode; preset: PresetId } | null {
  if (theme === 'paper' || theme === 'solarized-light') return { mode: 'light', preset: theme }
  if (theme === 'dracula') return { mode: 'dark', preset: 'dracula' }
  return null
}

export function presetOf(mode: ThemeMode, id: PresetId): EditorPreset {
  return EDITOR_PRESETS[mode].find((p) => p.id === id) ?? EDITOR_PRESETS[mode][0]
}

/** The editor's fill for a mode under the theme picks: the toolbar role,
 *  one layer above content (Jasper, 2026-12-05). Text styles are held to
 *  4.5:1 on it. */
export function contentFor(mode: ThemeMode, picks: ThemePicks): string {
  return deriveRoles(picks, mode, { neutrals: true }).toolbar ?? DEFAULTS[mode].toolbar
}

/** A text colour held to `min`:1 on `bg` (WCAG 2): its lightness moves away
 *  from the ground, hue and chroma kept (Nova › Colour › Contrast
 *  minimums). A colour that already reads comes back unchanged. */
export function ensureContrast(hex: string, bg: string, min = 4.5): string {
  if (contrast(hex, bg) >= min) return hex.toLowerCase()
  const c = parseColor(hex)
  const ground = parseColor(bg)
  const up = ground.l < 0.5
  // Search L between the colour's own and the far end of the range.
  let lo = c.l, hi = up ? 1 : 0
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2
    if (contrast(formatColor({ ...c, l: mid, alpha: 1 }), bg) >= min) hi = mid
    else lo = mid
  }
  return formatColor({ ...c, l: hi, alpha: 1 })
}

/** A mode's text styles as applied: the preset, the user's changes, each
 *  held to 4.5:1 on that mode's content. */
export function synFor(mode: ThemeMode, colours: ModeColours, picks: ThemePicks): Record<SynRole, string> {
  const bg = contentFor(mode, picks)
  const base = presetOf(mode, colours.preset).syn
  const out = {} as Record<SynRole, string>
  for (const role of SYN_ROLES) out[role] = ensureContrast(colours.overrides[role] ?? base[role], bg)
  return out
}

/** The CSS for the editor colours of both modes (selectors as
 *  lib/theme-colors.ts themeCss: dark on `html.dark.dark`, light on
 *  `:root:not(.dark)`). A mode with the NovaPad preset, no changes and the
 *  default base writes nothing, so the defaults apply untouched. */
export function editorColoursCss(colours: EditorColours, picks: ThemePicks): string {
  const blocks: string[] = []
  for (const mode of ['dark', 'light'] as const) {
    const m = colours[mode]
    const base = mode === 'dark' ? picks.darkBase : picks.lightBase
    const decls: string[] = []
    const synChanged = m.preset !== 'novapad' || SYN_ROLES.some((r) => m.overrides[r]) || !!validPick(base)
    if (synChanged) {
      for (const [role, v] of Object.entries(synFor(mode, m, picks))) decls.push(`--color-syn-${role}: ${v};`)
    }
    for (const role of MARK_ROLES) {
      const v = m.overrides[role]
      if (v) decls.push(`${MARK_VAR[role]}: ${v};`)
    }
    if (decls.length) blocks.push(`${mode === 'dark' ? 'html.dark.dark' : ':root:not(.dark)'} { ${decls.join(' ')} }`)
  }
  return blocks.join('\n')
}
