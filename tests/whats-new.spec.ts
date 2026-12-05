import fs from 'fs'
import path from 'path'
import { test, expect, sendIPC, IS_MAC } from './fixtures'

/**
 * Help › What's New, manual open (.docs/features/whats-new-tab/tests.md, Tests 1, 2, 7, 8, 11,
 * moved to their new home). Since the Nova restyle the release notes live in Settings › Release
 * notes (design/STYLEGUIDE.md › Settings) and What's New is no longer a tab. The new-things dot
 * after a version change lives in release-notes-dot.spec.ts, session handling in
 * whats-new-session.spec.ts.
 *
 * The spec deliberately does not import releaseNotes.tsx: it pulls in `CHANGELOG.md?raw`, which
 * Playwright's loader cannot resolve, and that breaks collection of the whole suite. The newest
 * entry's version always equals package.json's (CLAUDE.md › Release Notes), so read that instead.
 */
test.use({ app: { seedBuffer: false } })

const PACKAGE_VERSION: string = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')).version

test("Help → What's New opens Settings › Release notes with the current release notes, no tab", async ({ electronApp, page }) => {
  await test.step('Help menu lists "What\'s New" first, without an accelerator, above About', async () => {
    const helpItems = await electronApp.evaluate(({ Menu }) => {
      const help = Menu.getApplicationMenu()?.items.find((i) => i.label === '&Help' || i.label === 'Help')
      return help?.submenu?.items.map((i) => ({ label: i.label, type: i.type, accelerator: i.accelerator ?? null })) ?? null
    })
    expect(helpItems).not.toBeNull()
    expect(helpItems![0]).toMatchObject({ label: "What's New", accelerator: null })
    // About lives in the App menu on macOS, so a separator follows instead
    if (IS_MAC) expect(helpItems![1].type).toBe('separator')
    else expect(helpItems![1].label).toBe('About NovaPad')
  })

  const settings = page.getByTestId('settings-tab')
  const notes = page.getByTestId('whatsnew-tab')

  await test.step('versions match: no new-things dot on the gear', async () => {
    await expect(page.getByTestId('settings-menu-trigger')).toHaveAttribute('aria-label', 'Settings')
  })

  await test.step('opens Settings at Release notes, and no tab', async () => {
    await sendIPC(electronApp, 'menu:whats-new-open')
    await expect(settings).toBeVisible()
    await expect(page.getByTestId('settings-category-release-notes')).toHaveAttribute('aria-current', 'true')
    await expect(page.locator('#settings-release-notes')).toBeInViewport()
    await expect(page.locator('[data-tab-kind="whatsNew"]')).toHaveCount(0)
    await expect(page.locator('[data-tab-id]')).toHaveCount(0)
  })

  await test.step('a second Help click does not open another page', async () => {
    await sendIPC(electronApp, 'menu:whats-new-open')
    await expect(settings).toHaveCount(1)
    await expect(notes).toHaveCount(1)
  })

  await test.step('the newest release folds open to show its highlights', async () => {
    const fold = notes.getByRole('button', { name: new RegExp(`^Version ${PACKAGE_VERSION.replace(/\./g, '\\.')}\\b`) })
    await expect(fold).toBeVisible()
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    await fold.click()
    await expect(fold).toHaveAttribute('aria-expanded', 'true')
    const highlights = notes.locator('ul > li > span.font-semibold')
    await expect(highlights.first()).toBeVisible()
  })

  await test.step('older lines sit behind Show more', async () => {
    const more = notes.getByRole('button', { name: 'Show more' })
    await expect(notes.getByRole('button', { name: /^Version 1\.5$/ })).toHaveCount(0)
    await more.click()
    await expect(notes.getByRole('button', { name: /^Version 1\.5$/ })).toBeVisible()
    await expect(notes.getByRole('button', { name: 'Show less' })).toBeVisible()
  })
})
