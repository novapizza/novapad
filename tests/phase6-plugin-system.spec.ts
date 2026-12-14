// spec: specs/phase6-plugin-system.md
import fs from 'fs'
import path from 'path'
import type { ElectronApplication } from 'playwright'
import { test, expect, sendIPC, setEditorText, makeUserDataDir, launchApp } from './fixtures'

/**
 * Plugin system: Settings › Plugins, plugin loading from <userData>/plugins, and the
 * plugin <-> renderer IPC bridge. Each test has its own userData dir, so plugins written here
 * never touch the developer's real plugins folder.
 *
 * The Plugin manager tab became Settings › Plugins in the Nova restyle (design/STYLEGUIDE.md ›
 * Settings): a row per plugin (name, "Version x, author" or its error, Details, a switch), then
 * Reload plugins. The description and the per-plugin Reload live in the plugin's Details tab.
 */

function writePlugin(userDataDir: string, name: string, pkg: Record<string, unknown>, source: string): void {
  // PluginLoader.pluginsDir = path.join(app.getPath('userData'), 'plugins')
  const dir = path.join(userDataDir, 'plugins', name)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, ...pkg }))
  fs.writeFileSync(path.join(dir, 'index.js'), source)
}

/**
 * Send a plugin request channel to the renderer and return its `<channel>:reply` payload.
 * The ipcMain listener is registered (and that registration awaited) BEFORE the request goes out.
 */
async function requestReply(electronApp: ElectronApplication, channel: string): Promise<unknown> {
  await electronApp.evaluate(({ ipcMain }, ch) => {
    ;(globalThis as unknown as { __pluginReply: Promise<unknown> }).__pluginReply = new Promise((resolve) => {
      ipcMain.once(`${ch}:reply`, (_e: unknown, val: unknown) => resolve(val))
    })
  }, channel)
  await sendIPC(electronApp, channel)
  return electronApp.evaluate(() => (globalThis as unknown as { __pluginReply: Promise<unknown> }).__pluginReply)
}

