import * as monaco from 'monaco-editor'
import { LOG_LIGHT_RULES, LOG_DARK_RULES } from './logLanguage'
import { applyTheme, currentMode, modeOf, type ThemeMode } from './themes'

// Notepad++ color palettes for Markdown and SQL — ported from
// notepad-plus-plus/PowerEditor/src/stylers.model.xml (SQL light),
// installer/themes/DarkModeDefault.xml (SQL dark), and
// bin/userDefineLangs/markdown._preinstalled[_DM].udl.xml (Markdown).
//
// Themes inherit from Monaco's `vs` / `vs-dark` so other languages keep
// their default colors — only Markdown and SQL tokens are remapped.

const LIGHT_RULES: monaco.editor.ITokenThemeRule[] = [
  // ---------- SQL (light) ----------
  { token: 'keyword.sql', foreground: '0000FF', fontStyle: 'bold' },
  { token: 'predefined.sql', foreground: '800080' },
  { token: 'number.sql', foreground: 'FF8000' },
  { token: 'string.sql', foreground: '808080' },
  { token: 'comment.sql', foreground: '008000' },
  { token: 'comment.quote.sql', foreground: '008000' },
  { token: 'operator.sql', foreground: '000080', fontStyle: 'bold' },
  { token: 'identifier.quote.sql', foreground: '808080' },

  // ---------- Markdown (light) ----------
  // Headers (# ## ###), setext underlines (===, ---), list bullets
  // Green to match Notepad++'s comment/header rendering.
  { token: 'keyword.md', foreground: '008000', fontStyle: 'bold' },
  // Bold **text** / __text__
  { token: 'strong.md', foreground: '000080', fontStyle: 'bold' },
  // Italic *text* / _text_
  { token: 'emphasis.md', foreground: '000080', fontStyle: 'italic' },
  // Code blocks / inline code
  { token: 'string.md', foreground: '008000' },
  // [link text](url) and reference links
  { token: 'string.link.md', foreground: '8000FF', fontStyle: 'italic' },
  { token: 'string.target.md', foreground: '8000FF' },
  { token: 'string.escape.md', foreground: '8080FF' },
  // HTML comments inside markdown
  { token: 'comment.md', foreground: '808080', fontStyle: 'italic' },
  // Tables
  { token: 'keyword.table.header.md', foreground: '000080', fontStyle: 'bold' },
  { token: 'keyword.table.left.md', foreground: '8080FF', fontStyle: 'bold' },
  { token: 'keyword.table.middle.md', foreground: '8080FF', fontStyle: 'bold' },
  { token: 'keyword.table.right.md', foreground: '8080FF', fontStyle: 'bold' },

  // ---------- Logs & traces (light) ----------
  ...LOG_LIGHT_RULES
]

const DARK_RULES: monaco.editor.ITokenThemeRule[] = [
  // ---------- SQL (dark — Notepad++ DarkModeDefault) ----------
  { token: 'keyword.sql', foreground: 'DFC47D', fontStyle: 'bold' },
  { token: 'predefined.sql', foreground: 'FF8080', fontStyle: 'bold' },
  { token: 'number.sql', foreground: '8CD0D3' },
  { token: 'string.sql', foreground: 'CC9393' },
  { token: 'comment.sql', foreground: '7F9F7F', fontStyle: 'italic' },
  { token: 'comment.quote.sql', foreground: '7F9F7F', fontStyle: 'italic' },
  { token: 'operator.sql', foreground: '9F9D6D', fontStyle: 'bold' },
  { token: 'identifier.quote.sql', foreground: '808080' },

  // ---------- Markdown (dark — Notepad++ preinstalled_DM) ----------
  // Headers in Notepad++ comment-green for parity with the light theme.
  { token: 'keyword.md', foreground: '7F9F7F', fontStyle: 'bold' },
  { token: 'strong.md', foreground: 'E3CEAB', fontStyle: 'bold' },
  { token: 'emphasis.md', foreground: 'E3CEAB', fontStyle: 'italic' },
  { token: 'string.md', foreground: 'CEDF99' },
  { token: 'string.link.md', foreground: 'EDD6ED', fontStyle: 'italic' },
  { token: 'string.target.md', foreground: 'EDD6ED' },
  { token: 'string.escape.md', foreground: 'DFC47D' },
  { token: 'comment.md', foreground: '7F9F7F', fontStyle: 'italic' },
  { token: 'keyword.table.header.md', foreground: 'E3CEAB', fontStyle: 'bold' },
  { token: 'keyword.table.left.md', foreground: 'DFC47D', fontStyle: 'bold' },
  { token: 'keyword.table.middle.md', foreground: 'DFC47D', fontStyle: 'bold' },
  { token: 'keyword.table.right.md', foreground: 'DFC47D', fontStyle: 'bold' },

  // ---------- Logs & traces (dark — Zenburn-aligned) ----------
  ...LOG_DARK_RULES
]

