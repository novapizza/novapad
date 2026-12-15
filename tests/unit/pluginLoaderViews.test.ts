import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

// Electron boundary: the loader only needs app.getPath, ipcMain and MessageChannelMain here.
const electron = vi.hoisted(() => {
  class FakePort {
    closed = false
    private listeners: Array<() => void> = []
    close(): void { this.closed = true }
    on(_event: string, listener: () => void): void { this.listeners.push(listener) }
    start(): void {}
    postMessage(): void {}
  }
  return {
    userData: '',
    FakePort,
    channels: [] as Array<{ port1: InstanceType<typeof FakePort>; port2: InstanceType<typeof FakePort> }>
  }
})

vi.mock('electron', () => ({
  app: { getPath: () => electron.userData },
  ipcMain: { on: vi.fn(), once: vi.fn(), handle: vi.fn() },
  BrowserWindow: class {},
  MessageChannelMain: class {
    port1 = new electron.FakePort()
    port2 = new electron.FakePort()
    constructor() { electron.channels.push(this) }
  }
}))
vi.mock('../../src/main/menu', () => ({ addPluginMenuItem: vi.fn(), removePluginMenuItem: vi.fn() }))

import { PluginLoader } from '../../src/main/plugins/PluginLoader'

/** Writes a plugin whose index.js runs `body` inside activate(api). */
function writePlugin(name: string, body: string, deactivate = ''): string {
  const dir = path.join(electron.userData, 'plugins', name)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0' }))
  fs.writeFileSync(
    path.join(dir, 'index.js'),
    `module.exports = {
      activate(api) { globalThis.__pluginApi = api; ${body} },
      deactivate() { globalThis.__deactivated = (globalThis.__deactivated || 0) + 1; ${deactivate} }
    }`
  )
  return dir
}

const VIEW = `api.ui.registerSidebarView({ id: 'terminal', title: 'Terminal', entry: 'view/index.html', onConnect: (port) => { globalThis.__connected = port } })`

function makeWindow() {
  return { webContents: { send: vi.fn() }, isDestroyed: () => false }
}

