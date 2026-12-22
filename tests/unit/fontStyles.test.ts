import { describe, expect, test } from 'vitest'
import type { ThemePicks } from '../../src/renderer/src/lib/theme-colors'
import { BUNDLED_PRESETS } from '../../src/renderer/src/utils/bundledThemes'
import {
  cleanVscodeColours, cleanEditorColours, editorColoursCss, normalizeFontStyle, stylesFor, type ModeColours,
} from '../../src/renderer/src/utils/themes'

const NO_PICKS: ThemePicks = { accent: null, darkBase: null, lightBase: null }
const PLAIN: ModeColours = { preset: 'novapad', overrides: {} }

describe('normalizeFontStyle', () => {
  test('keeps the flags it knows, in a fixed order', () => {
    expect(normalizeFontStyle('Bold  italic')).toBe('italic bold')
    expect(normalizeFontStyle('underline wavy')).toBe('underline')
    expect(normalizeFontStyle('')).toBe('')
    expect(normalizeFontStyle('regular')).toBe('')
  })
})

describe('font styles of a mode', () => {
  test('an import keeps its own; a bundled theme has the preset\'s; NovaPad has none', () => {
    expect(stylesFor('dark', { preset: 'novapad', overrides: { keyword: '#ff0088' }, styles: { comment: 'italic' } }))
      .toEqual({ comment: 'italic' })
    expect(stylesFor('dark', { preset: 'one-dark-pro', overrides: {} })).toEqual({ comment: 'italic' })
    expect(stylesFor('light', { preset: 'github-light', overrides: {} })).toEqual({})
    expect(stylesFor('dark', PLAIN)).toBeNull()
  })

  test('are written as --syn-style-* for every role, plain ones as normal', () => {
    const css = editorColoursCss({
      dark: { preset: 'novapad', overrides: { keyword: '#ff0088' }, styles: { comment: 'italic', keyword: 'italic bold' } },
      light: PLAIN,
    }, NO_PICKS)
    expect(css).toContain('--syn-style-comment: italic;')
    expect(css).toContain('--syn-style-keyword: italic bold;')
    expect(css).toContain('--syn-style-string: normal;')
    expect(css).not.toMatch(/:root:not\(\.dark\)[^}]*--syn-style/)
  })

  test('NovaPad colours write no font styles, so its defaults apply', () => {
    expect(editorColoursCss({ dark: { preset: 'dracula', overrides: {} }, light: PLAIN }, NO_PICKS)).not.toContain('--syn-style')
  })

  test('saved styles are cleaned: unknown roles and flags dropped', () => {
    const out = cleanVscodeColours({
      dark: { preset: 'novapad', overrides: { keyword: '#ff0088' }, styles: { comment: 'ITALIC wavy', bogus: 'bold', keyword: 7 } },
    })
    expect(out.dark.styles).toEqual({ comment: 'italic' })
    expect(cleanEditorColours({ dark: { preset: 'novapad', overrides: {} } }).dark.styles).toBeUndefined()
  })
})

test('every bundled VS Code theme states its font styles, in the clean form', () => {
  for (const p of [...BUNDLED_PRESETS.dark, ...BUNDLED_PRESETS.light]) {
    expect(p.styles, p.id).toBeDefined()
    for (const v of Object.values(p.styles ?? {})) expect(normalizeFontStyle(v), p.id).toBe(v)
  }
})
