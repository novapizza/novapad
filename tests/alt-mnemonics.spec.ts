import { test, expect, setEditorText, MOD, IS_MAC } from './fixtures'

/**
 * Alt-key mnemonics on Windows/Linux (usesAltMnemonics() is !isMacOS). macOS has no custom
 * MenuBar and no mnemonics, so the whole file is skipped there. The menus are Nova menus in the
 * top bar (items are role "menuitem", sentence case, "…"); the Find panel is a dialog named
 * "Find" with a mode Segmented and its options as icon buttons (aria-pressed).
 */
test.skip(IS_MAC, 'Alt mnemonics are Windows/Linux only')

test('MenuBar Alt mnemonics', async ({ page }) => {
  const newFileItem = page.getByRole('menuitem', { name: /^New file/ })

  await test.step('Alt+F opens the File menu; Escape closes it', async () => {
    await page.keyboard.press('Alt+F')
    await expect(newFileItem).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(newFileItem).not.toBeVisible()
  })

  await test.step('Alt+S opens the Search menu', async () => {
    await page.keyboard.press('Alt+S')
    await expect(page.getByRole('menuitem', { name: /^Find…/ })).toBeVisible()
    await page.keyboard.press('Escape')
  })

  await test.step('holding Alt underlines the mnemonic letters', async () => {
    await page.keyboard.down('Alt')
    await expect(page.getByTestId('menubar').locator('u').first()).toBeVisible()
    await page.keyboard.up('Alt')
  })
})

test('Find dialog Alt mnemonics', async ({ page }) => {
  const findPanel = page.getByRole('dialog', { name: 'Find' })
  const openFind = async () => {
    await page.locator('.monaco-editor textarea').first().focus()
    await page.keyboard.press(`${MOD}+F`)
    await expect(findPanel).toBeVisible()
  }

  await test.step('Alt+C toggles Match case', async () => {
    await openFind()
    const matchCase = findPanel.getByRole('button', { name: 'Match case', exact: true })
    const before = (await matchCase.getAttribute('aria-pressed')) === 'true'
    await page.keyboard.press('Alt+C')
    await expect(matchCase).toHaveAttribute('aria-pressed', String(!before))
    await page.keyboard.press('Alt+C') // restore, options persist across opens
    await page.keyboard.press('Escape')
  })

  await test.step('suppresses MenuBar mnemonics (Alt+F switches to the Find tab, not the File menu)', async () => {
    await openFind()
    await page.keyboard.press('Alt+F')
    await expect(page.getByRole('menuitem', { name: /^New file/ })).not.toBeVisible()
    await expect(findPanel.locator('button[data-key="find"]')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
  })

  await test.step('Alt+P switches to the Replace tab and Alt+A runs Replace All', async () => {
    await setEditorText(page, 'foo bar foo')
    await openFind()
    await page.keyboard.press('Alt+P')
    await expect(findPanel.getByRole('button', { name: 'Replace all', exact: true })).toBeVisible()
    await findPanel.getByPlaceholder('Find', { exact: true }).fill('foo')
    await findPanel.getByPlaceholder('Replace with', { exact: true }).fill('baz')
    await page.keyboard.press('Alt+A')
    await expect(page.locator('.monaco-editor .view-lines')).toContainText('baz bar baz')
    await page.keyboard.press('Escape')
  })
})
