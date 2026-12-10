import { describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import * as plugin from '../../examples/plugins/pwsh-terminal/index'
import { PluginViewRegistry, type ViewPort } from '../../src/main/plugins/pluginViews'

const { createPlugin } = plugin

// The terminal plugin's index.js only wires NovaPad's plugin API to the session (NOT-023) and the
// view (NOT-024). The plugin API and the session are faked here; nothing else is.

const PLUGIN_DIR = path.join(__dirname, '../../examples/plugins/pwsh-terminal')

interface ViewDefinition {
  id: string
  title: string
  entry: string
  onConnect: (port: unknown) => void
}

function fakeApi() {
  const handle = { reveal: vi.fn(), dispose: vi.fn() }
  const views: ViewDefinition[] = []
  const items: { label: string; callback: () => void }[] = []
  return {
    handle,
    views,
    items,
    ui: {
      registerSidebarView: vi.fn((view: ViewDefinition) => {
        views.push(view)
        return handle
      }),
      addMenuItem: vi.fn((item: { label: string; callback: () => void }) => items.push(item))
    }
  }
}

function fakeSession() {
  return { attach: vi.fn(), dispose: vi.fn() }
}

function fakePort(): ViewPort {
  return { close: vi.fn(), on: vi.fn() }
}

describe('pwsh-terminal plugin', () => {
  it('registers one sidebar view for the terminal page on activate', () => {
    const api = fakeApi()
    createPlugin({ createSession: fakeSession }).activate(api)

    expect(api.ui.registerSidebarView).toHaveBeenCalledTimes(1)
    expect(api.views[0]).toMatchObject({ id: 'terminal', title: 'PowerShell', entry: 'view/index.html' })
  })

  it('hands every connected view port to the session', () => {
    const api = fakeApi()
    const session = fakeSession()
    createPlugin({ createSession: () => session }).activate(api)
    const port = fakePort()

    api.views[0].onConnect(port)

    expect(session.attach).toHaveBeenCalledWith(port)
  })

  it('adds a menu item that reveals the terminal view', () => {
    const api = fakeApi()
    createPlugin({ createSession: fakeSession }).activate(api)

    expect(api.items.map((i) => i.label)).toEqual(['PowerShell Terminal'])
    api.items[0].callback()
    expect(api.handle.reveal).toHaveBeenCalledTimes(1)
  })

  it('disposes the view and the session on deactivate', () => {
    const api = fakeApi()
    const session = fakeSession()
    const instance = createPlugin({ createSession: () => session })
    instance.activate(api)

    instance.deactivate()

    expect(api.handle.dispose).toHaveBeenCalledTimes(1)
    expect(session.dispose).toHaveBeenCalledTimes(1)
  })

  it('does nothing on deactivate when it was never activated', () => {
    expect(() => createPlugin({ createSession: fakeSession }).deactivate()).not.toThrow()
  })

  it('disposes only once when deactivate runs twice', () => {
    const api = fakeApi()
    const session = fakeSession()
    const instance = createPlugin({ createSession: () => session })
    instance.activate(api)

    instance.deactivate()
    instance.deactivate()

    expect(api.handle.dispose).toHaveBeenCalledTimes(1)
    expect(session.dispose).toHaveBeenCalledTimes(1)
  })

  it('registers a view the app accepts under the manifest name, with its page in the plugin folder', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'package.json'), 'utf8'))
    const registry = new PluginViewRegistry<ViewPort>({
      createChannel: () => ({ port1: fakePort(), port2: fakePort() }),
      viewsChanged: vi.fn(),
      revealView: vi.fn()
    })
    const api = {
      ui: {
        registerSidebarView: (view: ViewDefinition) => registry.register(manifest.name, view),
        addMenuItem: vi.fn()
      }
    }

    createPlugin({ createSession: fakeSession }).activate(api)

    const [view] = registry.list()
    expect(view.url).toBe(`novapad-plugin://${manifest.name}/view/index.html`)
    expect(fs.existsSync(path.join(PLUGIN_DIR, 'view', 'index.html'))).toBe(true)
  })

  it('exports activate and deactivate the way PluginLoader requires', () => {
    expect(typeof plugin.activate).toBe('function')
    expect(typeof plugin.deactivate).toBe('function')
    expect(fs.existsSync(path.join(PLUGIN_DIR, 'index.js'))).toBe(true)
  })
})
