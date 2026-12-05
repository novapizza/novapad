import { test, expect, seedBuffer, IS_MAC } from './fixtures'

/**
 * Shortcut labels use the platform modifier (⌘ on macOS, Ctrl elsewhere) in the top bar's search
 * field, toolbar tooltips (TooltipLayer, `data-tip`) and the custom MenuBar. Starts on the Welcome
 * screen (which since the Nova restyle shows buttons without key hints), then seeds a buffer.
 * macOS writes keys as symbols ("⌘E"), Windows and Linux as "Ctrl+E".
 */
test.use({ app: { seedBuffer: false } })

const expectedMod = IS_MAC ? '⌘' : 'Ctrl'
const wrongMod = IS_MAC ? 'Ctrl' : '⌘'

test('shortcut labels use the platform modifier', async ({ electronApp, page }) => {
  await test.step('top bar search field key cap (on the Welcome screen)', async () => {
    await expect(page.getByTestId('welcome-screen')).toBeVisible()
    const keyCap = page.getByTestId('command-bar').locator('kbd')
    await expect(keyCap).toHaveText(IS_MAC ? '⌘E' : 'Ctrl+E')
  })

  await seedBuffer(electronApp, page)
  const toolbar = page.getByTestId('toolbar')

  for (const [name, label] of [['Save', 'Save'], ['Find', 'Find…']]) {
    await test.step(`toolbar ${name} tooltip`, async () => {
      await toolbar.getByRole('button', { name: label, exact: true }).hover()
      const tip = page.getByRole('tooltip').filter({ hasText: new RegExp(`^${name} \\(`) })
      await expect(tip).toBeVisible()
      await expect(tip).toContainText(expectedMod)
      await expect(tip).not.toContainText(wrongMod)
      await page.locator('.monaco-editor .view-lines').hover() // leaving the button hides it
      await expect(tip).toHaveCount(0)
    })
  }

  await test.step('MenuBar dropdown shortcuts (Win/Linux only; native menu on macOS)', async () => {
    if (IS_MAC) return
    await page.getByTestId('menubar').getByRole('button', { name: 'File', exact: true }).click()
    await expect(page.getByRole('menuitem', { name: /^New file/ })).toContainText(`${expectedMod}+N`)
    await page.keyboard.press('Escape')
  })
})
