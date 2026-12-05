import fs from 'fs'
import path from 'path'
import { test, expect, sendIPC } from './fixtures'

/**
 * Settings preferences take effect and persist: Editor ▸ Show minimap toggles Monaco's minimap;
 * Appearance ▸ Choose theme switches the `html.dark` class and is saved to config.json; Editor
 * colours ▸ Paper (a whole-app theme before the Nova restyle, now a light editor-colour preset)
 * is saved per mode. (Tab-bar filler double-click is covered by
 * tab-dblclick-and-json-beautify.spec.ts.)
 */

test('Settings: minimap preference and theme persisted to config.json', async ({ electronApp, page, userDataDir }) => {
  const configPath = path.join(userDataDir, 'config', 'config.json')
  const readConfig = (): Record<string, unknown> | null => {
    try {
      return JSON.parse(fs.readFileSync(configPath, 'utf8'))
    } catch {
      return null
    }
  }
  const settings = page.getByTestId('settings-tab')

  await expect(page.locator('.monaco-editor .minimap')).not.toBeVisible() // off by default
  await sendIPC(electronApp, 'menu:settings-open')
  await expect(settings).toBeVisible()

  await test.step('Editor ▸ Show minimap turns on the Monaco minimap', async () => {
    await page.getByTestId('settings-category-editor').click()
    const toggle = settings.getByRole('switch', { name: 'Show minimap' })
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape') // back to the editor
    await expect(settings).toHaveCount(0)
    await expect(page.locator('.monaco-editor .minimap')).toBeVisible()
    await expect.poll(() => readConfig()?.showMinimap).toBe(true)
  })

  await test.step('Appearance ▸ Choose theme: Light drops html.dark and is written to config.json', async () => {
    await sendIPC(electronApp, 'menu:settings-open')
    await page.getByTestId('settings-category-appearance').click()
    await expect(page.locator('html')).toHaveClass(/\bdark\b/)
    // "Choose theme" shows once the top bar's theme button is hidden.
    await settings.getByRole('switch', { name: 'Show theme button' }).click()
    await expect(page.getByTestId('theme-toggle')).toHaveCount(0)
    await settings.getByRole('button', { name: 'Light', exact: true }).click()
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
    await expect.poll(() => readConfig()?.theme).toBe('light')
  })

  await test.step('Editor colours ▸ Paper is saved as the light preset', async () => {
    await page.getByTestId('settings-category-editor-colours').click()
    const paper = settings.getByRole('radiogroup', { name: 'Choose light editor colours' }).getByRole('radio', { name: 'Paper' })
    await paper.click()
    await expect(paper).toHaveAttribute('aria-checked', 'true')
    await expect
      .poll(() => (readConfig()?.editorColours as { light?: { preset?: string } } | undefined)?.light?.preset)
      .toBe('paper')
  })
})
