import { test, expect, sendIPC } from './fixtures'

/**
 * Settings as a page (design/STYLEGUIDE.md › Settings): the top bar gear toggles it, and the
 * native `menu:settings-open` / `menu:shortcuts-open` IPCs open it (what Cmd/Ctrl+, and
 * Settings ▸ Keyboard Shortcuts dispatch; page.keyboard cannot reach native accelerators).
 * It replaces everything under the top bar and never becomes a tab.
 */

test('Settings page opens from the gear, adds no tab, closes, and deep-links to Keyboard', async ({
  electronApp,
  page,
}) => {
  const settings = page.getByTestId('settings-tab')
  const gear = page.getByTestId('settings-menu-trigger')
  const tabs = page.locator('[data-tab-id]')
  const category = (id: string) => page.getByTestId(`settings-category-${id}`)

  await test.step('the gear opens the Settings page and shows its on state', async () => {
    await expect(tabs).toHaveCount(1)
    await gear.click()
    await expect(settings).toBeVisible()
    await expect(gear).toHaveAttribute('aria-label', 'Close Settings')
    await expect(page.getByTestId('tabbar')).toBeHidden()
  })

  await test.step('it never becomes a tab', async () => {
    await expect(page.locator('[data-tab-kind="settings"]')).toHaveCount(0)
    await expect(tabs).toHaveCount(1)
  })

  await test.step('the gear closes it again and the editor comes back', async () => {
    await gear.click()
    await expect(settings).toHaveCount(0)
    await expect(gear).toHaveAttribute('aria-label', 'Settings')
    await expect(page.locator('.monaco-editor textarea').first()).toBeAttached()
    await expect(page.getByTestId('tabbar')).toBeVisible()
  })

  await test.step("'menu:settings-open' IPC opens it; a second one does not open another", async () => {
    await sendIPC(electronApp, 'menu:settings-open')
    await expect(settings).toBeVisible()
    await sendIPC(electronApp, 'menu:settings-open')
    await expect(settings).toHaveCount(1)
  })

  await test.step('Escape closes it', async () => {
    await page.keyboard.press('Escape')
    await expect(settings).toHaveCount(0)
  })

  await test.step("'menu:shortcuts-open' IPC opens it at the Keyboard section", async () => {
    await sendIPC(electronApp, 'menu:settings-open')
    await category('general').click()
    await expect(category('keyboard')).not.toHaveAttribute('aria-current', 'true')
    await sendIPC(electronApp, 'menu:shortcuts-open')
    await expect(category('keyboard')).toHaveAttribute('aria-current', 'true')
    await expect(page.locator('#settings-keyboard')).toBeInViewport()
    await expect(settings).toHaveCount(1)
    await expect(tabs).toHaveCount(1)
  })
})