// ---------- Token rules from the syntax roles ----------
// Every NovaPad Monaco theme is built from the roles (design/STYLEGUIDE.md ›
// Editor): keywords, strings, types, functions, numbers, comments,
// punctuation and literals take the syn-* roles that Settings › Editor
// colours sets (a preset such as Dracula, plus the user's changes). SQL,
// Markdown and log tokens keep the Notepad++ rules from DARK_RULES /
// LIGHT_RULES on top.
type Syn = { k: string; s: string; t: string; f: string; n: string; l: string; com: string; p: string }

/** Font styles per text style, from a VS Code theme (--syn-style-*); null
 *  when the colours are NovaPad's, which keep the defaults below. */
export type SynStyles = Record<keyof Syn, string> | null

function novaRules(
  c: Syn & { ink: string; bg: string },
  styles: SynStyles = null,
): monaco.editor.ITokenThemeRule[] {
  // A VS Code theme sets every role's style ('' = plain); NovaPad keeps
  // italic comments and parameters.
  const st = (role: keyof Syn, fallback?: string) => {
    const v = styles ? styles[role] : fallback
    return v === undefined ? {} : { fontStyle: v }
  }
  return [
    { token: '', foreground: c.ink, background: c.bg },
    { token: 'comment', foreground: c.com, ...st('com', 'italic') },
    { token: 'string', foreground: c.s, ...st('s') },
    { token: 'string.key.json', foreground: c.k, ...st('k') },
    { token: 'string.value.json', foreground: c.s, ...st('s') },
    { token: 'number', foreground: c.n, ...st('n') },
    { token: 'constant', foreground: c.n, ...st('n') },
    { token: 'constant.language', foreground: c.l, ...st('l') },
    { token: 'keyword.json', foreground: c.l, ...st('l') },
    { token: 'regexp', foreground: c.t, ...st('t') },
    { token: 'keyword', foreground: c.k, ...st('k') },
    { token: 'storage', foreground: c.k, ...st('k') },
    { token: 'operator', foreground: c.p, ...st('p') },
    { token: 'type', foreground: c.t, ...st('t') },
    { token: 'type.identifier', foreground: c.t, ...st('t') },
    { token: 'namespace', foreground: c.t, ...st('t') },
    { token: 'function', foreground: c.f, ...st('f') },
    { token: 'identifier', foreground: c.ink },
    { token: 'variable', foreground: c.ink },
    { token: 'variable.parameter', foreground: c.ink, fontStyle: 'italic' },
    { token: 'delimiter', foreground: c.p, ...st('p') },
    { token: 'delimiter.bracket', foreground: c.p, ...st('p') },
    { token: 'tag', foreground: c.k, ...st('k') },
    { token: 'metatag', foreground: c.k, ...st('k') },
    { token: 'attribute.name', foreground: c.f, ...st('f') },
    { token: 'attribute.value', foreground: c.s, ...st('s') }
  ]
}

let registered = false

/** Register the Monaco themes once, so an editor created before the first
 *  prepareMonacoTheme call has a theme to name. prepareMonacoTheme then
 *  redefines novapad-dark / novapad-light from the roles. */
export function registerNppThemes(): void {
  if (registered) return
  registered = true
  monaco.editor.defineTheme('novapad-dark', { base: 'vs-dark', inherit: true, rules: DARK_RULES, colors: {} })
  monaco.editor.defineTheme('novapad-light', { base: 'vs', inherit: true, rules: LIGHT_RULES, colors: {} })
}

export function nppThemeName(theme: 'light' | 'dark'): string {
  return theme === 'dark' ? 'novapad-dark' : 'novapad-light'
}

// ---------- Nova roles → Monaco (design/STYLEGUIDE.md › Editor) ----------
// Monaco can't read CSS variables, so the NovaPad themes are rebuilt from the
// roles in tailwind.css each time the theme is applied (Nova › Colour › One
// source per app: code that draws outside CSS reads the roles at runtime).

let probe: CanvasRenderingContext2D | null = null

/** Any CSS colour (hex, rgba, oklch, color-mix) as #rrggbb or #rrggbbaa,
 *  drawn once on a 1×1 canvas so the browser does the conversion. */
