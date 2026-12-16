import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

// Electron boundary: the loader only needs app.getPath and ipcMain here.
const electron = vi.hoisted(() => ({ userData: '' }))

vi.mock('electron', () => ({
  app: { getPath: () => electron.userData },
  ipcMain: { on: vi.fn(), once: vi.fn(), handle: vi.fn() },
  BrowserWindow: class {}
}))
vi.mock('../../src/main/menu', () => ({ addPluginMenuItem: vi.fn(), removePluginMenuItem: vi.fn() }))

import { PluginLoader } from '../../src/main/plugins/PluginLoader'

/** Writes a plugin whose index.js runs `body` inside activate(api). */
function writePlugin(name: string, body: string): void {
  const dir = path.join(electron.userData, 'plugins', name)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0' }))
  fs.writeFileSync(path.join(dir, 'index.js'), `module.exports = { activate(api) { ${body} } }`)
}

function makeWindow() {
  return { webContents: { send: vi.fn() }, isDestroyed: () => false }
}

describe('PluginLoader menu items', () => {
  let loader: PluginLoader
  let win: ReturnType<typeof makeWindow>

  beforeEach(() => {
    electron.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'novapad-menu-items-'))
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    loader = new PluginLoader()
    win = makeWindow()
  })

  afterEach(() => {
    fs.rmSync(electron.userData, { recursive: true, force: true })
    vi.restoreAllMocks()
  })

  // The menu items arrive in the renderer as 'plugin:add-menu-item' pushes, but start-up loading
  // runs before the renderer listens, so the renderer has to be able to ask for them.
  it('lists the menu items plugins add while loading at start-up, for the renderer to fetch', () => {
    writePlugin('demo', `api.ui.addMenuItem({ label: 'Run demo', callback: () => {} })`)
    writePlugin('plain', '')

    loader.loadAll(win as never)

    expect(loader.getMenuItems()).toEqual([{ pluginName: 'demo', label: 'Run demo' }])
  })

  it('does not list the menu items of a plugin whose activate() throws after adding them', () => {
    writePlugin('broken', `api.ui.addMenuItem({ label: 'Broken', callback: () => {} }); throw new Error('boom')`)

    loader.loadAll(win as never)

    expect(loader.getMenuItems()).toEqual([])
  })

  it('stops listing the menu items of a plugin once it is disabled', () => {
    writePlugin('demo', `api.ui.addMenuItem({ label: 'Run demo', callback: () => {} })`)
    loader.loadAll(win as never)

    loader.disablePlugin('demo')

    expect(loader.getMenuItems()).toEqual([])
  })

  it('lists each menu item once after all plugins are reloaded', () => {
    writePlugin('demo', `api.ui.addMenuItem({ label: 'Run demo', callback: () => {} })`)
    loader.loadAll(win as never)

    loader.reloadAll()

    expect(loader.getMenuItems()).toEqual([{ pluginName: 'demo', label: 'Run demo' }])
  })
})
