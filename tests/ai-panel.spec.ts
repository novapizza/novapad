import path from 'path'
import { test, expect, seedBuffer, sendIPC, tempDir } from './fixtures'

test.use({ app: { config: { aiEnabled: true } } })

test.describe('with no file open', () => {
  test.use({ app: { seedBuffer: false, config: { aiEnabled: true, aiProvider: 'claude-agent' } } })

  test('an open folder is enough for the Claude panel, and opening a file keeps what was typed', async ({ electronApp, page }) => {
    const ask = page.getByTestId('toolbar-ai')
    await test.step('Ask AI is disabled, with the reason, until there is something to work on', async () => {
      await expect(ask).toBeDisabled()
      // One mouse move can land while the app is still mounting, so move again until it takes.
      await expect(async () => {
        await page.mouse.move(0, 0)
        await ask.hover({ force: true })
        await expect(page.getByRole('tooltip')).toHaveText('Open a file or folder to ask Claude', { timeout: 1500 })
      }).toPass({ timeout: 15000 })
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'ask-disabled.png') })
      // The menu and shortcut must not open it behind the scenes either.
      await sendIPC(electronApp, 'menu:ai-assistant')
    })

    await sendIPC(electronApp, 'menu:folder-open', tempDir())
    await expect(ask).toBeEnabled()
    await expect(ask).toHaveText('Ask Claude')
    await expect(page.getByTestId('agent-panel')).toHaveCount(0)
    await ask.click()
    await expect(page.getByTestId('agent-panel')).toBeVisible()
    await expect(page.getByTestId('welcome-screen')).toBeVisible()
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'agent-no-file.png') })

    await page.getByTestId('agent-input').fill('half a thought')
    await seedBuffer(electronApp, page)
    await expect(page.getByTestId('agent-input')).toHaveValue('half a thought')
  })
})

test.describe('with AI turned off and no file open', () => {
  test.use({ app: { seedBuffer: false, config: { aiEnabled: false } } })

  test('Ask AI stays clickable and leads to Settings', async ({ page }) => {
    const ask = page.getByTestId('toolbar-ai')
    await expect(ask).toBeEnabled()
    await ask.click()
    await expect(page.getByTestId('ai-enabled-toggle')).toBeVisible()
  })
})

test('Ask AI on the toolbar is the one AI button, and opens and closes the panel', async ({ page }) => {
  const ask = page.getByTestId('toolbar-ai')
  await expect(ask).toHaveText('Ask AI')
  await expect(ask).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('button', { name: /^(ask ai|ai assistant)$/i })).toHaveCount(1)

  await ask.click()
  await expect(page.getByTestId('ai-chat-panel')).toBeVisible()
  await expect(ask).toHaveAttribute('aria-pressed', 'true')
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'one-button.png') })

  await ask.click()
  await expect(page.getByTestId('ai-chat-panel')).toHaveCount(0)
  await expect(ask).toHaveAttribute('aria-pressed', 'false')
})
