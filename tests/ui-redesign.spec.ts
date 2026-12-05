import { test, expect, IS_MAC } from './fixtures'

/**
 * Nova chrome: the top bar's menus (Win/Linux), the File browser sidebar, StatusBar.
 * Shell presence (menubar/toolbar/statusbar visible, sidebar hidden, "Ln 1, Col 1") is in seed.spec.ts;
 * native toggle IPCs and theme toggling are in menu-consolidation/bidirectional-sync.spec.ts.
 */

test('MenuBar opens dropdowns and runs items', async ({ page }) => {
  test.skip(IS_MAC, 'MenuBar is not rendered on macOS (native menu)')
  const menubar = page.getByTestId('menubar')
  // Menu rows are Nova menus (Radix menuitems): label, then the key.
  const newFile = page.getByRole('menuitem', { name: /^New file/ })

  await test.step('shows File, Edit, Search, View', async () => {
    for (const name of ['File', 'Edit', 'Search', 'View']) {
      await expect(menubar.getByText(name, { exact: true })).toBeVisible()
    }
  })

  await test.step('File dropdown opens on click and lists items', async () => {
    await menubar.getByText('File', { exact: true }).click()
    await expect(newFile).toBeVisible()
    await expect(page.getByRole('menuitem', { name: /^Save\s*Ctrl/ })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: /^Close file/ })).toBeVisible()
  })

  await test.step('dropdown closes on outside click', async () => {
    await page.getByTestId('app').click({ position: { x: 400, y: 300 } })
    await expect(newFile).not.toBeVisible()
  })

  await test.step('File > New file creates a new tab', async () => {
    const tabs = page.locator('[data-tab-title]')
    const before = await tabs.count()
    await menubar.getByText('File', { exact: true }).click()
    await newFile.click()
    await expect(tabs).toHaveCount(before + 1)
  })
})

test('File browser sidebar opens, closes and resizes', async ({ page }) => {
  const sidebar = page.getByTestId('sidebar')
  // The toolbar's first button toggles the File browser (the top bar's sidebar button went).
  const explorerBtn = page.getByTestId('toolbar').getByRole('button', { name: 'File browser', exact: true })

  await test.step('toolbar File browser button opens the sidebar on the File browser panel', async () => {
    await expect(sidebar).not.toBeVisible()
    await explorerBtn.click()
    await expect(sidebar).toBeVisible()
    await expect(sidebar.getByRole('heading', { name: 'File browser', exact: true })).toBeVisible()
  })

  await test.step('a second click closes it', async () => {
    await explorerBtn.click()
    await expect(sidebar).not.toBeVisible()
  })

  await test.step('the header close button hides it', async () => {
    await explorerBtn.click()
    await expect(sidebar).toBeVisible()
    await sidebar.getByRole('button', { name: 'Close', exact: true }).first().click()
    await expect(sidebar).not.toBeVisible()
  })

  await test.step('dragging the resize handle widens it', async () => {
    await explorerBtn.click()
    await expect(sidebar).toBeVisible()
    const initialWidth = (await sidebar.boundingBox())!.width
    const handle = page.locator('[data-panel-resize-handle-id="sidebar-resize"]')
    const box = (await handle.boundingBox())!
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    // Wait until the panel library sees the pointer on the handle (it registers handles after
    // the sidebar mounts), or the drag right after reopening can be missed.
    await expect(async () => {
      await page.mouse.move(cx, cy - 10)
      await page.mouse.move(cx, cy)
      await expect(handle).toHaveAttribute('data-resize-handle-state', 'hover', { timeout: 500 })
    }).toPass({ timeout: 5_000 })
    await page.mouse.down()
    await page.mouse.move(cx + 80, cy, { steps: 10 })
    await page.mouse.up()
    await expect.poll(async () => (await sidebar.boundingBox())!.width).toBeGreaterThan(initialWidth + 20)
  })
})

test('StatusBar reflects the active buffer', async ({ page }) => {
  const statusbar = page.getByTestId('statusbar')

  await test.step('fresh Untitled buffer: LF, UTF-8, Plain text, New file', async () => {
    await expect(page.getByTestId('statusbar-eol')).toHaveText('LF')
    await expect(page.getByTestId('statusbar-encoding')).toHaveText('UTF-8')
    await expect(page.getByTestId('statusbar-language')).toHaveText('Plain text')
    await expect(page.getByTestId('statusbar-state')).toHaveText('New file')
  })

  await test.step('cursor position follows typing', async () => {
    await page.locator('.monaco-editor textarea').first().focus()
    await page.keyboard.type('Hello')
    // IntelliSense may offer a word for "Hello"; Escape it so Enter makes a new line.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Enter')
    await page.keyboard.type('World')
    await expect(page.getByTestId('cursor-position')).toHaveText('Ln 2, Col 6')
  })

  await test.step('shows "Unsaved" after typing', async () => {
    await expect(page.getByTestId('statusbar-state')).toHaveText('Unsaved')
  })

  // The pickers are menu callouts above their status bar button (role "menu", radio rows).
  await test.step('clicking encoding opens the "Encoding" menu; Escape closes it', async () => {
    await page.getByTestId('statusbar-encoding').click()
    const menu = page.getByTestId('quickpick')
    await expect(menu).toBeVisible()
    await expect(menu).toHaveAttribute('aria-label', 'Encoding')
    await expect(menu.getByRole('menuitemradio', { name: 'UTF-8', exact: true })).toHaveAttribute('aria-checked', 'true')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('quickpick')).toHaveCount(0)
    await expect(statusbar).toContainText('UTF-8')
  })

  await test.step('clicking EOL opens the "Line ending" menu; picking CRLF changes it', async () => {
    await page.getByTestId('statusbar-eol').click()
    const menu = page.getByTestId('quickpick')
    await expect(menu).toBeVisible()
    await expect(menu).toHaveAttribute('role', 'menu')
    await expect(menu).toHaveAttribute('aria-label', 'Line ending')
    await expect(menu.getByRole('menuitemradio', { name: /^LF/ })).toHaveAttribute('aria-checked', 'true')
    await menu.getByRole('menuitemradio', { name: /^CRLF/ }).click()
    await expect(page.getByTestId('quickpick')).toHaveCount(0)
    await expect(page.getByTestId('statusbar-eol')).toHaveText('CRLF')
  })

  // Right after a pick, the next picker still closes on one Escape (Radix kept the old menu's
  // layer on top for a moment; QuickPick closes on Escape itself).
  await test.step('a picker opened right after a pick closes on one Escape', async () => {
    await page.getByTestId('statusbar-encoding').click()
    await expect(page.getByTestId('quickpick')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('quickpick')).toHaveCount(0)
  })
})
