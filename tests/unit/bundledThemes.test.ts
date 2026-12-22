import { describe, expect, test } from 'vitest'
import { clampBase, contrast, DEFAULTS, type ThemePicks } from '../../src/renderer/src/lib/theme-colors'
import { BUNDLED_PRESETS } from '../../src/renderer/src/utils/bundledThemes'
import {
  EDITOR_PRESETS, SYN_ROLES, VSCODE_COLOURS_DEFAULT, cleanEditorColours, cleanVscodeColours, presetsFor, windowPicks, contentFor, editorBackground, editorColoursCss, synFor, type ThemeMode
} from '../../src/renderer/src/utils/themes'

const NO_PICKS: ThemePicks = { accent: null, lightBase: null, darkBase: null }
const HEX = /^#[0-9a-f]{6}$/
const MODES: ThemeMode[] = ['dark', 'light']
const cases = MODES.flatMap((mode) => BUNDLED_PRESETS[mode].map((p) => ({ mode, p })))

describe('bundled VS Code theme presets', () => {
  test('ids are unique across both modes (NovaPad is in both by design)', () => {
    const ids = MODES.flatMap((m) => EDITOR_PRESETS[m].map((p) => p.id)).filter((id) => id !== 'novapad')
    expect(new Set(ids).size).toBe(ids.length)
  })

  test.each(cases)('$p.name ($mode): every text style and its background are lowercase #rrggbb', ({ p }) => {
    for (const role of SYN_ROLES) expect(p.syn[role]).toMatch(HEX)
    for (const v of Object.values(p.marks ?? {})) expect(v).toMatch(HEX)
    expect(p.marks?.background).toMatch(HEX)
  })

  test.each(cases)('$p.name ($mode): sits in its mode and keeps NovaPad text readable', ({ mode, p }) => {
    const bg = p.marks!.background!
    expect(editorBackground(bg, mode)).toBe(bg) // no correction needed
    expect(contrast(DEFAULTS[mode].fg, bg)).toBeGreaterThanOrEqual(4.5)
  })

  test.each(cases)('$p.name ($mode): picking it sets the editor fill and readable text styles', ({ mode, p }) => {
    const colours = { preset: p.id, overrides: {} }
    expect(contentFor(mode, NO_PICKS, colours)).toBe(p.marks!.background)
    const syn = synFor(mode, colours, NO_PICKS)
    for (const role of SYN_ROLES) expect(contrast(syn[role], p.marks!.background!)).toBeGreaterThanOrEqual(4.5)
    const other: ThemeMode = mode === 'dark' ? 'light' : 'dark'
    const css = editorColoursCss({ [mode]: colours, [other]: { preset: 'novapad', overrides: {} } } as never, NO_PICKS)
    expect(css).toContain(`--color-editor: ${p.marks!.background};`)
  })

  test.each(cases)('$p.name ($mode): survives a saved config, and a user override beats it', ({ mode, p }) => {
    expect(cleanEditorColours({ [mode]: { preset: p.id } })[mode].preset).toBe(p.id)
    expect(contentFor(mode, NO_PICKS, { preset: p.id, overrides: { background: '#123456' } })).toBe('#123456')
  })

  test('a preset id saved under the other mode falls back to NovaPad', () => {
    expect(cleanEditorColours({ light: { preset: 'one-dark-pro' } }).light.preset).toBe('novapad')
  })
})

describe('theme source: NovaPad or VS Code theme', () => {
  const user: ThemePicks = { accent: '#ff0000', darkBase: '#202020', lightBase: null }

  test('NovaPad keeps the user\'s own Appearance picks in both modes', () => {
    expect(windowPicks('novapad', user, VSCODE_COLOURS_DEFAULT)).toEqual({ dark: user, light: user })
  })

  test('a VS Code theme sets each mode\'s base and accent from that mode\'s theme', () => {
    const picks = windowPicks('vscode', user, VSCODE_COLOURS_DEFAULT)
    expect(picks.dark.darkBase).toBe(clampBase('#282c34', 'dark')) // One Dark Pro
    expect(picks.light.lightBase).toBe(clampBase('#ffffff', 'light')) // GitHub Light
    expect(picks.dark.accent).toBe('#4d78cc') // One Dark Pro's badge blue
    expect(picks.light.accent).toBe('#0969da') // GitHub Light's blue
  })

  test('an imported theme without a background or accent leaves those at the default', () => {
    const colours = { ...VSCODE_COLOURS_DEFAULT, dark: { preset: 'novapad' as const, overrides: { keyword: '#ff0088' }, name: 'X' } }
    const picks = windowPicks('vscode', user, colours)
    expect(picks.dark.darkBase).toBeNull()
    expect(picks.dark.accent).toBeNull()
  })

  test.each(cases)('$p.name ($mode): has a coloured accent', ({ p }) => {
    expect(p.accent).toMatch(HEX)
  })

  test('each source lists only its own presets', () => {
    expect(presetsFor('novapad', 'dark').map((p) => p.id)).toEqual(['novapad', 'dracula'])
    expect(presetsFor('novapad', 'light').map((p) => p.id)).toEqual(['novapad', 'paper', 'solarized-light'])
    expect(presetsFor('vscode', 'dark').map((p) => p.id)).toEqual(BUNDLED_PRESETS.dark.map((p) => p.id))
  })

  test('saved VS Code colours keep a bundled preset or an import, else fall back to the defaults', () => {
    expect(cleanVscodeColours(null)).toEqual(VSCODE_COLOURS_DEFAULT)
    expect(cleanVscodeColours({ dark: { preset: 'nord' } }).dark.preset).toBe('nord')
    expect(cleanVscodeColours({ dark: { preset: 'dracula' } }).dark.preset).toBe('one-dark-pro')
    const imported = cleanVscodeColours({ dark: { preset: 'novapad', overrides: { keyword: '#ff0088' }, name: 'Night', accent: '#C792EA' } }).dark
    expect(imported).toEqual({ preset: 'novapad', overrides: { keyword: '#ff0088' }, name: 'Night', accent: '#c792ea' })
    expect(cleanVscodeColours({ dark: { preset: 'nord', accent: 'red' } }).dark.accent).toBeUndefined()
  })
})
