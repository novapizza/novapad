import path from 'path'
import { test, expect, seedBuffer, sendIPC, tempDir } from './fixtures'

test.use({ app: { config: { aiEnabled: true } } })

test.describe('with no file open', () => {
  test.use({ app: { seedBuffer: false, config: { aiEnabled: true, aiProvider: 'claude-agent' } } })

  test('an open folder is enough for the Claude panel, and Chat joins once a file is open', async ({ electronApp, page }) => {
    await sendIPC(electronApp, 'menu:folder-open', tempDir())
    await page.getByTestId('toolbar-ai').click()
    await expect(page.getByTestId('agent-panel')).toBeVisible()
    await expect(page.getByTestId('welcome-screen')).toBeVisible()
    await expect(page.getByTestId('ai-view-switch')).toHaveCount(0)
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'agent-no-file.png') })

    await page.getByTestId('agent-input').fill('half a thought')
    await seedBuffer(electronApp, page)
    await expect(page.getByTestId('ai-view-switch')).toBeVisible()
    await expect(page.getByTestId('agent-input')).toHaveValue('half a thought')
  })
})

test('Ask AI on the toolbar is the one AI button, and opens and closes the panel', async ({ page }) => {
  const ask = page.getByTestId('toolbar-ai')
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
