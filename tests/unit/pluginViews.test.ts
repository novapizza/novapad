import { describe, it, expect, vi } from 'vitest'
import { PluginViewRegistry, type ViewPort } from '../../src/main/plugins/pluginViews'

/** Stand-in for Electron's MessagePortMain: records close() and lets a test fire 'close'. */
class FakePort implements ViewPort {
  closed = false
  private closeListeners: Array<() => void> = []
  close(): void {
    this.closed = true
  }
  on(_event: 'close', listener: () => void): void {
    this.closeListeners.push(listener)
  }
  remoteClosed(): void {
    for (const l of this.closeListeners) l()
  }
}

function makeHost() {
  const channels: Array<{ port1: FakePort; port2: FakePort }> = []
  return {
    channels,
    createChannel: vi.fn(() => {
      const channel = { port1: new FakePort(), port2: new FakePort() }
      channels.push(channel)
      return channel
    }),
    viewsChanged: vi.fn(),
    revealView: vi.fn(),
    hideView: vi.fn()
  }
}

function makeView(overrides: Record<string, unknown> = {}) {
  return { id: 'terminal', title: 'Terminal', entry: 'view/index.html', onConnect: vi.fn(), ...overrides }
}

describe('PluginViewRegistry.register', () => {
  it('lists a registered view with its novapad-plugin:// URL and tells the renderer', () => {
    const host = makeHost()
    const registry = new PluginViewRegistry<FakePort>(host)

    registry.register('pwsh-terminal', makeView())

    expect(registry.list()).toEqual([
      { pluginName: 'pwsh-terminal', viewId: 'terminal', title: 'Terminal', url: 'novapad-plugin://pwsh-terminal/view/index.html' }
    ])
    expect(host.viewsChanged).toHaveBeenCalledTimes(1)
    expect(registry.hasViews('pwsh-terminal')).toBe(true)
    expect(registry.hasViews('other')).toBe(false)
  })

  it.each(['', 'Terminal', 'has space', 'a/b', 'x'.repeat(41)])('rejects the view id %j', (id) => {
    const registry = new PluginViewRegistry<FakePort>(makeHost())
    expect(() => registry.register('p', makeView({ id }))).toThrow(/view id/i)
  })

  it('rejects a second view with the same id from the same plugin', () => {
    const registry = new PluginViewRegistry<FakePort>(makeHost())
    registry.register('p', makeView())
    expect(() => registry.register('p', makeView())).toThrow(/already registered/i)
  })

  it('accepts the same view id from two different plugins', () => {
    const registry = new PluginViewRegistry<FakePort>(makeHost())
    registry.register('a', makeView())
    registry.register('b', makeView())
    expect(registry.list().map((v) => v.pluginName)).toEqual(['a', 'b'])
  })

  it.each(['../outside.html', '/abs/index.html', 'C:/abs/index.html', 'view/../../x.html', ''])(
    'rejects the entry %j that is not a path inside the plugin folder',
    (entry) => {
      const registry = new PluginViewRegistry<FakePort>(makeHost())
      expect(() => registry.register('p', makeView({ entry }))).toThrow(/entry/i)
    }
  )

  it('rejects a view without a title or without an onConnect function', () => {
    const registry = new PluginViewRegistry<FakePort>(makeHost())
    expect(() => registry.register('p', makeView({ title: '' }))).toThrow(/title/i)
    expect(() => registry.register('p', makeView({ onConnect: 'nope' }))).toThrow(/onConnect/i)
  })

  it('rejects a plugin whose name cannot be the host of a novapad-plugin:// URL', () => {
    const registry = new PluginViewRegistry<FakePort>(makeHost())
    expect(() => registry.register('@scope/pkg', makeView())).toThrow(/plugin name/i)
    expect(() => registry.register('MyPlugin', makeView())).toThrow(/plugin name/i)
  })
})

