import { describe, expect, test } from 'vitest'
import { contrast, DEFAULTS, type ThemePicks } from '../../src/renderer/src/lib/theme-colors'
import { cleanEditorColours, contentFor, editorBackground, editorColoursCss, synFor } from '../../src/renderer/src/utils/themes'
import { themeToEditorColours } from '../../src/renderer/src/utils/vscodeTheme'

const NO_PICKS: ThemePicks = { accent: null, lightBase: null, darkBase: null }

describe('editor background role', () => {
  test('an override is the editor fill the text styles are held to', () => {
    expect(contentFor('dark', NO_PICKS, { preset: 'novapad', overrides: { background: '#011627' } })).toBe('#011627')
    expect(contentFor('dark', NO_PICKS)).toBe(DEFAULTS.dark.toolbar)
    const syn = synFor('dark', { preset: 'novapad', overrides: { background: '#011627', comment: '#011627' } }, NO_PICKS)
    expect(contrast(syn.comment, '#011627')).toBeGreaterThanOrEqual(4.5)
  })

  test('is written as --color-editor and re-clamps the text styles', () => {
    const css = editorColoursCss({ dark: { preset: 'novapad', overrides: { background: '#011627' } }, light: { preset: 'novapad', overrides: {} } }, NO_PICKS)
    expect(css).toContain('--color-editor: #011627;')
    expect(css).toContain('--color-syn-keyword:')
    expect(css).not.toContain(':root:not(.dark)')
  })

  test('survives cleaning a saved config', () => {
    expect(cleanEditorColours({ dark: { preset: 'novapad', overrides: { background: '#011627' } } }).dark.overrides.background).toBe('#011627')
  })

  test('editorBackground keeps the text readable: its lightness moves off the mode\'s text colour', () => {
    expect(editorBackground('#011627', 'dark')).toBe('#011627') // already readable: unchanged
    const fixed = editorBackground('#d0d0d0', 'dark')
    expect(contrast(DEFAULTS.dark.fg, fixed)).toBeGreaterThanOrEqual(4.5)
  })

  test('an imported theme sets the editor background exactly', () => {
    const r = themeToEditorColours({ type: 'dark', colors: { 'editor.background': '#011627' } })
    expect(r.overrides.background).toBe('#011627')
  })
})
