import { normalizeFontStyle, type EditorRole, type MarkRole, type SynRole, type ThemeMode } from './themes'

/**
 * A VS Code colour theme (its JSON, `include`s already merged by the main
 * process) as NovaPad editor colours: the eight text styles from
 * `tokenColors` (then `semanticTokenColors`), and four editor marks from
 * `colors`. The result is written as the mode's overrides on the NovaPad
 * preset, so Reset, the picker and the 4.5:1 clamp all keep working.
 * `editor.background` is returned for the caller to set as the mode's base
 * pick (decision revised 2026-12-21: the import overrides the background).
 *
 * Pure and DOM-free: unit-tested in tests/unit/vscodeTheme.test.ts.
 */

export interface ImportedTheme {
  /** The theme's own name, for the toast. */
  name: string
  /** The mode the theme was made for. */
  mode: ThemeMode
  /** `editor.background`, opaque `#rrggbb`; null when the theme has none. */
  background: string | null
  /** The theme's accent for buttons, selected items and on states: the
   *  first coloured one of ACCENT_KEYS; null when all are grey or absent. */
  accent: string | null
  /** The roles found, `#rrggbb`. Roles the theme doesn't set are absent. */
  overrides: Partial<Record<EditorRole, string>>
  /** Font styles the theme sets per text style ('italic bold', or '' for
   *  explicitly plain). Roles it doesn't style are absent. */
  styles: Partial<Record<SynRole, string>>
}

/** Scopes probed per text style, most telling first. The first probe a
 *  rule matches decides the role, as a token of that scope would look. */
const SYN_PROBES: Record<SynRole, readonly string[]> = {
  keyword: ['keyword.control', 'keyword', 'storage.modifier'],
  string: ['string.quoted', 'string'],
  number: ['constant.numeric'],
  literal: ['constant.language'],
  comment: ['comment.line', 'comment'],
  type: ['entity.name.type', 'support.type', 'storage.type', 'entity.name.class'],
  function: ['entity.name.function', 'support.function'],
  punctuation: ['punctuation'],
}

/** Semantic token types read when no TextMate rule sets the role. */
const SEMANTIC_KEYS: Partial<Record<SynRole, readonly string[]>> = {
  keyword: ['keyword'],
  type: ['type', 'class', 'interface'],
  function: ['function', 'method'],
  number: ['number'],
  string: ['string'],
  comment: ['comment'],
}

const MARK_KEYS: Record<Exclude<MarkRole, 'bookmark'>, string> = {
  'background': 'editor.background',
  'selection': 'editor.selectionBackground',
  'find-match': 'editor.findMatchHighlightBackground',
  'find-match-current': 'editor.findMatchBackground',
  'line': 'editor.lineHighlightBackground',
}

/** Where a theme keeps its accent, most telling first: the activity bar
 *  badge is the brand colour in every bundled theme, where buttons can be
 *  grey (One Dark Pro). */
const ACCENT_KEYS = [
  'activityBarBadge.background', 'progressBar.background', 'focusBorder', 'button.background', 'textLink.foreground',
]
/** Below this spread between the RGB channels a colour reads as grey. */
const MIN_ACCENT_SPREAD = 0x28

/** VS Code's own editor grounds, when a theme leaves `editor.background` out. */
const DEFAULT_GROUND: Record<ThemeMode, string> = { dark: '#1e1e1e', light: '#ffffff' }

const MAX_NAME_LENGTH = 80
const SIMPLE_SELECTOR = /^[\w.-]+$/

interface Rule {
  selectors: string[]
  /** null when the rule only sets a font style. */
  foreground: string | null
  /** null when the rule sets no font style. */
  fontStyle: string | null
}

type Json = Record<string, unknown>

const asObject = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})

/** How well a TextMate selector matches a scope: the number of dotted
 *  segments matched (0 for none). A descendant selector (`source.js
 *  keyword`) is judged by its last part; anything fancier never matches. */
export function scopeMatch(selector: string, scope: string): number {
  const parts = selector.trim().split(/\s+/)
  const last = parts[parts.length - 1] ?? ''
  if (!SIMPLE_SELECTOR.test(last)) return 0
  if (scope === last || scope.startsWith(`${last}.`)) return last.split('.').length
  return 0
}

/** A CSS hex colour (#rgb, #rgba, #rrggbb, #rrggbbaa) as opaque `#rrggbb`,
 *  its alpha blended over `ground`; null for anything else. */
export function blendOver(colour: unknown, ground: string): string | null {
  if (typeof colour !== 'string') return null
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(colour.trim())
  if (!m) return null
  let hex = m[1].toLowerCase()
  if (hex.length <= 4) hex = [...hex].map((c) => c + c).join('')
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const alpha = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
  const g = rgbOf(ground)
  return '#' + rgb.map((c, i) => Math.round(c * alpha + g[i] * (1 - alpha)).toString(16).padStart(2, '0')).join('')
}

function rgbOf(hex: string): number[] {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0)
}

function isColourful(hex: string): boolean {
  const rgb = rgbOf(hex)
  return Math.max(...rgb) - Math.min(...rgb) >= MIN_ACCENT_SPREAD
}

function accentOf(colors: Json, ground: string): string | null {
  for (const key of ACCENT_KEYS) {
    const hex = blendOver(colors[key], ground)
    if (hex && isColourful(hex)) return hex
  }
  return null
}