describe('PluginViewRegistry view handle', () => {
  it('reveal() asks the renderer to open the sidebar on the view', () => {
    const host = makeHost()
    const handle = new PluginViewRegistry<FakePort>(host).register('p', makeView())
    handle.reveal()
    expect(host.revealView).toHaveBeenCalledWith('p', 'terminal')
  })

  it('dispose() removes the view, closes its open ports and tells the renderer', () => {
    const host = makeHost()
    const registry = new PluginViewRegistry<FakePort>(host)
    const handle = registry.register('p', makeView())
    registry.connect({ pluginName: 'p', viewId: 'terminal' })

    handle.dispose()

    expect(registry.list()).toEqual([])
    expect(host.channels[0].port1.closed).toBe(true)
    expect(host.viewsChanged).toHaveBeenCalledTimes(2)
  })

  it('reveal() after dispose() does nothing', () => {
    const host = makeHost()
    const handle = new PluginViewRegistry<FakePort>(host).register('p', makeView())
    handle.dispose()
    handle.reveal()
    expect(host.revealView).not.toHaveBeenCalled()
  })

  it('hide() asks the renderer to close the sidebar on the view', () => {
    const host = makeHost()
    const handle = new PluginViewRegistry<FakePort>(host).register('p', makeView())
    handle.hide()
    expect(host.hideView).toHaveBeenCalledWith('p', 'terminal')
  })

  it('hide() after dispose() does nothing', () => {
    const host = makeHost()
    const handle = new PluginViewRegistry<FakePort>(host).register('p', makeView())
    handle.dispose()
    handle.hide()
    expect(host.hideView).not.toHaveBeenCalled()
  })
})

describe('PluginViewRegistry.connect', () => {
  it('gives port1 of a new channel to onConnect and returns port2 for the renderer', () => {
    const host = makeHost()
    const registry = new PluginViewRegistry<FakePort>(host)
    const view = makeView()
    registry.register('p', view)

    const result = registry.connect({ pluginName: 'p', viewId: 'terminal' })

    expect(view.onConnect).toHaveBeenCalledWith(host.channels[0].port1)
    expect(result).toEqual({ pluginName: 'p', viewId: 'terminal', port: host.channels[0].port2 })
  })

  it('creates a fresh channel on every mount', () => {
    const host = makeHost()
    const registry = new PluginViewRegistry<FakePort>(host)
    const view = makeView()
    registry.register('p', view)
    registry.connect({ pluginName: 'p', viewId: 'terminal' })
    registry.connect({ pluginName: 'p', viewId: 'terminal' })
    expect(host.createChannel).toHaveBeenCalledTimes(2)
    expect(view.onConnect).toHaveBeenCalledTimes(2)
  })

  it.each([null, 'p/terminal', { pluginName: 'p' }, { pluginName: 'p', viewId: 'missing' }, { pluginName: 'q', viewId: 'terminal' }])(
    'rejects a connect request %j for no registered view',
    (payload) => {
      const host = makeHost()
      const registry = new PluginViewRegistry<FakePort>(host)
      registry.register('p', makeView())
      expect(() => registry.connect(payload)).toThrow(/no view/i)
      expect(host.createChannel).not.toHaveBeenCalled()
    }
  )

  it('closes both ports and fails the request when onConnect throws', () => {
    const host = makeHost()
    const registry = new PluginViewRegistry<FakePort>(host)
    registry.register('p', makeView({ onConnect: () => { throw new Error('boom') } }))

    expect(() => registry.connect({ pluginName: 'p', viewId: 'terminal' })).toThrow(/boom/)
    expect(host.channels[0].port1.closed).toBe(true)
    expect(host.channels[0].port2.closed).toBe(true)
  })

  it('does not close again a port whose view end already closed', () => {
    const host = makeHost()
    const registry = new PluginViewRegistry<FakePort>(host)
    const handle = registry.register('p', makeView())
    registry.connect({ pluginName: 'p', viewId: 'terminal' })
    host.channels[0].port1.remoteClosed()

    handle.dispose()

    expect(host.channels[0].port1.closed).toBe(false)
  })
})

describe('PluginViewRegistry.removePlugin', () => {
  it('removes every view of that plugin only, closing their open ports', () => {
    const host = makeHost()
    const registry = new PluginViewRegistry<FakePort>(host)
    registry.register('p', makeView())
    registry.register('p', makeView({ id: 'second' }))
    registry.register('other', makeView())
    registry.connect({ pluginName: 'p', viewId: 'terminal' })
    host.viewsChanged.mockClear()

    registry.removePlugin('p')

    expect(registry.list().map((v) => `${v.pluginName}/${v.viewId}`)).toEqual(['other/terminal'])
    expect(host.channels[0].port1.closed).toBe(true)
    expect(host.viewsChanged).toHaveBeenCalledTimes(1)
  })

  it('does not tell the renderer when the plugin had no views', () => {
    const host = makeHost()
    new PluginViewRegistry<FakePort>(host).removePlugin('nothing')
    expect(host.viewsChanged).not.toHaveBeenCalled()
  })
})
