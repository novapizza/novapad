// Workspaces: several root folders in the File browser, and named workspaces
// saved to <userData>/config/workspaces.json (save, rename, close, load).
//
// The folder picker (`file:open-dir-dialog`) is stubbed in MAIN, as in open-folder.spec.ts.
// List logic (dedupe, labels, names, parsing) is unit-tested in tests/unit/workspaces.test.ts.

import { test, expect, sendIPC, tempDir, makeUserDataDir, launchApp, MOD } from './fixtures'
import type { ElectronApplication, Page } from 'playwright'
import path from 'path'
import fs from 'fs'

const sidebarOf = (page: Page) => page.locator('[data-testid="sidebar"]')
const rootLabels = (page: Page) => sidebarOf(page).getByTestId('workspace-root-label')
const menuTrigger = (page: Page) => sidebarOf(page).getByTestId('workspace-menu')
const menuItem = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })

async function stubOpenDirDialog(electronApp: ElectronApplication, answer: string | null): Promise<void> {
  await electronApp.evaluate(({ ipcMain }, dir) => {
    ipcMain.removeHandler('file:open-dir-dialog')
    ipcMain.handle('file:open-dir-dialog', async () => dir)
  }, answer)
}

async function addFolder(electronApp: ElectronApplication, page: Page, dir: string): Promise<void> {
  await stubOpenDirDialog(electronApp, dir)
  await sidebarOf(page).getByRole('button', { name: 'Add folder to workspace', exact: true }).click()
}

async function nameWorkspace(page: Page, item: 'Save as…' | 'Rename…', name: string): Promise<void> {
  await menuTrigger(page).click()
  await menuItem(page, item).click()
  const input = page.getByTestId('workspace-name-input')
  await input.fill(name)
  await input.press('Enter')
}

async function goToFile(page: Page, query: string): Promise<void> {
  await page.keyboard.press(`${MOD}+E`)
  const palette = page.getByTestId('command-palette')
  await expect(palette).toBeVisible()
  const input = page.getByTestId('command-palette-input')
  await input.fill(query)
  await expect(palette.getByTestId('command-palette-file').filter({ hasText: query })).toBeVisible({ timeout: 5_000 })
  await input.press('Escape')
  await expect(palette).toHaveCount(0)
}

