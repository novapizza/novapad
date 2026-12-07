// File watching: `file:externally-changed` / `file:externally-deleted` toasts (App.tsx), and one
// real chokidar round-trip (watch:add on open → disk write → auto-reload toast).

import { test, expect, sendIPC, tempDir } from './fixtures'
import type { ElectronApplication, Page } from 'playwright'
import path from 'path'
import fs from 'fs'

async function openFileViaTree(electronApp: ElectronApplication, page: Page, dir: string, fileName: string) {
  await sendIPC(electronApp, 'menu:folder-open', dir)
  const sidebar = page.locator('[data-testid="sidebar"]')
  await sidebar.getByText(fileName).click({ timeout: 3_000 })
  await expect(page.locator(`[data-tab-title="${fileName}"]`)).toBeVisible({ timeout: 5_000 })
}

let dir: string
test.beforeEach(() => { dir = tempDir('e2e-watch-') })
test.afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }) })

test('External change and delete toasts', async ({ electronApp, page }) => {
  const file = path.join(dir, 'watched.txt')
  fs.writeFileSync(file, 'version 1')
  // Nova toasts (role "status"), one at a time: "x reloaded", "x changed on disk" with a Reload
  // button, "x deleted from disk".
  const toast = page.getByRole('status')
  const reloaded = toast.filter({ hasText: 'watched.txt reloaded' })
  const changedOnDisk = toast.filter({ hasText: 'watched.txt changed on disk' })
  const deleted = toast.filter({ hasText: 'watched.txt deleted from disk' })

  await test.step('change for a path that is not open is ignored', async () => {
    await sendIPC(electronApp, 'file:externally-changed', path.join(dir, 'not-open.txt'))
    await page.waitForTimeout(1_000)
    await expect(toast.filter({ hasText: /reloaded|changed on disk/ })).toHaveCount(0)
  })

  await test.step('deletion of a path that is not open is ignored', async () => {
    await sendIPC(electronApp, 'file:externally-deleted', path.join(dir, 'ghost.txt'))
    await page.waitForTimeout(1_000)
    await expect(toast.filter({ hasText: /deleted from disk/ })).toHaveCount(0)
  })

  await test.step('change on a clean buffer auto-reloads with a success toast', async () => {
    await openFileViaTree(electronApp, page, dir, 'watched.txt')
    await expect(page.locator('[data-tab-title="watched.txt"]')).toHaveAttribute('data-tab-dirty', 'false')
    await sendIPC(electronApp, 'file:externally-changed', file)
    await expect(reloaded.first()).toBeVisible({ timeout: 2_000 })
  })

  await test.step('change on a dirty buffer warns instead of reloading', async () => {
    await page.locator('[data-testid="editor-pane"] .monaco-editor textarea').first().focus()
    await page.keyboard.type('x')
    await expect(page.locator('[data-tab-title="watched.txt"]')).toHaveAttribute('data-tab-dirty', 'true', { timeout: 2_000 })
    await sendIPC(electronApp, 'file:externally-changed', file)
    await expect(changedOnDisk.first()).toBeVisible({ timeout: 5_000 })
    await expect(changedOnDisk.first().getByRole('button', { name: 'Reload' })).toBeVisible()
  })

  await test.step('deletion warns and keeps the tab open', async () => {
    await sendIPC(electronApp, 'file:externally-deleted', file)
    await expect(deleted.first()).toBeVisible({ timeout: 2_000 })
    await expect(page.locator('[data-tab-title="watched.txt"]')).toBeVisible()
  })
})

test('file watcher auto-reloads on real disk write (chokidar integration)', async ({ electronApp, page }) => {
  const file = path.join(dir, 'watcher-test.txt')
  fs.writeFileSync(file, 'initial content')

  // Opening the file registers a chokidar watcher via watch:add.
  await openFileViaTree(electronApp, page, dir, 'watcher-test.txt')
  await expect(page.locator('[data-tab-title="watcher-test.txt"]')).toHaveAttribute('data-tab-dirty', 'false')

  // chokidar's awaitWriteFinish adds ~300 ms before the event fires.
  fs.writeFileSync(file, 'new content written by test')
  await expect(page.getByRole('status').filter({ hasText: 'watcher-test.txt reloaded' }).first()).toBeVisible({ timeout: 5_000 })
})
