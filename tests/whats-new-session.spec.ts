import fs from 'fs'
import path from 'path'
import { test, expect, launchApp, makeUserDataDir, tempDir } from './fixtures'

/**
 * Release notes with session restore (.docs/features/whats-new-tab/tests.md Tests 6 and 10,
 * moved to the Nova restyle's behaviour). What's New is no longer a tab: after a version change
 * the new-things dot marks the gear, and a session saved with the old `whatsNew` virtual tab
 * drops it (opening Settings › Release notes when it was the active tab). Launches with
 * `restoreSession: true` so SessionManager.restore() runs against the isolated userData dir.
 */

function configFile(dir: string, name: 'config.json' | 'session.json'): string {
  return path.join(dir, 'config', name)
}

function readJson(file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

const fileEntry = (filePath: string) => ({ filePath, language: 'plaintext', encoding: 'UTF-8', eol: 'LF', viewState: null })

test('the new-things dot does not steal focus from a restored session', async () => {
  const dir = makeUserDataDir()
  const filesDir = tempDir()
  const file1 = path.join(filesDir, 'one.txt')
  const file2 = path.join(filesDir, 'two.txt')
  fs.writeFileSync(file1, 'hello from session\n', 'utf8')
  fs.writeFileSync(file2, 'hello from session\n', 'utf8')

  // Stale lastSeenVersion → the dot shows.
  fs.writeFileSync(configFile(dir, 'config.json'), JSON.stringify({ lastSeenVersion: '0.0.0-test-stale' }), 'utf8')
  // Session v3: activeIndex is flat across [...virtualTabs, ...files], so 1 = file2.
  fs.writeFileSync(
    configFile(dir, 'session.json'),
    JSON.stringify({ version: 3, files: [fileEntry(file1), fileEntry(file2)], virtualTabs: [], activeIndex: 1 }),
    'utf8'
  )

  const { app, page } = await launchApp(dir, { restoreSession: true })
  try {
    await expect(page.getByTestId('settings-menu-trigger')).toHaveAttribute('aria-label', 'Settings, something new')

    // Only the restored files; nothing opened next to them.
    await expect(page.locator('[data-tab-id]')).toHaveCount(2)
    const tabKinds = await page
      .locator('[data-tab-id]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-tab-kind')))
    expect(tabKinds).toEqual(['file', 'file'])
    await expect(page.getByTestId('settings-tab')).toHaveCount(0)

    // The restored active file keeps focus.
    const active = page.getByTestId('active-tab')
    await expect(active).toHaveAttribute('data-tab-kind', 'file')
    await expect(active).toHaveAttribute('data-tab-title', 'two.txt')
  } finally {
    await app.close()
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
    fs.rmSync(filesDir, { recursive: true, force: true })
  }
})

test('a saved whatsNew tab is dropped on restore and opens Settings › Release notes', async () => {
  const filesDir = tempDir()
  const file1 = path.join(filesDir, 'one.txt')
  const file2 = path.join(filesDir, 'two.txt')
  fs.writeFileSync(file1, 'one\n', 'utf8')
  fs.writeFileSync(file2, 'two\n', 'utf8')
  const dirs: string[] = []

  try {
    await test.step('active whatsNew tab: dropped, Settings opens at Release notes, the notes count as seen', async () => {
      const dir = makeUserDataDir()
      dirs.push(dir)
      fs.rmSync(configFile(dir, 'config.json')) // fresh install → the dot is due
      // activeIndex 0 = the whatsNew virtual tab.
      fs.writeFileSync(
        configFile(dir, 'session.json'),
        JSON.stringify({ version: 3, files: [fileEntry(file1)], virtualTabs: [{ kind: 'whatsNew' }], activeIndex: 0 }),
        'utf8'
      )
      const { app, page } = await launchApp(dir, { restoreSession: true })
      try {
        await expect(page.getByTestId('settings-tab')).toBeVisible()
        await expect(page.getByTestId('settings-category-release-notes')).toHaveAttribute('aria-current', 'true')
        await expect(page.locator('[data-tab-kind="whatsNew"]')).toHaveCount(0)
        await expect(page.locator('[data-tab-title="one.txt"]')).toHaveCount(1)
        await expect(page.locator('[data-tab-id]')).toHaveCount(1)
        const version = await app.evaluate(({ app }) => app.getVersion())
        await expect.poll(() => readJson(configFile(dir, 'config.json'))?.lastSeenVersion).toBe(version)
      } finally {
        await app.close()
      }
    })

    await test.step('background whatsNew tab: dropped, the active file stays active, Settings stays closed', async () => {
      const dir = makeUserDataDir()
      dirs.push(dir)
      // [whatsNew, one.txt, two.txt]: activeIndex 2 = two.txt.
      fs.writeFileSync(
        configFile(dir, 'session.json'),
        JSON.stringify({ version: 3, files: [fileEntry(file1), fileEntry(file2)], virtualTabs: [{ kind: 'whatsNew' }], activeIndex: 2 }),
        'utf8'
      )
      const { app, page } = await launchApp(dir, { restoreSession: true })
      try {
        await expect(page.locator('[data-tab-id]')).toHaveCount(2)
        await expect(page.locator('[data-tab-kind="whatsNew"]')).toHaveCount(0)
        await expect(page.getByTestId('active-tab')).toHaveAttribute('data-tab-title', 'two.txt')
        await expect(page.getByTestId('settings-tab')).toHaveCount(0)
      } finally {
        await app.close()
      }
    })
  } finally {
    for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
    fs.rmSync(filesDir, { recursive: true, force: true })
  }
})
