import { describe, expect, test } from 'vitest'
import { blendOver, scopeMatch, themeToEditorColours } from '../../src/renderer/src/utils/vscodeTheme'

// Trimmed copies of real VS Code themes: only the rules the mapping reads.
const DRACULA = {
  name: 'Dracula',
  type: 'dark',
  colors: {
    'editor.background': '#282a36',
    'editor.foreground': '#f8f8f2',
    'editor.selectionBackground': '#44475a',
    'editor.findMatchBackground': '#ffb86c80',
    'editor.findMatchHighlightBackground': '#ffffff40',
    'editor.lineHighlightBackground': '#44475a75'
  },
  tokenColors: [
    { scope: 'comment', settings: { foreground: '#6272a4' } },
    { scope: ['string', 'string.quoted'], settings: { foreground: '#f1fa8c' } },
    { scope: 'constant.numeric', settings: { foreground: '#bd93f9' } },
    { scope: 'constant.language', settings: { foreground: '#bd93f9' } },
    { scope: 'keyword', settings: { foreground: '#ff79c6' } },
    { scope: 'storage.type', settings: { foreground: '#8be9fd', fontStyle: 'italic' } },
    { scope: 'entity.name.function, support.function', settings: { foreground: '#50fa7b' } },
    { scope: 'punctuation', settings: { foreground: '#f8f8f2' } }
  ]
}

const GITHUB_LIGHT = {
  name: 'GitHub Light',
  type: 'light',
  colors: { 'editor.background': '#ffffff', 'editor.foreground': '#24292e', 'editor.selectionBackground': '#0366d625' },
  tokenColors: [
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#6a737d' } },
    { scope: ['constant', 'entity.name.constant'], settings: { foreground: '#005cc5' } },
    { scope: ['entity', 'entity.name'], settings: { foreground: '#6f42c1' } },
    { scope: 'keyword', settings: { foreground: '#d73a49' } },
    { scope: 'storage', settings: { foreground: '#d73a49' } },
    { scope: 'string', settings: { foreground: '#032f62' } }
  ]
}

describe('scopeMatch', () => {
  test('matches a selector that is a dotted prefix of the scope', () => {
    expect(scopeMatch('keyword', 'keyword.control')).toBe(1)
    expect(scopeMatch('keyword.control', 'keyword.control')).toBe(2)
  })

  test('does not match a partial segment or a longer selector', () => {
    expect(scopeMatch('key', 'keyword.control')).toBe(0)
    expect(scopeMatch('keyword.control.flow', 'keyword.control')).toBe(0)
  })

  test('uses the last segment of a descendant selector', () => {
    expect(scopeMatch('source.js keyword', 'keyword.control')).toBe(1)
  })
})

describe('blendOver', () => {
  test('keeps an opaque colour', () => {
    expect(blendOver('#44475A', '#282a36')).toBe('#44475a')
  })

  test('blends a translucent colour over the ground', () => {
    expect(blendOver('#ffffff80', '#000000')).toBe('#808080')
  })

  test('expands short forms', () => {
    expect(blendOver('#fff', '#000000')).toBe('#ffffff')
    expect(blendOver('#f008', '#000000')).toBe('#880000')
  })

  test('returns null for anything that is not a hex colour', () => {
    expect(blendOver('red', '#000000')).toBeNull()
    expect(blendOver(42, '#000000')).toBeNull()
  })
})