test('workspace: several roots, save, rename, close, load, missing root, restore', async ({ electronApp, page, userDataDir }) => {
  const base = tempDir('e2e-workspace-')
  // Same basename under different parents: labels must tell them apart.
  const a = path.join(base, 'alpha', 'src')
  const b = path.join(base, 'beta', 'src')
  fs.mkdirSync(a, { recursive: true })
  fs.mkdirSync(b, { recursive: true })
  fs.writeFileSync(path.join(a, 'apple.txt'), 'a')
  fs.writeFileSync(path.join(b, 'banana.txt'), 'b')
  const sidebar = sidebarOf(page)

  try {
    await sendIPC(electronApp, 'ui:toggle-sidebar', true)
    await sidebar.waitFor({ state: 'visible', timeout: 3_000 })

    await test.step('open A, add B: two roots with disambiguated labels; adding A again is refused', async () => {
      await sendIPC(electronApp, 'menu:folder-open', a)
      await expect(rootLabels(page)).toHaveText(['src'])
      await addFolder(electronApp, page, b)
      await expect(rootLabels(page)).toHaveText(['src — alpha', 'src — beta'])
      await expect(sidebar.getByText('apple.txt')).toBeVisible()
      await expect(sidebar.getByText('banana.txt')).toBeVisible()

      // Same folder, other slash style and a trailing separator.
      await addFolder(electronApp, page, a.replace(/\\/g, '/') + '/')
      await expect(page.getByText('Already in workspace')).toBeVisible()
      await expect(rootLabels(page)).toHaveCount(2)
    })

    await test.step('Save as "Proj"; removing a root marks it unsaved; Save clears the mark', async () => {
      await nameWorkspace(page, 'Save as…', 'Proj')
      await expect(sidebar.getByTestId('workspace-name')).toHaveText('Proj')
      await expect(sidebar.getByTestId('workspace-dirty')).toHaveCount(0)

      await sidebar.getByRole('button', { name: 'Remove src — beta from workspace' }).click()
      await expect(rootLabels(page)).toHaveText(['src'])
      await expect(sidebar.getByTestId('workspace-dirty')).toBeVisible()

      await menuTrigger(page).click()
      await menuItem(page, 'Save').click()
      await expect(sidebar.getByTestId('workspace-dirty')).toHaveCount(0)
    })

    await test.step('Rename: an empty name is refused, "Proj 2" is taken', async () => {
      await nameWorkspace(page, 'Rename…', '   ')
      await expect(page.getByTestId('workspace-name-error')).toBeVisible()
      await expect(page.getByTestId('workspace-name-input')).toBeVisible()
      const input = page.getByTestId('workspace-name-input')
      await input.fill('Proj 2')
      await input.press('Enter')
      await expect(sidebar.getByTestId('workspace-name')).toHaveText('Proj 2')
    })

    await test.step('Go to file finds files in every root', async () => {
      await goToFile(page, 'apple.txt')
      await addFolder(electronApp, page, b)
      await expect(rootLabels(page)).toHaveText(['src — alpha', 'src — beta'])
      await goToFile(page, 'banana.txt')
      await menuTrigger(page).click()
      await menuItem(page, 'Save').click()
      await expect(sidebar.getByTestId('workspace-dirty')).toHaveCount(0)
    })

    await test.step('Close workspace, then load "Proj 2" from the empty state', async () => {
      await menuTrigger(page).click()
      await menuItem(page, 'Close workspace').click()
      const list = sidebar.getByTestId('load-workspace-list')
      await expect(list).toContainText('Load workspace')
      await list.getByRole('button', { name: 'Proj 2' }).click()
      await expect(rootLabels(page)).toHaveText(['src — alpha', 'src — beta'])
      await expect(sidebar.getByTestId('workspace-name')).toHaveText('Proj 2')
    })

    await test.step('a root deleted on disk shows "Folder not found" with a remove button', async () => {
      fs.rmSync(a, { recursive: true, force: true })
      await sidebar.getByRole('button', { name: 'Refresh', exact: true }).first().click()
      const missing = sidebar.getByTestId('workspace-root-missing')
      await expect(missing).toContainText('Folder not found')
      await expect(missing.getByRole('button', { name: 'Remove from workspace' })).toBeVisible()
      // The other root is untouched.
      await expect(sidebar.getByText('banana.txt')).toBeVisible()
    })

    await test.step('a second launch restores the roots and the active workspace', async () => {
      const saved = JSON.parse(fs.readFileSync(path.join(userDataDir, 'config', 'workspaces.json'), 'utf8'))
      expect(saved.version).toBe(1)
      const proj = saved.workspaces.find((w: { name: string }) => w.name === 'Proj 2')
      expect(proj.folders).toEqual([a, b])

      fs.mkdirSync(a, { recursive: true })
      const second = makeUserDataDir()
      fs.writeFileSync(path.join(second, 'config', 'workspaces.json'), JSON.stringify(saved), 'utf8')
      fs.writeFileSync(
        path.join(second, 'config', 'session.json'),
        JSON.stringify({
          version: 4, files: [], virtualTabs: [], activeIndex: 0,
          workspaceFolder: a, workspaceFolders: [a, b], activeWorkspaceId: proj.id,
          sidebarVisible: true, sidebarPanel: 'files'
        }),
        'utf8'
      )
      const { app, page: page2 } = await launchApp(second, { restoreSession: true })
      try {
        await expect(rootLabels(page2)).toHaveText(['src — alpha', 'src — beta'], { timeout: 10_000 })
        await expect(sidebarOf(page2).getByTestId('workspace-name')).toHaveText('Proj 2')
        await expect(sidebarOf(page2).getByTestId('workspace-dirty')).toHaveCount(0)
      } finally {
        await app.close()
        fs.rmSync(second, { recursive: true, force: true, maxRetries: 3 })
      }
    })
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})
