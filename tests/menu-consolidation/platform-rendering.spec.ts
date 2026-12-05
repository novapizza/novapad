import { test, expect, IS_MAC } from '../fixtures'

/**
 * Platform shell (specs/menu-consolidation.md suite 1): every platform gets the Nova top bar
 * (data-testid "quickstrip") with Back/Forward, theme and Settings. macOS keeps the native menu
 * and has no MenuBar; Windows/Linux draw their menus inside the top bar (data-testid "menubar").
 * The old top-bar sidebar toggle moved to the toolbar's File browser button.
 */
test.use({ app: { seedBuffer: false } })

test('renders the platform-appropriate title row', async ({ electronApp, page }) => {
  const topBar = page.getByTestId('quickstrip')

  await test.step('top bar with Back, Forward, theme and Settings on every platform', async () => {
    await expect(topBar).toBeVisible()
    for (const id of ['nav-back', 'nav-forward', 'theme-toggle', 'settings-menu-trigger']) {
      await expect(topBar.getByTestId(id)).toBeVisible()
    }
    await expect(page.getByTestId('quickstrip-sidebar')).toHaveCount(0)
  })

  await test.step(IS_MAC ? 'macOS: no MenuBar' : 'Win/Linux: MenuBar inside the top bar', async () => {
    if (IS_MAC) {
      await expect(page.getByTestId('menubar')).toHaveCount(0)
    } else {
      await expect(topBar.getByTestId('menubar')).toBeVisible()
    }
  })

  await test.step('autoHideMenuBar is off (Alt must not toggle the native bar)', async () => {
    const autoHide = await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.autoHideMenuBar)
    expect(autoHide).toBe(false)
  })
})
