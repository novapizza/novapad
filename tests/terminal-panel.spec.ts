// The Terminal side panel's view half (NOT-011), against a fake shell backend in
// main: the test replaces the terminal:* IPC handlers, so the flow runs through the
// real preload bridge, panel and xterm.js without needing pwsh. The backend itself
// (NOT-009 contract, section 5) has its own unit tests.

import type { ElectronApplication } from '@playwright/test'
import { test, expect } from './fixtures'

interface TerminalCalls {
  start: { cwd: string | null; cols: number; rows: number }[]
  input: { sessionId: string; data: string }[]
  dispose: { sessionId: string }[]
}

/** Replace main's terminal handlers with a fake that records calls and greets like pwsh. */
async function fakeShellBackend(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ ipcMain }) => {
    const calls = { start: [], input: [], dispose: [] } as Record<string, unknown[]>
    ;(globalThis as Record<string, unknown>).__terminalCalls = calls
    ipcMain.removeHandler('terminal:start')
    ipcMain.removeHandler('terminal:dispose')
    ipcMain.removeAllListeners('terminal:input')
    ipcMain.handle('terminal:start', (event, req) => {
      calls.start.push(req)
      setTimeout(() => event.sender.send('terminal:data', {
        sessionId: 'fake-1', data: 'PowerShell 7.5.0\r\nPS C:\\work> '
      }), 50)
      return { ok: true, sessionId: 'fake-1', pid: 1, cwd: 'C:\\work', shellPath: 'pwsh' }
    })
    ipcMain.on('terminal:input', (event, msg) => {
      calls.input.push(msg)
      event.sender.send('terminal:data', { sessionId: msg.sessionId, data: msg.data })
    })
    ipcMain.handle('terminal:dispose', (_event, msg) => { calls.dispose.push(msg) })
  })
}

const terminalCalls = (app: ElectronApplication): Promise<TerminalCalls> =>
  app.evaluate(() => (globalThis as Record<string, unknown>).__terminalCalls as TerminalCalls)

test('Terminal panel talks to the shell session', async ({ electronApp, page }) => {
  const toolbar = page.locator('[data-testid="toolbar"]')
  const panel = page.locator('[data-testid="terminal-panel"]')
  const screen = panel.locator('.xterm-rows')
  await fakeShellBackend(electronApp)

  await test.step('opening the panel sends start with its size and renders the output', async () => {
    await toolbar.getByRole('button', { name: 'Terminal', exact: true }).click()
    await expect(screen).toContainText('PowerShell 7.5.0', { timeout: 3_000 })
    await expect(screen).toContainText('PS C:\\work>')
    const { start } = await terminalCalls(electronApp)
    expect(start).toHaveLength(1)
    expect(start[0].cols).toBeGreaterThan(1)
    expect(start[0].rows).toBeGreaterThan(1)
  })

  await test.step('keystrokes are sent as data in', async () => {
    await panel.locator('[data-testid="terminal-host"]').click()
    await page.keyboard.type('dir')
    await expect.poll(async () => (await terminalCalls(electronApp)).input.map((m) => m.data).join(''))
      .toBe('dir')
    await expect(screen).toContainText('PS C:\\work> dir')
  })

  await test.step('hiding and reopening the panel keeps the session and its output', async () => {
    await toolbar.getByRole('button', { name: 'Terminal', exact: true }).click()
    await expect(panel).toBeHidden()
    await toolbar.getByRole('button', { name: 'Terminal', exact: true }).click()
    await expect(screen).toContainText('PS C:\\work> dir', { timeout: 3_000 })
    const calls = await terminalCalls(electronApp)
    expect(calls.start).toHaveLength(1)
    expect(calls.dispose).toHaveLength(0)
  })

  await test.step('Kill sends dispose and closes the panel', async () => {
    await panel.getByRole('button', { name: 'Kill terminal' }).click()
    await expect(panel).toBeHidden()
    await expect.poll(async () => (await terminalCalls(electronApp)).dispose).toEqual([{ sessionId: 'fake-1' }])
  })
})
