import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { THEME_CHROME } from '../../src/shared/themeChrome'

// Nova › Window chrome: the main process's copy of the window colours must
// match the roles in tailwind.css.
const css = readFileSync(join(__dirname, '../../src/renderer/src/styles/tailwind.css'), 'utf8')
const block = (selector: string): string => {
  const start = css.indexOf(`${selector} {`)
  return css.slice(start, css.indexOf('\n}', start))
}
const role = (selector: string, name: string): string | undefined =>
  block(selector).match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1]?.toLowerCase()

describe('THEME_CHROME', () => {
  for (const [mode, selector] of [['light', ':root'], ['dark', '.dark']] as const) {
    it(`matches tailwind.css in ${mode} mode`, () => {
      expect(role(selector, 'background')).toBe(THEME_CHROME[mode].background)
      expect(role(selector, 'toolbar')).toBe(THEME_CHROME[mode].toolbar)
      expect(role(selector, 'fg-secondary')).toBe(THEME_CHROME[mode].fgSecondary)
    })
  }
})
