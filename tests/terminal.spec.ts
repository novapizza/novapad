// E2E for the built-in terminal panel: where it docks, that moving or closing it keeps its shells,
// and that its placement survives a restart. E2E runs get a fake shell (src/main/terminal/
// fakeShell.ts) that numbers itself and echoes, so these pass on a machine without PowerShell.
import fs from 'fs'
import type { ElectronApplication, Page } from 'playwright'
import { test, expect, launchApp, makeUserDataDir, MOD, sendIPC, setEditorText } from './fixtures'

const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!

async function dragBy(page: Page, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2)
  await page.mouse.move(from.x + dx, from.y + dy)
  await page.mouse.up()
}

const resizeWindow = (app: ElectronApplication, width: number, height: number) =>
  app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(size[0], size[1]), [width, height])

test('terminal docks, floats and closes next to the File Explorer, keeping its sessions', async ({ electronApp, page }) => {
  const terminal = page.getByTestId('terminal')
  const screen = terminal.locator('.xterm-rows:visible')
  const sidebar = page.getByTestId('sidebar')
  const bottom = page.getByTestId('bottom-panel')
  const sessions = terminal.getByRole('tab')
  const button = (name: string) => page.getByRole('button', { name, exact: true })

  await sendIPC(electronApp, 'ui:toggle-sidebar', true)
  await expect(sidebar).toBeVisible()
  await setEditorText(page, 'needle')

  await test.step('Ctrl+` opens it in the bottom panel with one session that has the keyboard', async () => {
    await page.keyboard.press('Control+`')
    await expect(bottom.getByRole('heading', { name: 'Terminal' })).toBeVisible()
    await expect(sessions).toHaveText(['pwsh 1'])
    await expect(screen).toContainText('fake shell 1 in')
    await page.keyboard.type('typed-one')
    await expect(screen).toContainText('typed-one')
    await expect(sidebar).toBeVisible()
  })

  await test.step('editor shortcuts stay with the shell while typing in it', async () => {
    await page.keyboard.press(`${MOD}+f`)
    await page.keyboard.press(`${MOD}+n`)
    await expect(page.getByRole('dialog', { name: 'Find' })).toHaveCount(0)
    await expect(page.locator('[data-tab-title]')).toHaveCount(1)
  })

  await test.step('a search shares the bottom panel without ending the shell', async () => {
    await sendIPC(electronApp, 'menu:find')
    const find = page.getByRole('dialog', { name: 'Find' })
    await find.getByPlaceholder('Find', { exact: true }).fill('needle')
    await find.getByRole('button', { name: 'Find all', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('find-result-line')).toHaveCount(1)
    await expect(terminal).toHaveCount(0)
    await bottom.getByRole('button', { name: 'Terminal', exact: true }).click()
    await expect(screen).toContainText('typed-one')
  })

  await test.step('docked right: beside the editor and the File Explorer, Find results alone at the bottom', async () => {
    await button('Dock right').click()
    const right = await box(page, 'terminal-right')
    const editor = (await page.locator('.monaco-editor').first().boundingBox())!
    expect(right.x).toBeGreaterThanOrEqual(editor.x + editor.width - 1)
    await expect(sidebar).toBeVisible()
    await expect(page.getByTestId('find-result-line')).toHaveCount(1)
    await expect(screen).toContainText('typed-one')
    await bottom.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(bottom).toHaveCount(0)
    await expect(terminal).toBeVisible()
  })

  await test.step('docked right with Split View and a preview: the editor stays mounted while it moves', async () => {
    await setEditorText(page, '{"name":"novapad"}')
    await page.locator('.monaco-editor').first().evaluate((el) => el.setAttribute('data-kept', ''))
    await sendIPC(electronApp, 'ui:toggle-split-view', true)
    await expect(page.getByTestId('split-editor')).toBeVisible()
    await sendIPC(electronApp, 'editor:command', 'togglePreview')
    const preview = page.getByRole('heading', { name: 'JSON', exact: true })
    await expect(preview).toBeVisible()

    await button('Dock bottom').click()
    await expect(bottom.getByTestId('terminal')).toBeVisible()
    await button('Dock right').click()
    await expect(page.getByTestId('terminal-right')).toBeVisible()
    await expect(screen).toContainText('typed-one')
    await expect(page.getByTestId('split-editor')).toBeVisible()
    await expect(preview).toBeVisible()
    await expect(page.locator('.monaco-editor[data-kept]')).toBeVisible()

    await sendIPC(electronApp, 'editor:command', 'togglePreview')
    await expect(preview).toHaveCount(0)
    await page.getByTestId('split-close').click()
    await expect(page.getByTestId('split-editor')).toHaveCount(0)
  })

  await test.step('floating: dragged by its header, resized from its corner, kept in a smaller window', async () => {
    await button('Float').click()
    await expect(screen).toContainText('typed-one')
    await expect(sidebar).toBeVisible()
    const start = await box(page, 'terminal-floating')
    await dragBy(page, { x: start.x + 120, y: start.y + 25 }, -60, -40)
    const moved = await box(page, 'terminal-floating')
    expect(moved).toMatchObject({ x: start.x - 60, y: start.y - 40, width: start.width })
    await dragBy(page, { x: moved.x + moved.width - 4, y: moved.y + moved.height - 4 }, -80, -50)
    expect(await box(page, 'terminal-floating')).toEqual({
      ...moved,
      width: moved.width - 80,
      height: moved.height - 50
    })

    const before = await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentSize())
    await resizeWindow(electronApp, 820, 560)
    await expect
      .poll(async () => {
        const b = await box(page, 'terminal-floating')
        const view = await page.evaluate(() => [window.innerWidth, window.innerHeight])
        return b.x >= 0 && b.y >= 0 && b.x + b.width <= view[0] && b.y + b.height <= view[1]
      })
      .toBe(true)
    await resizeWindow(electronApp, before[0], before[1])
  })

  await test.step('docked at the bottom again, the same session is still there', async () => {
    await button('Dock bottom').click()
    await expect(bottom.getByTestId('terminal')).toBeVisible()
    await expect(page.getByTestId('terminal-floating')).toHaveCount(0)
    await expect(screen).toContainText('typed-one')
  })

  await test.step('closed from inside with Ctrl+`, then opened again with the same session', async () => {
    await page.keyboard.press('Control+`')
    await expect(terminal).toHaveCount(0)
    await expect(page.locator('.monaco-editor textarea').first()).toBeFocused()
    await sendIPC(electronApp, 'ui:toggle-terminal')
    await expect(screen).toContainText('typed-one')
    await expect(sessions).toHaveCount(1)
    await page.keyboard.type('typed-two')
    await expect(screen).toContainText('typed-two')
  })

  await test.step('a window reload finds the running sessions again, each once', async () => {
    await button('New session').click()
    await expect(sessions).toHaveText(['pwsh 1', 'pwsh 2'])
    await expect(screen).toContainText('fake shell 2 in')
    await page.reload()
    await page.waitForSelector('[data-testid="app"]')
    await expect(terminal).toHaveCount(0)
    await sendIPC(electronApp, 'ui:toggle-terminal')
    await expect(sessions).toHaveText(['pwsh 1', 'pwsh 2'])
    await sessions.first().click()
    await expect(screen).toContainText('typed-two')
    await page.keyboard.type('once')
    await expect(screen).toContainText('typed-twoonce')
  })

  await test.step('End session closes its tab; the last one closes the panel', async () => {
    await button('End session').click()
    await expect(sessions).toHaveText(['pwsh 2'])
    await button('End session').click()
    await expect(terminal).toHaveCount(0)
    await sendIPC(electronApp, 'ui:toggle-terminal')
    await expect(screen).toContainText('fake shell 3 in')
  })
})

// Session restore runs only without E2E_TEST, so this one has the real shell, or the message that
// PowerShell is missing. It looks at the panel alone.
test('terminal placement and floating box come back after a restart', async () => {
  test.slow() // Two launches, and Electron can take many seconds to exit after 'quit'.
  const dir = makeUserDataDir()
  try {
    let saved: Awaited<ReturnType<typeof box>>
    await test.step('float it, move it and quit', async () => {
      const { app, page } = await launchApp(dir, { restoreSession: true })
      try {
        await sendIPC(app, 'ui:toggle-terminal')
        await page.getByRole('button', { name: 'Float', exact: true }).click()
        const start = await box(page, 'terminal-floating')
        await dragBy(page, { x: start.x + 120, y: start.y + 25 }, -90, -70)
        saved = await box(page, 'terminal-floating')
        expect(saved.x).toBe(start.x - 90)
      } finally {
        await app.close()
      }
    })
    await test.step('it opens there again', async () => {
      const { app, page } = await launchApp(dir, { restoreSession: true })
      try {
        await expect(page.getByTestId('terminal-floating')).toBeVisible()
        expect(await box(page, 'terminal-floating')).toEqual(saved)
      } finally {
        await app.close()
      }
    })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  }
})
