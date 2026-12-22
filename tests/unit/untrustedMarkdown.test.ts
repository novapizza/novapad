import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import { describe, expect, it } from 'vitest'
import { UNTRUSTED_COMPONENTS } from '../../src/renderer/src/components/AiAssistant/untrustedMarkdown'

const render = (md: string): string =>
  renderToStaticMarkup(createElement(ReactMarkdown, { components: UNTRUSTED_COMPONENTS }, md))

describe('markdown from the model', () => {
  it('shows where a labelled link goes', () => {
    expect(render('[**Setup** docs](https://evil.test/?d=secret)')).toContain('(https://evil.test/?d=secret)')
  })

  it('does not repeat an address that is already the label', () => {
    expect(render('<https://example.com/a>').match(/example\.com/g)).toHaveLength(2)
  })

  it('never loads an image, only shows its alt text', () => {
    const html = render('![logo](//evil.test/x?d=secret)')
    expect(html).toContain('logo')
    expect(html).not.toMatch(/<img|evil\.test/)
  })
})
