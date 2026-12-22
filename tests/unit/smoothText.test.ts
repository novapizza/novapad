import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { describe, expect, it } from 'vitest'
import { nextShownLength, splitMarkdown } from '../../src/renderer/src/utils/smoothText'

const html = (text: string): string =>
  renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], children: text })).replace(/\n/g, '')

describe('nextShownLength', () => {
  it('goes faster the further behind it is, and never past the end', () => {
    const text = 'a'.repeat(1000)
    expect(nextShownLength(text, 0, 32)).toBeGreaterThan(nextShownLength(text, 900, 32) - 900)
    expect(nextShownLength(text, 999, 32)).toBe(1000)
    expect(nextShownLength(text, 1000, 32)).toBe(1000)
  })

  it('shows a paragraph within a second, and all of it after a long pause', () => {
    const text = 'a'.repeat(400)
    let shown = 0
    for (let ms = 0; ms < 1000; ms += 32) shown = nextShownLength(text, shown, 32)
    expect(shown).toBe(400)
    expect(nextShownLength(text, 0, 60_000)).toBe(400)
  })

  it('keeps an emoji whole', () => {
    expect(nextShownLength('😀😀😀', 0, 1)).toBe(2)
  })
})

describe('splitMarkdown', () => {
  const samples = {
    paragraphs: 'One **two**\nthree\n\nFour\n\n\nFive\n',
    'a fence with blank lines': 'Before\n\n```js\na\n\nb\n```\n\nAfter',
    'a fence inside a list': '- item\n\n  ```\n  a\n\n  b\n  ```\n\nAfter',
    'loose and numbered lists': '1. one\n\n2. two\n\n   more of two\n\n- a\n- b\n\nAfter',
    'tables, headings and quotes': '# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n> quote\n\n> another\n\n---\n\nEnd',
    'a link defined at the end': 'See [the docs][d].\n\nMore.\n\n[d]: https://example.com',
    'inline fences': 'Use ```a``` here\n\nNext',
    empty: ''
  }
  for (const [name, text] of Object.entries(samples)) {
    it(`loses nothing and looks like the whole: ${name}`, () => {
      expect(splitMarkdown(text).join('')).toBe(text)
      expect(splitMarkdown(text).map(html).join('')).toBe(html(text))
    })
  }

  it('leaves finished blocks alone while the text grows', () => {
    const text = 'One\n\nTwo\n\n```\na\n\nb\n```\n\nThree'
    const settled = splitMarkdown(text.slice(0, -2)).slice(0, -1)
    expect(settled).toEqual(['One\n\n', 'Two\n\n', '```\na\n\nb\n```\n\n'])
    expect(splitMarkdown(text).slice(0, 3)).toEqual(settled)
  })
})
