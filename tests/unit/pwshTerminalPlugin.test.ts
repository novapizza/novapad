import { describe, it, expect, vi, afterEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import * as plugin from '../../examples/plugins/pwsh-terminal/index'
import { PluginViewRegistry, type ViewPort } from '../../src/main/plugins/pluginViews'

// The terminal plugin's index.js wires NovaPad's plugin API to its session (NOT-023) and its view
// (NOT-024). The plugin API is faked here, and so is the session where a test passes its own
// through activate's options; the other tests use the real session module.

const PLUGIN_DIR = path.join(__dirname, '../../examples/plugins/pwsh-terminal')

interface ViewDefinition {
  id: string
  title: string
  entry: string
  onConnect: (port: unknown) => void
}

function fakeApi() {
  const handle = { reveal: vi.fn(), hide: vi.fn(), dispose: vi.fn() }
  const views: ViewDefinition[] = []
  const items: { label: string; callback: () => void }[] = []
  return {
    handle,
    views,
    items,
    workspace: { getFolder: vi.fn((): string | null => null) },
    ui: {
      registerSidebarView: vi.fn((view: ViewDefinition) => {
        views.push(view)
        return handle
      }),
      addMenuItem: vi.fn((item: { label: string; callback: () => void }) => items.push(item))
    }
  }
}

// The parts of Electron's MessagePortMain the session uses; messages arrive only after start().
function fakePort() {
  const messageListeners: ((e: { data: unknown }) => void)[] = []
  let started = false
  return {
    close: vi.fn(),
    postMessage: vi.fn(),
    start: vi.fn(() => {
      started = true
    }),
    on: vi.fn((event: string, cb: (e: { data: unknown }) => void) => {
      if (event === 'message') messageListeners.push(cb)
    }),
    send(data: unknown) {
      if (started) messageListeners.forEach((cb) => cb({ data }))
    }
  }
}

// Stands in for sessions.js, whose sessions look up pwsh and load node-pty. Like the real ones, it
// reads the starting folder only once the view sends {type:'start'}.
function fakeSessionFactory() {
  const session = {
    attach: vi.fn((port: ReturnType<typeof fakePort>) => {
      port.on('message', (e: { data: unknown }) => {
        if ((e.data as { type?: string }).type === 'start') options?.getFolder()
      })
      port.start()
    }),
    dispose: vi.fn()
  }
  let options: { getFolder: () => string | null; onEnded: () => void } | undefined
  const makeSessions = vi.fn((opts: { getFolder: () => string | null; onEnded: () => void }) => {
    options = opts
    return session
  })
  return { session, makeSessions, endSession: () => options?.onEnded() }
}

describe('pwsh-terminal plugin', () => {
  // The plugin keeps its view and session at module level, as PluginLoader loads it once.
  afterEach(() => {
    plugin.deactivate()
  })

  it('registers one sidebar view for the terminal page on activate', () => {
    const api = fakeApi()
    plugin.activate(api)

    expect(api.ui.registerSidebarView).toHaveBeenCalledTimes(1)
    expect(api.views[0]).toMatchObject({ id: 'terminal', title: 'PowerShell', entry: 'view/index.html' })
  })

  it('accepts a connected view port without closing it', () => {
    const api = fakeApi()
    plugin.activate(api)
    const port = fakePort()

    expect(() => api.views[0].onConnect(port)).not.toThrow()
    expect(port.close).not.toHaveBeenCalled()
  })

  it("starts the session from the file browser's folder read through api.workspace", () => {
    const api = fakeApi()
    const { session, makeSessions } = fakeSessionFactory()
    plugin.activate(api, { makeSessions })
    const port = fakePort()
    api.views[0].onConnect(port)

    expect(session.attach).toHaveBeenCalledWith(port)
    port.send({ type: 'start', cols: 80, rows: 24 })

    expect(api.workspace.getFolder).toHaveBeenCalledTimes(1)
  })

  it('adds a menu item that reveals the terminal view', () => {
    const api = fakeApi()
    plugin.activate(api)

    expect(api.items.map((i) => i.label)).toEqual(['PowerShell Terminal'])
    api.items[0].callback()
    expect(api.handle.reveal).toHaveBeenCalledTimes(1)
  })

  it('closes the terminal panel when its last session ended', () => {
    const api = fakeApi()
    const { makeSessions, endSession } = fakeSessionFactory()
    plugin.activate(api, { makeSessions })

    endSession()

    expect(api.handle.hide).toHaveBeenCalledTimes(1)
  })

  it('disposes the view on deactivate', () => {
    const api = fakeApi()
    plugin.activate(api)

    plugin.deactivate()

    expect(api.handle.dispose).toHaveBeenCalledTimes(1)
  })

  it('ends the pwsh session on deactivate', () => {
    const { session, makeSessions } = fakeSessionFactory()
    plugin.activate(fakeApi(), { makeSessions })

    plugin.deactivate()

    expect(session.dispose).toHaveBeenCalledTimes(1)
  })

  it('does nothing on deactivate when it was never activated', () => {
    expect(() => plugin.deactivate()).not.toThrow()
  })

  it('disposes only once when deactivate runs twice', () => {
    const api = fakeApi()
    plugin.activate(api)

    plugin.deactivate()
    plugin.deactivate()

    expect(api.handle.dispose).toHaveBeenCalledTimes(1)
  })

  it('registers a view the app accepts under the manifest name, with its page in the plugin folder', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'package.json'), 'utf8'))
    const registry = new PluginViewRegistry<ViewPort>({
      createChannel: () => ({ port1: fakePort(), port2: fakePort() }),
      viewsChanged: vi.fn(),
      revealView: vi.fn(),
      hideView: vi.fn()
    })
    const api = {
      ui: {
        registerSidebarView: (view: ViewDefinition) => registry.register(manifest.name, view),
        addMenuItem: vi.fn()
      }
    }

    plugin.activate(api)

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
