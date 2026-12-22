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

  type Colours = Record<'dark' | 'light', { preset?: string; overrides?: Record<string, string>; name?: string }>
  const editorVar = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-editor').trim())
  const accentVar = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim())
  let novapadAccent = ''

  await test.step('Appearance ▸ Theme kind: VS Code theme draws the light VS Code theme (GitHub Light)', async () => {
    await page.getByTestId('settings-category-appearance').click()
    novapadAccent = await accentVar()
    await settings.getByRole('button', { name: 'VS Code theme', exact: true }).click()
    await expect.poll(() => readConfig()?.themeSource).toBe('vscode')
    await expect.poll(editorVar).toBe('#ffffff') // GitHub Light, the light default
    // The NovaPad accent and base rows are hidden: the theme sets them.
    await expect(settings.getByText('Choose accent')).toHaveCount(0)
  })

  await test.step('Editor colours ▸ Import VS Code theme makes it the dark theme and switches to dark', async () => {
    const themePath = path.join(userDataDir, 'night.json')
    fs.writeFileSync(themePath, `{
      // trimmed test theme
      "name": "Night Test", "type": "dark",
      "colors": { "editor.background": "#101010", "editor.selectionBackground": "#334455" },
      "tokenColors": [{ "scope": "keyword", "settings": { "foreground": "#ff0088" } },],
    }`)
    await electronApp.evaluate(({ dialog }, p) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as typeof dialog.showOpenDialog
    }, themePath)
    await page.getByTestId('settings-category-editor-colours').click()
    await settings.getByTestId('import-vscode-theme').click()
    await expect(page.getByText('Imported Night Test')).toBeVisible()
    await expect(page.locator('html')).toHaveClass(/\bdark\b/)
    await expect
      .poll(() => (readConfig()?.vscodeColours as Colours | undefined)?.dark)
      .toEqual({ preset: 'novapad', overrides: { background: '#101010', keyword: '#ff0088', selection: '#334455' }, name: 'Night Test', styles: {} })
    await expect.poll(editorVar).toBe('#101010')
    await expect(settings.getByRole('radiogroup', { name: 'Dark theme' }).getByRole('radio', { name: /Night Test$/ })).toBeVisible()
    // NovaPad's own choices wait untouched.
    expect((readConfig()?.editorColours as Colours).light.preset).toBe('paper')
  })

  await test.step('Editor colours ▸ a VS Code theme card (Nord) replaces the dark theme', async () => {
    const nord = settings.getByRole('radiogroup', { name: 'Dark theme' }).getByRole('radio', { name: /Nord$/ })
    await nord.click()
    await expect(nord).toHaveAttribute('aria-checked', 'true')
    await expect.poll(editorVar).toBe('#2e3440')
    await expect.poll(() => (readConfig()?.vscodeColours as Colours | undefined)?.dark?.preset).toBe('nord')
    // Buttons and selected items take Nord's frost blue, not NovaPad's purple.
    await expect.poll(accentVar).not.toBe(novapadAccent)
  })

  await test.step('Editor colours ▸ Browse Open VSX: search, open an extension, use one of its themes', async () => {
    // No network: main's two Open VSX handlers answer from fixtures.
    await electronApp.evaluate(({ ipcMain }) => {
      const ext = (name: string, displayName: string) =>
        ({ namespace: 'test', name, displayName, description: `${displayName} themes`, version: '1.0.0', downloads: 12345 })
      ipcMain.removeHandler('theme:openvsx-search')
      ipcMain.handle('theme:openvsx-search', (_e, query: string) => ({
        ok: true,
        value: { total: 2, offset: 0, items: query === 'dawn' ? [ext('dawn', 'Dawn Pack')] : [ext('dawn', 'Dawn Pack'), ext('dusk', 'Dusk Pack')] },
      }))
      ipcMain.removeHandler('theme:openvsx-themes')
      ipcMain.handle('theme:openvsx-themes', () => ({
        ok: true,
        value: {
          displayName: 'Dawn Pack',
          version: '1.0.0',
          themes: [{
            label: 'Dawn Test', uiTheme: 'vs',
            theme: { name: 'Dawn Test', colors: { 'editor.background': '#fdf6e3' }, tokenColors: [{ scope: 'keyword', settings: { foreground: '#859900', fontStyle: 'italic' } }] },
          }],
        },
      }))
    })
    await page.getByTestId('settings-category-appearance').click() // re-mount: search with the stubbed handler
    await page.getByTestId('settings-category-editor-colours').click()
    const browser = settings.getByTestId('openvsx-browser')
    await browser.getByRole('searchbox', { name: 'Search Open VSX themes' }).fill('dawn')
    const list = browser.getByRole('list', { name: 'Open VSX themes' })
    await expect(list.getByRole('listitem')).toHaveCount(1)
    await list.getByRole('button', { name: /Dawn Pack/ }).click()
    const dawn = browser.getByTestId('openvsx-themes').getByRole('radio', { name: /Dawn Test · light$/ })
    await dawn.click()
    await expect(dawn).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByText('Using Dawn Test')).toBeVisible()
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
    await expect.poll(() => (readConfig()?.vscodeColours as Colours | undefined)?.light?.name).toBe('Dawn Test')
    await expect.poll(editorVar).toBe('#fdf6e3')
    // Its font styles come along: italic keywords, every other role plain.
    const styleVar = (role: string) => page.evaluate((r) => getComputedStyle(document.documentElement).getPropertyValue(`--syn-style-${r}`).trim(), role)
    await expect.poll(() => styleVar('keyword')).toBe('italic')
    await expect.poll(() => styleVar('comment')).toBe('normal')
  })

  await test.step('Appearance ▸ Theme kind: back to NovaPad restores its own colours', async () => {
    await page.getByTestId('settings-category-appearance').click()
    await settings.getByRole('button', { name: 'NovaPad', exact: true }).click()
    await expect.poll(() => readConfig()?.themeSource).toBe('novapad')
    await expect(settings.getByText('Choose accent')).toBeVisible()
    await expect.poll(editorVar).not.toBe('#2e3440')
    await expect.poll(accentVar).toBe(novapadAccent)
    // The user's own Appearance picks were never written by the VS Code theme.
    const picks = await page.evaluate(() => JSON.parse(localStorage.getItem('novapad-theme-picks') ?? '{}'))
    expect(picks.darkBase ?? null).toBeNull()
  })
})