test.describe('Plugin system', () => {
  test('PLG-Manager — menu IPC opens Settings › Plugins with the empty state', async ({ electronApp, page }) => {
    const section = page.getByTestId('plugin-manager-tab')

    await test.step('Settings is closed initially; menu:plugin-manager opens it at Plugins', async () => {
      await expect(page.getByTestId('settings-tab')).toHaveCount(0)
      await sendIPC(electronApp, 'menu:plugin-manager')
      await expect(section).toBeVisible({ timeout: 2_000 })
      await expect(page.getByTestId('settings-category-plugins')).toHaveAttribute('aria-current', 'true')
      await expect(page.locator('[data-tab-kind="pluginManager"]')).toHaveCount(0)
    })

    await test.step('shows the empty state when no plugins are installed', async () => {
      await expect(page.getByTestId('plugin-empty-state')).toBeVisible()
      await expect(section.getByText('No plugins yet')).toBeVisible()
    })
  })

  test('PLG-Loading — metadata, error states, activate() toast, per-plugin reload', async ({
    electronApp,
    page,
    userDataDir,
  }) => {
    await test.step('install ok / throwing / no-activate / toast plugins and reload once', async () => {
      writePlugin(
        userDataDir,
        'e2e-test-plugin',
        { version: '1.2.3', author: 'Tester', description: 'E2E test plugin' },
        'exports.activate = function(api) {}'
      )
      writePlugin(userDataDir, 'e2e-error-plugin', { version: '1.0.0' }, 'exports.activate = function() { throw new Error("Boom!") }')
      writePlugin(userDataDir, 'e2e-noactivate-plugin', { version: '1.0.0' }, 'module.exports = {}')
      writePlugin(
        userDataDir,
        'e2e-toast-plugin',
        { version: '1.0.0' },
        'exports.activate = function(api) { api.ui.showMessage("Plugin loaded OK", "info") }'
      )
      await page.evaluate(() => (window as unknown as { api: { plugin: { reload: () => Promise<unknown> } } }).api.plugin.reload())
    })

    await test.step('plugin using api.ui.showMessage shows a toast on activate', async () => {
      await expect(page.getByText('Plugin loaded OK')).toBeVisible({ timeout: 4_000 })
    })

    await sendIPC(electronApp, 'menu:plugin-manager')
    const okRow = page.getByTestId('plugin-row-e2e-test-plugin')

    await test.step('valid plugin lists its metadata with no error', async () => {
      await expect(okRow).toBeVisible({ timeout: 3_000 })
      await expect(okRow.getByText('Version 1.2.3, Tester')).toBeVisible()
      await expect(okRow.locator('.text-danger-text')).toHaveCount(0)
      // enabled = active
      await expect(okRow.getByRole('switch', { name: 'Use e2e-test-plugin' })).toHaveAttribute('aria-checked', 'true')
    })

    await test.step('throwing activate() and missing activate() both show their error', async () => {
      const errorRow = page.getByTestId('plugin-row-e2e-error-plugin')
      await expect(errorRow.locator('.text-danger-text')).toHaveText('Boom!')
      const noActivateRow = page.getByTestId('plugin-row-e2e-noactivate-plugin')
      await expect(noActivateRow.locator('.text-danger-text')).toHaveText('Missing activate() export')
    })

    await test.step('Reload plugins is re-enabled after the reload completes', async () => {
      const reloadAll = page.getByRole('button', { name: 'Reload plugins' })
      await reloadAll.click()
      await expect(reloadAll).toBeEnabled({ timeout: 3_000 })
      await expect(okRow).toBeVisible()
    })

    await test.step('Details closes Settings and opens the plugin tab with its description', async () => {
      await okRow.getByRole('button', { name: 'Details' }).click()
      await expect(page.getByTestId('settings-tab')).toHaveCount(0)
      const detail = page.getByTestId('plugin-detail-tab')
      await expect(detail).toBeVisible()
      await expect(detail.getByText('E2E test plugin')).toBeVisible()
      await expect(page.locator('[data-tab-kind="pluginDetail"]')).toHaveCount(1)
    })

    await test.step('per-plugin Reload (in Details) is re-enabled after reload completes', async () => {
      const reloadBtn = page.getByRole('button', { name: 'Reload e2e-test-plugin' })
      await reloadBtn.click()
      await expect(reloadBtn).toBeEnabled({ timeout: 3_000 })
      await expect(page.getByTestId('plugin-detail-tab')).toBeVisible()
    })
  })

  test('PLG-SidebarView — a plugin view opens in the sidebar, talks over its port, closes', async ({
    electronApp,
    page,
    userDataDir,
  }) => {
    type ViewGlobals = { __viewHandle: { reveal(): void }; __connects: number; __closes: number; __deactivated: boolean }

    await test.step('a plugin registers a sidebar view and the app loads it', async () => {
      writePlugin(
        userDataDir,
        'e2e-view-plugin',
        { version: '1.0.0' },
        `exports.activate = function (api) {
          globalThis.__connects = 0
          globalThis.__closes = 0
          globalThis.__deactivated = false
          globalThis.__viewHandle = api.ui.registerSidebarView({
            id: 'demo', title: 'Demo view', entry: 'view/index.html',
            onConnect(port) {
              globalThis.__connects++
              port.on('message', (e) => { if (e.data === 'hello') port.postMessage('hi from plugin') })
              port.on('close', () => { globalThis.__closes++ })
              port.start()
            }
          })
        }
        exports.deactivate = function () { globalThis.__deactivated = true }`
      )
      const viewDir = path.join(userDataDir, 'plugins', 'e2e-view-plugin', 'view')
      fs.mkdirSync(viewDir, { recursive: true })
      fs.writeFileSync(
        path.join(viewDir, 'index.html'),
        `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'"></head>` +
          `<body><script src="view.js"></script></body></html>`
      )
      fs.writeFileSync(
        path.join(viewDir, 'view.js'),
        `window.addEventListener('message', (e) => {
          if (e.data && e.data.type === 'novapad:theme') document.body.dataset.theme = e.data.theme
          if (e.data && e.data.type === 'novapad:connect') {
            const port = e.ports[0]
            port.onmessage = (m) => { document.body.dataset.reply = m.data }
            port.postMessage('hello')
          }
        })`
      )
      await page.evaluate(() => (window as unknown as { api: { plugin: { reload: () => Promise<unknown> } } }).api.plugin.reload())
    })

    const view = page.getByTestId('plugin-view')
    const frameBody = page.frameLocator('[data-testid="plugin-view-frame"]').locator('body')

    await test.step('reveal() opens the sidebar on the view; it gets the theme and a working port', async () => {
      await electronApp.evaluate(() => (globalThis as unknown as ViewGlobals).__viewHandle.reveal())
      await expect(view).toBeVisible({ timeout: 3_000 })
      await expect(view.getByText('Demo view')).toBeVisible()
      await expect(frameBody).toHaveAttribute('data-theme', 'dark', { timeout: 3_000 })
      await expect(frameBody).toHaveAttribute('data-reply', 'hi from plugin', { timeout: 3_000 })
    })

    await test.step('closing the panel closes the plugin port, without deactivating the plugin', async () => {
      await view.getByRole('button', { name: 'Close' }).click()
      await expect(view).toHaveCount(0)
      await expect
        .poll(() => electronApp.evaluate(() => (globalThis as unknown as ViewGlobals).__closes), { timeout: 5_000 })
        .toBe(1)
      expect(await electronApp.evaluate(() => (globalThis as unknown as ViewGlobals).__deactivated)).toBe(false)
    })

    await test.step('opening it again connects a fresh port', async () => {
      await electronApp.evaluate(() => (globalThis as unknown as ViewGlobals).__viewHandle.reveal())
      await expect(frameBody).toHaveAttribute('data-reply', 'hi from plugin', { timeout: 3_000 })
      expect(await electronApp.evaluate(() => (globalThis as unknown as ViewGlobals).__connects)).toBe(2)
    })

    await test.step('disabling the plugin while its panel is open deactivates it and leaves the panel', async () => {
      await page.evaluate(() =>
        (window as unknown as { api: { plugin: { disable: (n: string) => Promise<unknown> } } }).api.plugin.disable('e2e-view-plugin')
      )
      await expect(view).toHaveCount(0, { timeout: 3_000 })
      expect(await electronApp.evaluate(() => (globalThis as unknown as ViewGlobals).__deactivated)).toBe(true)
      await expect
        .poll(() => electronApp.evaluate(() => (globalThis as unknown as ViewGlobals).__closes), { timeout: 5_000 })
        .toBe(2)
    })
  })

  test('PLG-Startup — a plugin installed before launch is in the Plugins menu and opens its panel', async () => {
    // Start-up loading runs before the renderer listens for 'plugin:add-menu-item', so a plugin
    // that is already installed has to reach the in-window menu another way (plugin:menu-items).
    const userDataDir = makeUserDataDir()
    writePlugin(
      userDataDir,
      'e2e-startup-plugin',
      { version: '1.0.0' },
      `exports.activate = function (api) {
        const view = api.ui.registerSidebarView({ id: 'panel', title: 'Startup Panel', entry: 'view/index.html', onConnect: () => {} })
        api.ui.addMenuItem({ label: 'Open Startup Panel', callback: () => view.reveal() })
      }`
    )
    fs.mkdirSync(path.join(userDataDir, 'plugins', 'e2e-startup-plugin', 'view'))
    fs.writeFileSync(path.join(userDataDir, 'plugins', 'e2e-startup-plugin', 'view', 'index.html'), '<p>startup view</p>')
    const { app, page } = await launchApp(userDataDir)
    try {
      await test.step('the Plugins menu lists the item the plugin added while NovaPad started', async () => {
        await page.getByTestId('menubar').getByText('Plugins', { exact: true }).click()
        const pluginSubmenu = page.getByRole('menuitem', { name: /^e2e-startup-plugin/ })
        await expect(pluginSubmenu).toBeVisible({ timeout: 2_000 })
        await pluginSubmenu.hover()
        await expect(page.getByRole('menuitem', { name: /^Open Startup Panel/ })).toHaveCount(1)
      })

      await test.step('the item opens the plugin panel in the sidebar', async () => {
        await page.getByRole('menuitem', { name: /^Open Startup Panel/ }).click()
        await expect(page.getByTestId('plugin-view')).toBeVisible({ timeout: 5_000 })
        await expect(page.getByTestId('plugin-view').getByText('Startup Panel')).toBeVisible()
      })
    } finally {
      await app.close()
      fs.rmSync(userDataDir, { recursive: true, force: true })
    }
  })

  test('PLG-IPC — toast, menu item, insert/get text, get path', async ({ electronApp, page }) => {
    await test.step('editor-get-path replies null for the untitled buffer', async () => {
      const reply = await requestReply(electronApp, 'plugin:editor-get-path')
      expect(reply).toBeNull()
    })

    await test.step('ui:show-toast shows a toast', async () => {
      await sendIPC(electronApp, 'ui:show-toast', 'Hello from plugin!', 'info')
      await expect(page.getByText('Hello from plugin!')).toBeVisible({ timeout: 2_000 })
    })

    await test.step('plugin:add-menu-item is handled without error', async () => {
      await sendIPC(electronApp, 'plugin:add-menu-item', 'my-plugin', 'Do Something')
      await page.waitForTimeout(300)
      await expect(page.getByText(/error/i)).not.toBeVisible()
      await expect(page.locator('.monaco-editor textarea')).toBeVisible()
    })

    await test.step('plugin:insert-text inserts text at the cursor', async () => {
      await page.locator('.monaco-editor textarea').first().focus()
      await sendIPC(electronApp, 'plugin:insert-text', 'test-plugin', 'PLUGIN_INSERTED')
      await expect(page.locator('.monaco-editor .view-line').first()).toContainText('PLUGIN_INSERTED')
    })

    await test.step('plugin:editor-get-text replies with the buffer content', async () => {
      await setEditorText(page, 'hello plugin world')
      await expect(page.locator('.monaco-editor .view-line').first()).toHaveText('hello plugin world')
      const reply = await requestReply(electronApp, 'plugin:editor-get-text')
      expect(reply).toContain('hello plugin world')
    })
  })
})