describe('PluginLoader sidebar views', () => {
  let loader: PluginLoader
  let win: ReturnType<typeof makeWindow>

  beforeEach(() => {
    electron.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'novapad-views-'))
    electron.channels.length = 0
    const g = globalThis as Record<string, unknown>
    delete g.__pluginApi
    delete g.__deactivated
    delete g.__connected
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    loader = new PluginLoader()
    win = makeWindow()
  })

  afterEach(() => {
    fs.rmSync(electron.userData, { recursive: true, force: true })
    vi.restoreAllMocks()
  })

  it('lets an activating plugin register a view, which main then lists and serves', () => {
    const dir = writePlugin('pwsh-terminal', VIEW)
    loader.loadAll(win as never)

    expect(loader.views.list()).toEqual([
      { pluginName: 'pwsh-terminal', viewId: 'terminal', title: 'Terminal', url: 'novapad-plugin://pwsh-terminal/view/index.html' }
    ])
    expect(loader.getViewRoot('pwsh-terminal')).toBe(dir)
    expect(win.webContents.send).toHaveBeenCalledWith('plugin:views-changed')
  })

  // The menu items arrive in the renderer as 'plugin:add-menu-item' pushes, but start-up loading
  // runs before the renderer listens, so the renderer has to be able to ask for them.
  it('lists the menu items plugins add while loading at start-up, for the renderer to fetch', () => {
    writePlugin('pwsh-terminal', `api.ui.addMenuItem({ label: 'PowerShell Terminal', callback: () => {} })`)
    writePlugin('plain', '')

    loader.loadAll(win as never)

    expect(loader.getMenuItems()).toEqual([{ pluginName: 'pwsh-terminal', label: 'PowerShell Terminal' }])
  })

  it('does not list the menu items of a plugin whose activate() throws after adding them', () => {
    writePlugin('broken', `api.ui.addMenuItem({ label: 'Broken', callback: () => {} }); throw new Error('boom')`)

    loader.loadAll(win as never)

    expect(loader.getMenuItems()).toEqual([])
  })

  it('stops listing the menu items of a plugin once it is disabled', () => {
    writePlugin('pwsh-terminal', `api.ui.addMenuItem({ label: 'PowerShell Terminal', callback: () => {} })`)
    loader.loadAll(win as never)

    loader.disablePlugin('pwsh-terminal')

    expect(loader.getMenuItems()).toEqual([])
  })

  it('does not serve a plugin that registered no view', () => {
    writePlugin('plain', '')
    loader.loadAll(win as never)
    expect(loader.getViewRoot('plain')).toBeNull()
  })

  it('reveal() sends plugin:reveal-view to the renderer', () => {
    writePlugin('pwsh-terminal', `globalThis.__handle = ${VIEW}`)
    loader.loadAll(win as never)
    ;(globalThis as Record<string, { reveal(): void }>).__handle.reveal()
    expect(win.webContents.send).toHaveBeenCalledWith('plugin:reveal-view', { pluginName: 'pwsh-terminal', viewId: 'terminal' })
  })

  it('hide() sends plugin:hide-view to the renderer', () => {
    writePlugin('pwsh-terminal', `globalThis.__handle = ${VIEW}`)
    loader.loadAll(win as never)
    ;(globalThis as Record<string, { hide(): void }>).__handle.hide()
    expect(win.webContents.send).toHaveBeenCalledWith('plugin:hide-view', { pluginName: 'pwsh-terminal', viewId: 'terminal' })
  })

  it('connect hands the plugin its end of a fresh channel', () => {
    writePlugin('pwsh-terminal', VIEW)
    loader.loadAll(win as never)

    const { port } = loader.views.connect({ pluginName: 'pwsh-terminal', viewId: 'terminal' })

    expect((globalThis as Record<string, unknown>).__connected).toBe(electron.channels[0].port1)
    expect(port).toBe(electron.channels[0].port2)
  })

  it('disabling a plugin while its panel is open deactivates it, closes the port and removes the view', () => {
    writePlugin('pwsh-terminal', VIEW)
    loader.loadAll(win as never)
    loader.views.connect({ pluginName: 'pwsh-terminal', viewId: 'terminal' })
    win.webContents.send.mockClear()

    loader.disablePlugin('pwsh-terminal')

    expect((globalThis as Record<string, unknown>).__deactivated).toBe(1)
    expect(electron.channels[0].port1.closed).toBe(true)
    expect(loader.views.list()).toEqual([])
    expect(loader.getViewRoot('pwsh-terminal')).toBeNull()
    expect(win.webContents.send).toHaveBeenCalledWith('plugin:views-changed')
  })

  it('re-enabling a plugin registers its view again without a duplicate error', () => {
    writePlugin('pwsh-terminal', VIEW)
    loader.loadAll(win as never)
    loader.reloadPlugin('pwsh-terminal')
    expect(loader.getPluginList()[0].error).toBeUndefined()
    expect(loader.views.list()).toHaveLength(1)
  })

  it('reloadAll drops the old views so plugins can register them again', () => {
    writePlugin('pwsh-terminal', VIEW)
    loader.loadAll(win as never)
    loader.reloadAll()
    expect(loader.getPluginList()[0].error).toBeUndefined()
    expect(loader.views.list()).toHaveLength(1)
  })

  it('reloadAll deactivates each running plugin so it can dispose its session', () => {
    writePlugin('pwsh-terminal', VIEW)
    writePlugin('broken', `throw new Error('boom')`)
    loader.loadAll(win as never)

    loader.reloadAll()

    expect((globalThis as Record<string, unknown>).__deactivated).toBe(1)
  })

  it('reinstalling an enabled plugin deactivates the old copy and registers its view again', () => {
    const installed = writePlugin('pwsh-terminal', VIEW)
    loader.loadAll(win as never)
    const source = path.join(electron.userData, 'download', 'pwsh-terminal')
    fs.cpSync(installed, source, { recursive: true })

    loader.installPlugin(source)

    expect((globalThis as Record<string, unknown>).__deactivated).toBe(1)
    expect(loader.getPluginList()[0].error).toBeUndefined()
    expect(loader.views.list()).toHaveLength(1)
  })

  it('removes the views of a plugin whose activate() throws after registering', () => {
    writePlugin('broken', `${VIEW}; throw new Error('boom')`)
    loader.loadAll(win as never)
    expect(loader.getPluginList()[0].error).toBe('boom')
    expect(loader.views.list()).toEqual([])
  })

  it('a second registration of the same view id fails inside activate()', () => {
    writePlugin('twice', `${VIEW}; ${VIEW}`)
    loader.loadAll(win as never)
    expect(loader.getPluginList()[0].error).toMatch(/already registered/)
  })

  it('api.workspace reads the pushed folder and drops listeners on disable', () => {
    writePlugin('pwsh-terminal', `globalThis.__folders = []; api.workspace.onDidChangeFolder((f) => globalThis.__folders.push(f))`)
    loader.loadAll(win as never)
    const g = globalThis as Record<string, any>

    loader.workspace.set('C:/work')
    expect(g.__pluginApi.workspace.getFolder()).toBe('C:/work')
    expect(g.__folders).toEqual(['C:/work'])

    loader.disablePlugin('pwsh-terminal')
    loader.workspace.set('C:/other')
    expect(g.__folders).toEqual(['C:/work'])
  })
})
