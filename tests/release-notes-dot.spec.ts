import fs from 'fs'
import path from 'path'
import type { Page } from '@playwright/test'
import { test, expect, launchApp, makeUserDataDir, seedBuffer, sendIPC } from './fixtures'

/**
 * The new-things dot after a version change (.docs/features/whats-new-tab/tests.md Tests 3/14,
 * 4, 5, 9, 16, 20, moved to the Nova restyle's behaviour; this file was whats-new-autoopen.spec.ts).
 * On a version mismatch (a fresh install too) nothing opens by itself: the dot marks the gear
 * and Settings › Release notes (uiStore.releaseNotesUnseen). Seeing the section clears the dot
 * and saves lastSeenVersion. Each test uses its own userData dir and overwrites the fixture's
 * config.json, which otherwise pins lastSeenVersion to the running version.
 */

function configPath(dir: string): string {
  return path.join(dir, 'config', 'config.json')
}

function readConfig(dir: string): Record<string, unknown> | null {
  try {
    return JSON.parse(fs.readFileSync(configPath(dir), 'utf8'))
  } catch {
    return null
  }
}

/** No positive event marks "the version check ran and changed nothing": give load → getVersion time. */
async function waitForVersionCheck(page: Page): Promise<void> {
  await page.waitForTimeout(600)
}

const gear = (page: Page) => page.getByTestId('settings-menu-trigger')
const navDot = (page: Page) => page.getByTestId('settings-category-release-notes').locator('span.rounded-full')

test('new-things dot lifecycle: fresh install, seen once, no re-trigger, at-most-once', async () => {
  const dir = makeUserDataDir()
  fs.rmSync(configPath(dir)) // fresh install: no config at all

  try {
    const first = await launchApp(dir)
    try {
      const { app, page } = first
      const version = await app.evaluate(({ app }) => app.getVersion())

      await test.step('fresh install: the dot marks the gear and nothing opens', async () => {
        await expect(gear(page)).toHaveAttribute('aria-label', 'Settings, something new')
        await expect(gear(page).locator('span.rounded-full')).toBeVisible()
        await expect(page.getByTestId('welcome-screen')).toBeVisible()
        await expect(page.locator('[data-tab-id]')).toHaveCount(0)
        await expect(page.getByTestId('settings-tab')).toHaveCount(0)
      })

      await test.step('lastSeenVersion is not saved before the notes are seen', async () => {
        await waitForVersionCheck(page)
        expect(readConfig(dir)?.lastSeenVersion ?? null).not.toBe(version)
      })

      await test.step('Settings marks Release notes in the nav with the dot', async () => {
        await gear(page).click()
        await expect(page.getByTestId('settings-tab')).toBeVisible()
        await expect(navDot(page)).toBeVisible()
      })

      await test.step('seeing Release notes clears the dot and saves lastSeenVersion', async () => {
        await page.getByTestId('settings-category-release-notes').click()
        await expect(page.locator('#settings-release-notes')).toBeInViewport()
        await expect(navDot(page)).toHaveCount(0)
        await expect.poll(() => readConfig(dir)?.lastSeenVersion).toBe(version)
      })

      await test.step('closing Settings does not bring the dot back this session', async () => {
        await gear(page).click()
        await expect(page.getByTestId('settings-tab')).toHaveCount(0)
        await waitForVersionCheck(page)
        await expect(gear(page)).toHaveAttribute('aria-label', 'Settings')
        await expect(gear(page).locator('span.rounded-full')).toHaveCount(0)
        expect(readConfig(dir)?.lastSeenVersion).toBe(version)
      })
    } finally {
      await first.app.close()
    }

    await test.step('next launch (versions match) shows no dot and opens nothing', async () => {
      const second = await launchApp(dir)
      try {
        await waitForVersionCheck(second.page)
        await expect(gear(second.page)).toHaveAttribute('aria-label', 'Settings')
        await expect(second.page.locator('[data-tab-id]')).toHaveCount(0)
        await expect(second.page.getByTestId('settings-tab')).toHaveCount(0)
      } finally {
        await second.app.close()
      }
    })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  }
})

test("stale version: the dot shows; Help → What's New opens Release notes and clears it", async () => {
  const dir = makeUserDataDir()
  fs.writeFileSync(configPath(dir), JSON.stringify({ lastSeenVersion: '0.0.0-test-stale' }), 'utf8')

  try {
    const { app, page } = await launchApp(dir)
    try {
      const version = await app.evaluate(({ app }) => app.getVersion())

      await test.step('the dot marks the gear; lastSeenVersion stays stale', async () => {
        await expect(gear(page)).toHaveAttribute('aria-label', 'Settings, something new')
        await waitForVersionCheck(page)
        expect(readConfig(dir)?.lastSeenVersion).toBe('0.0.0-test-stale')
      })

      await test.step("Help → What's New opens Settings › Release notes without adding a tab", async () => {
        await seedBuffer(app, page)
        await expect(page.getByTestId('active-tab')).toHaveAttribute('data-tab-kind', 'file')
        await sendIPC(app, 'menu:whats-new-open')
        await expect(page.getByTestId('settings-tab')).toBeVisible()
        await expect(page.getByTestId('settings-category-release-notes')).toHaveAttribute('aria-current', 'true')
        await expect(page.getByTestId('whatsnew-tab')).toBeInViewport()
        await expect(page.locator('[data-tab-id]')).toHaveCount(1)
        await expect(page.locator('[data-tab-kind="whatsNew"]')).toHaveCount(0)
      })

      await test.step('the dot goes and lastSeenVersion is saved', async () => {
        await expect(navDot(page)).toHaveCount(0)
        await expect.poll(() => readConfig(dir)?.lastSeenVersion).toBe(version)
        await page.keyboard.press('Escape')
        await expect(page.getByTestId('settings-tab')).toHaveCount(0)
        await expect(gear(page)).toHaveAttribute('aria-label', 'Settings')
        await expect(page.getByTestId('active-tab')).toHaveAttribute('data-tab-kind', 'file')
      })
    } finally {
      await app.close()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  }
})