describe('themeToEditorColours', () => {
  test('maps a dark theme to the dark mode with its text styles and marks', () => {
    const r = themeToEditorColours(DRACULA)
    expect(r.mode).toBe('dark')
    expect(r.name).toBe('Dracula')
    expect(r.overrides).toMatchObject({
      keyword: '#ff79c6',
      string: '#f1fa8c',
      number: '#bd93f9',
      literal: '#bd93f9',
      comment: '#6272a4',
      type: '#8be9fd',
      function: '#50fa7b',
      punctuation: '#f8f8f2',
      selection: '#44475a'
    })
    expect(r.overrides['find-match-current']).toMatch(/^#[0-9a-f]{6}$/)
    expect(r.overrides.bookmark).toBeUndefined()
  })

  test('maps a light theme, falling back to broader selectors', () => {
    const r = themeToEditorColours(GITHUB_LIGHT)
    expect(r.mode).toBe('light')
    expect(r.overrides.keyword).toBe('#d73a49')
    expect(r.overrides.number).toBe('#005cc5') // from `constant`
    expect(r.overrides.function).toBe('#6f42c1') // from `entity.name`
    expect(r.overrides.type).toBe('#6f42c1') // `entity.name.type` beats `storage`
    expect(r.overrides.punctuation).toBe('#24292e') // editor.foreground
  })

  test('a later rule wins over an equally specific earlier one', () => {
    const r = themeToEditorColours({
      type: 'dark',
      tokenColors: [
        { scope: 'keyword', settings: { foreground: '#111111' } },
        { scope: 'keyword', settings: { foreground: '#222222' } }
      ]
    })
    expect(r.overrides.keyword).toBe('#222222')
  })

  test('trusts the background over a wrong type (Tokyo Night Light says "dark")', () => {
    expect(themeToEditorColours({ type: 'dark', colors: { 'editor.background': '#e6e7ed' } }).mode).toBe('light')
    expect(themeToEditorColours({ type: 'light', colors: { 'editor.background': '#1e1e1e' } }).mode).toBe('dark')
  })

  test('reads the mode from the background when the type is missing or high contrast', () => {
    expect(themeToEditorColours({ colors: { 'editor.background': '#fafafa' } }).mode).toBe('light')
    expect(themeToEditorColours({ type: 'hc', colors: { 'editor.background': '#000000' } }).mode).toBe('dark')
    expect(themeToEditorColours({ type: 'hcLight' }).mode).toBe('light')
    expect(themeToEditorColours({}).mode).toBe('dark')
  })

  test('falls back to semantic token colours', () => {
    const r = themeToEditorColours({ type: 'dark', semanticTokenColors: { function: '#abcdef', type: { foreground: '#123456' } } })
    expect(r.overrides.function).toBe('#abcdef')
    expect(r.overrides.type).toBe('#123456')
  })

  test('ignores malformed rules and colours instead of throwing', () => {
    const r = themeToEditorColours({
      type: 'dark',
      colors: { 'editor.selectionBackground': 'not-a-colour' },
      tokenColors: [null, { scope: 7 }, { settings: { foreground: '#ffffff' } }, { scope: 'string', settings: { foreground: 'blue' } }]
    })
    expect(r.overrides).toEqual({})
    expect(themeToEditorColours(null).overrides).toEqual({})
  })

  test('returns the editor background, opaque, or null when the theme has none', () => {
    expect(themeToEditorColours(DRACULA).background).toBe('#282a36')
    expect(themeToEditorColours({ colors: { 'editor.background': '#FFFFFF80' } }).background).toBe('#808080')
    expect(themeToEditorColours({ type: 'dark' }).background).toBeNull()
  })

  test('takes the accent from the badge colour first, skipping greys', () => {
    expect(themeToEditorColours({ colors: { 'activityBarBadge.background': '#4D78CC', 'button.background': '#404754' } }).accent).toBe('#4d78cc')
    // One Dark Pro's button is grey: the next coloured key wins.
    expect(themeToEditorColours({ colors: { 'button.background': '#404754', 'textLink.foreground': '#61afef' } }).accent).toBe('#61afef')
    expect(themeToEditorColours({ colors: { 'focusBorder': '#3e4452' } }).accent).toBeNull()
    expect(themeToEditorColours(DRACULA).accent).toBeNull()
  })

  test('the theme-wide rule (no scope) is not a role colour', () => {
    const r = themeToEditorColours({ type: 'dark', tokenColors: [{ settings: { foreground: '#eeeeee' } }] })
    expect(r.overrides.keyword).toBeUndefined()
  })
})

describe('themeToEditorColours › font styles', () => {
  test('takes each role\'s font style from the most specific rule that sets one, colour or not', () => {
    const t = themeToEditorColours({
      colors: { 'editor.background': '#1e1e2e' },
      tokenColors: [
        { scope: 'comment', settings: { foreground: '#6c7086', fontStyle: 'italic' } },
        { scope: 'keyword', settings: { foreground: '#cba6f7' } },
        { scope: 'keyword.control', settings: { fontStyle: 'bold italic' } }, // style only, no colour
        { scope: 'entity.name.type', settings: { foreground: '#f9e2af', fontStyle: '' } }, // explicitly none
        { scope: 'string', settings: { foreground: '#a6e3a1', fontStyle: 'underline wavy' } },
      ],
    })
    expect(t.styles).toEqual({ comment: 'italic', keyword: 'italic bold', type: '', string: 'underline' })
    expect(t.overrides.keyword).toBe('#cba6f7')
  })

  test('a style set only in a context (descendant selector) is not the role\'s style', () => {
    const t = themeToEditorColours({
      tokenColors: [
        { scope: 'punctuation', settings: { foreground: '#9abdf5' } },
        { scope: 'markup.underline punctuation', settings: { fontStyle: 'underline' } },
        { scope: ['heading.1.markdown entity.name'], settings: { fontStyle: 'bold' } },
      ],
    })
    expect(t.styles).toEqual({})
  })

  test('falls back to semantic token styles', () => {
    const t = themeToEditorColours({
      semanticTokenColors: { function: { foreground: '#89b4fa', bold: true }, comment: { italic: true } },
    })
    expect(t.styles).toEqual({ function: 'bold', comment: 'italic' })
  })

  test('a theme with no font styles gives none', () => {
    expect(themeToEditorColours({ tokenColors: [{ scope: 'comment', settings: { foreground: '#888888' } }] }).styles).toEqual({})
  })
})