function cssColorToHex(value: string): string {
  if (!probe) {
    const c = document.createElement('canvas')
    c.width = c.height = 1
    probe = c.getContext('2d', { willReadFrequently: true })
  }
  const ctx = probe!
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = '#000'
  ctx.fillStyle = value
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
  const hex = (n: number) => n.toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}${a === 255 ? '' : hex(a)}`
}

/** A role's value in the mode on screen, resolved through a probe element
 *  (custom properties stay unresolved strings in getComputedStyle).
 *  `fallback`: CSS for a role tailwind.css doesn't define (current line,
 *  bookmarks). */
export function readRole(name: string, fallback?: string): string {
  const el = document.createElement('span')
  el.style.color = fallback ? `var(--color-${name}, ${fallback})` : `var(--color-${name})`
  el.style.display = 'none'
  document.body.appendChild(el)
  const v = getComputedStyle(el).color
  el.remove()
  return cssColorToHex(v)
}

/** The --syn-style-* a VS Code theme writes (utils/themes.ts
 *  editorColoursCss), 'normal' read as plain; null when none is set. */
function readSynStyles(): SynStyles {
  const css = getComputedStyle(document.documentElement)
  const read = (role: string) => css.getPropertyValue(`--syn-style-${role}`).trim()
  if (!read('comment')) return null
  const v = (role: string) => (read(role) === 'normal' ? '' : read(role))
  return {
    k: v('keyword'), s: v('string'), t: v('type'), f: v('function'),
    n: v('number'), l: v('literal'), com: v('comment'), p: v('punctuation'),
  }
}

function novaColors(): { rules: monaco.editor.ITokenThemeRule[]; colors: monaco.editor.IColors } {
  const r = (n: string) => readRole(n)
  const bare = (n: string) => r(n).slice(1, 7)
  // The editor's fill: the editor role (toolbar, one layer above content).
  const content = r('editor')
  const rules = novaRules({
    ink: bare('fg'),
    k: bare('syn-keyword'),
    s: bare('syn-string'),
    t: bare('syn-type'),
    f: bare('syn-function'),
    n: bare('syn-number'),
    l: bare('syn-literal'),
    com: bare('syn-comment'),
    p: bare('syn-punctuation'),
    bg: content.slice(1, 7),
  }, readSynStyles())
  const colors: monaco.editor.IColors = {
    'editor.background': content,
    'editor.foreground': r('fg'),
    'editorGutter.background': content,
    'minimap.background': content,
    // Settings › Editor colours › Current line; hover-overlay by default.
    'editor.lineHighlightBackground': readRole('editor-line', 'var(--color-hover-overlay)'),
    'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': r('editor-selection'),
    'editor.inactiveSelectionBackground': r('editor-selection'),
    'editor.selectionHighlightBackground': r('hover-overlay'),
    'editor.wordHighlightBackground': r('hover-overlay'),
    'editor.wordHighlightStrongBackground': r('hover-overlay'),
    'editor.findMatchBackground': r('find-match-current'),
    'editor.findMatchHighlightBackground': r('find-match'),
    'editorCursor.foreground': r('accent'),
    'editorWhitespace.foreground': r('fg-faint'),
    'editorLineNumber.foreground': r('fg-tertiary'),
    'editorLineNumber.activeForeground': r('fg-secondary'),
    'editorIndentGuide.background1': r('line-subtle'),
    'editorIndentGuide.activeBackground1': r('line'),
    'editorBracketMatch.background': r('editor-selection'),
    'editorBracketMatch.border': r('line-strong'),
    'editorWidget.background': r('elevated'),
    'editorWidget.border': r('line'),
    'editorWidget.foreground': r('fg-secondary'),
    'widget.shadow': '#00000000',
    'editorSuggestWidget.background': r('elevated'),
    'editorSuggestWidget.border': r('line'),
    'editorSuggestWidget.foreground': r('fg-secondary'),
    'editorSuggestWidget.selectedBackground': r('elevated-hover'),
    'editorSuggestWidget.selectedForeground': r('fg'),
    'editorSuggestWidget.highlightForeground': r('fg'),
    'editorHoverWidget.background': r('elevated'),
    'editorHoverWidget.border': r('line'),
    'editorOverviewRuler.border': '#00000000',
    'scrollbar.shadow': '#00000000',
    'scrollbarSlider.background': r('line'),
    'scrollbarSlider.hoverBackground': r('line-strong'),
    'scrollbarSlider.activeBackground': r('line-strong'),
    'focusBorder': '#00000000',
    'editorLink.activeForeground': r('fg'),
    // Bracket pair colours take syntax roles, not Monaco's gold / orchid / blue.
    'editorBracketHighlight.foreground1': r('syn-number'),
    'editorBracketHighlight.foreground2': r('syn-keyword'),
    'editorBracketHighlight.foreground3': r('syn-function'),
    'editorBracketHighlight.foreground4': r('syn-number'),
    'editorBracketHighlight.foreground5': r('syn-keyword'),
    'editorBracketHighlight.foreground6': r('syn-function'),
    'editorBracketHighlight.unexpectedBracket.foreground': r('danger-text'),
  }
  return { rules, colors }
}

/** Apply the mode to the document, rebuild the NovaPad Monaco theme for it
 *  from the roles (the custom theme picks and Settings › Editor colours
 *  included), and return its name. The background is always `content`. */
export function prepareMonacoTheme(themeId: string): string {
  applyTheme(themeId)
  registerNppThemes()
  const mode: ThemeMode = modeOf(themeId)
  const name = nppThemeName(mode)
  const { rules, colors } = novaColors()
  monaco.editor.defineTheme(name, {
    base: mode === 'dark' ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [...rules, ...(mode === 'dark' ? DARK_RULES : LIGHT_RULES)],
    colors,
  })
  return name
}

/** Rebuild and set the theme for the mode on screen, after a custom theme
 *  pick or an editor colour changed (lib/themePicks.ts). */
export function refreshMonacoTheme(): void {
  monaco.editor.setTheme(prepareMonacoTheme(currentMode()))
}
