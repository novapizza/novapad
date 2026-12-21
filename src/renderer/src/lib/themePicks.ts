// NovaPad: copied from NovaGitX's lib/themePicks.ts on 2026-12-05, plus
// NovaPad's editor colours (design/STYLEGUIDE.md › Settings › Editor colours).
import { useSyncExternalStore } from 'react'
import { themeCssByMode, validPick, type ThemePicks } from './theme-colors'
import { cleanEditorColours, editorColoursCss, windowPicks, type EditorColours, type ThemeSource, type WindowPicks } from '../utils/themes'
import { refreshMonacoTheme } from '../utils/monacoThemes'

/* The user's custom theme (Nova › Custom themes; Settings › Appearance):
   an accent and a base per mode, each null for the default. Saved in
   localStorage together with the CSS they make, which
   public/theme-prepaint.js puts in place before the first paint, so nobody
   sees the default purple first. Roles come from lib/theme-colors.ts
   (Lumia's).

   The editor colours (config.json's editorColours) depend on the base (each
   text colour keeps 4.5:1 on content), so their CSS is made here too and
   cached in localStorage for the same pre-paint script. */

const PICKS_KEY = 'novapad-theme-picks'
const CSS_KEY = 'novapad-theme-css'
const STYLE_ID = 'novapad-theme'
const EDITOR_CSS_KEY = 'novapad-editor-css'
const EDITOR_STYLE_ID = 'novapad-editor-colours'

const EMPTY: ThemePicks = { accent: null, lightBase: null, darkBase: null }

function load(): ThemePicks {
  try {
    const raw = JSON.parse(localStorage.getItem(PICKS_KEY) ?? 'null') as Partial<ThemePicks> | null
    return { accent: validPick(raw?.accent), lightBase: validPick(raw?.lightBase), darkBase: validPick(raw?.darkBase) }
  } catch {
    return EMPTY
  }
}

/** The user's own picks (Settings › Appearance), saved. */
let picks: ThemePicks = load()
let editorColours: EditorColours = cleanEditorColours(null)
let source: ThemeSource = 'novapad'
/** The picks each mode's window is drawn with: the user's, or a VS Code
 *  theme's bases and accents (windowPicks). */
let shown: WindowPicks = { dark: picks, light: picks }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Put CSS in the page, in the element the pre-paint script made. */
function writeStyle(id: string, css: string) {
  let el = document.getElementById(id) as HTMLStyleElement | null
  if (!el) {
    el = document.createElement('style')
    el.id = id
    document.head.appendChild(el)
  }
  el.textContent = css
}

function store(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* storage off: no pre-paint copy */ }
}

/** Monaco and the terminal read the roles at runtime, so they rebuild after
 *  every change, at most once a frame. */
let frame: number | null = null
function rolesChanged() {
  if (frame !== null) return
  frame = requestAnimationFrame(() => {
    frame = null
    refreshMonacoTheme()
    window.dispatchEvent(new Event('theme:roles-changed'))
  })
}

/** Draw the window and the editor colours from the user's picks `user`
 *  under the current source and colours. `save` keeps them (and caches
 *  the CSS for the pre-paint script); without it, a live preview. */
function apply(user: ThemePicks, save: boolean) {
  const eff = windowPicks(source, user, editorColours)
  const css = themeCssByMode(eff, { neutrals: true })
  writeStyle(STYLE_ID, css)
  const editorCss = editorColoursCss(editorColours, eff)
  writeStyle(EDITOR_STYLE_ID, editorCss)
  if (save) {
    picks = user
    shown = eff
    store(PICKS_KEY, JSON.stringify(user))
    store(CSS_KEY, css)
    store(EDITOR_CSS_KEY, editorCss)
    emit()
  }
  rolesChanged()
}

export function setPick(key: keyof ThemePicks, value: string | null) {
  apply({ ...picks, [key]: value ? value.toLowerCase() : null }, true)
}

/** The Custom picker being dragged: restyle live, don't save. */
export function previewPick(key: keyof ThemePicks, value: string) {
  apply({ ...picks, [key]: value.toLowerCase() }, false)
}

/** The user's own picks, for Settings › Appearance. */
export function useThemePicks(): ThemePicks {
  return useSyncExternalStore(subscribe, () => picks)
}

/** The picks each mode's window is drawn with (a VS Code theme's when one
 *  is chosen), for anything that must match the screen. */
export function useWindowPicks(): WindowPicks {
  return useSyncExternalStore(subscribe, () => shown)
}

export function getThemePicks(): ThemePicks {
  return picks
}

/** Apply the active editor colours (config.json's editorColours, or
 *  vscodeColours under a VS Code theme) and the theme source: set once
 *  config loads and on every change. Under a VS Code theme the window's
 *  bases follow the theme, so the window is redrawn too. `save: false`
 *  restyles without caching (the picker being dragged). */
export function applyEditorColours(next: EditorColours, save = true, nextSource: ThemeSource = source) {
  editorColours = next
  source = nextSource
  apply(picks, save)
}