function isLightColour(hex: string): boolean {
  const [r, g, b] = rgbOf(hex)
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.5
}

/** The background decides; `type` only when there is none. VS Code itself
 *  takes the mode from the extension's `uiTheme`, so a file's `type` can be
 *  wrong unnoticed (Tokyo Night Light 1.1.2 says "dark"). */
function modeOfTheme(type: unknown, background: string | null): ThemeMode {
  if (background) return isLightColour(background) ? 'light' : 'dark'
  if (type === 'light' || type === 'hcLight') return 'light'
  return 'dark'
}

/** `tokenColors` as rules with a scope and an opaque foreground and/or a
 *  font style. The theme-wide rule (no scope) is the editor's text, not a
 *  role. */
function readRules(tokenColors: unknown, ground: string): Rule[] {
  if (!Array.isArray(tokenColors)) return []
  return tokenColors.flatMap((raw): Rule[] => {
    const rule = asObject(raw)
    const settings = asObject(rule.settings)
    const foreground = blendOver(settings.foreground, ground)
    const fontStyle = typeof settings.fontStyle === 'string' ? normalizeFontStyle(settings.fontStyle) : null
    const scope = rule.scope
    const list = typeof scope === 'string' ? scope.split(',') : Array.isArray(scope) ? scope : []
    const selectors = list.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean)
    return (foreground || fontStyle !== null) && selectors.length ? [{ selectors, foreground, fontStyle }] : []
  })
}

/** What a token of `scope` gets for one setting: among the rules that set
 *  it, the most specific match wins, and a later rule wins a tie (VS
 *  Code's order). Colour and font style are resolved apart, as VS Code
 *  does. */
function settingFor(
  rules: Rule[], scope: string, pick: (r: Rule) => string | null, plainOnly = false,
): string | null {
  let best = 0
  let value: string | null = null
  for (const rule of rules) {
    const v = pick(rule)
    if (v === null) continue
    for (const sel of rule.selectors) {
      if (plainOnly && /\s/.test(sel)) continue
      const score = scopeMatch(sel, scope)
      if (score > 0 && score >= best) {
        best = score
        value = v
      }
    }
  }
  return value
}

const colourFor = (rules: Rule[], scope: string): string | null => settingFor(rules, scope, (r) => r.foreground)
/** Styles only from plain selectors: themes style a role in one context
 *  (`markup.underline punctuation`, `heading.1.markdown entity.name`) far
 *  more often than they colour it there. */
const styleFor = (rules: Rule[], scope: string): string | null => settingFor(rules, scope, (r) => r.fontStyle, true)

/** A semantic token's style: `fontStyle`, or the italic/bold/underline flags. */
function semanticStyle(semantic: Json, role: SynRole): string | null {
  for (const key of SEMANTIC_KEYS[role] ?? []) {
    const v = asObject(semantic[key])
    if (typeof v.fontStyle === 'string') return normalizeFontStyle(v.fontStyle)
    const flags = (['italic', 'bold', 'underline', 'strikethrough'] as const).filter((f) => v[f] === true)
    if (flags.length) return normalizeFontStyle(flags.join(' '))
  }
  return null
}

function semanticColour(semantic: Json, role: SynRole, ground: string): string | null {
  for (const key of SEMANTIC_KEYS[role] ?? []) {
    const v = semantic[key]
    const hex = blendOver(typeof v === 'string' ? v : asObject(v).foreground, ground)
    if (hex) return hex
  }
  return null
}

function themeName(raw: unknown): string {
  return typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, MAX_NAME_LENGTH) : 'VS Code theme'
}

/** A parsed VS Code theme as NovaPad editor colours. Malformed parts are
 *  skipped, never thrown on. */
export function themeToEditorColours(theme: unknown): ImportedTheme {
  const t = asObject(theme)
  const colors = asObject(t.colors)
  const declaredGround = blendOver(colors['editor.background'], '#000000')
  const mode = modeOfTheme(t.type, declaredGround)
  const ground = declaredGround ?? DEFAULT_GROUND[mode]
  const rules = readRules(t.tokenColors, ground)
  const semantic = asObject(t.semanticTokenColors)

  const overrides: Partial<Record<EditorRole, string>> = {}
  const styles: Partial<Record<SynRole, string>> = {}
  for (const role of Object.keys(SYN_PROBES) as SynRole[]) {
    const fromRules = SYN_PROBES[role].reduce<string | null>((found, scope) => found ?? colourFor(rules, scope), null)
    const hex = fromRules ?? semanticColour(semantic, role, ground)
    if (hex) overrides[role] = hex
    const style = SYN_PROBES[role].reduce<string | null>((found, scope) => found ?? styleFor(rules, scope), null)
      ?? semanticStyle(semantic, role)
    if (style !== null) styles[role] = style
  }
  if (!overrides.punctuation) {
    const fg = blendOver(colors['editor.foreground'], ground)
    if (fg) overrides.punctuation = fg
  }
  for (const [role, key] of Object.entries(MARK_KEYS) as [MarkRole, string][]) {
    const hex = blendOver(colors[key], ground)
    if (hex) overrides[role] = hex
  }
  return { name: themeName(t.name), mode, background: declaredGround, accent: accentOf(colors, ground), overrides, styles }
}
