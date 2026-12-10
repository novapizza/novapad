import { describe, it, expect, vi } from 'vitest'
import { registerPluginViewHandlers } from '../../src/main/ipc/pluginViewHandlers'

/** Fake ipcMain: keeps the registered handlers so a test can call them. */
function makeIpc() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const listeners = new Map<string, (event: unknown, ...args: unknown[]) => void>()
  return {
    handlers,
    listeners,
    handle: vi.fn((channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => { handlers.set(channel, fn) }),
    on: vi.fn((channel: string, fn: (event: unknown, ...args: unknown[]) => void) => { listeners.set(channel, fn) })
  }
}

function makeDeps(mainSender: object) {
  return {
    views: {
      list: vi.fn(() => [{ pluginName: 'p', viewId: 'v', title: 'V', url: 'novapad-plugin://p/v.html' }]),
      connect: vi.fn((_payload: unknown) => ({ pluginName: 'p', viewId: 'v', port: 'PORT2' }))
    },
    workspace: { set: vi.fn() },
    isMainWindow: (sender: unknown) => sender === mainSender
  }
}

describe('registerPluginViewHandlers', () => {
  it('plugin:views returns the registered views', async () => {
    const ipc = makeIpc()
    const deps = makeDeps({})
    registerPluginViewHandlers(ipc, deps)
    expect(await ipc.handlers.get('plugin:views')!({})).toEqual(deps.views.list())
  })

  it('plugin:view-connect posts the view end of the channel back to the asking renderer', async () => {
    const ipc = makeIpc()
    const deps = makeDeps({})
    registerPluginViewHandlers(ipc, deps)
    const sender = { postMessage: vi.fn() }

    await ipc.handlers.get('plugin:view-connect')!({ sender }, { pluginName: 'p', viewId: 'v' })

    expect(deps.views.connect).toHaveBeenCalledWith({ pluginName: 'p', viewId: 'v' })
    expect(sender.postMessage).toHaveBeenCalledWith('plugin:view-port', { pluginName: 'p', viewId: 'v' }, ['PORT2'])
  })

  it('plugin:view-connect fails the invoke when the view is unknown', async () => {
    const ipc = makeIpc()
    const deps = makeDeps({})
    deps.views.connect.mockImplementation(() => { throw new Error('No view registered') })
    registerPluginViewHandlers(ipc, deps)
    const sender = { postMessage: vi.fn() }

    expect(() => ipc.handlers.get('plugin:view-connect')!({ sender }, { pluginName: 'x', viewId: 'y' })).toThrow(/No view/)
    expect(sender.postMessage).not.toHaveBeenCalled()
  })

  it('workspace:folder-changed from the main window updates the cached folder', () => {
    const ipc = makeIpc()
    const mainSender = {}
    const deps = makeDeps(mainSender)
    registerPluginViewHandlers(ipc, deps)

    ipc.listeners.get('workspace:folder-changed')!({ sender: mainSender }, 'C:/work')

    expect(deps.workspace.set).toHaveBeenCalledWith('C:/work')
  })

  it('workspace:folder-changed from any other window is ignored', () => {
    const ipc = makeIpc()
    const deps = makeDeps({})
    registerPluginViewHandlers(ipc, deps)

    ipc.listeners.get('workspace:folder-changed')!({ sender: {} }, 'C:/evil')

    expect(deps.workspace.set).not.toHaveBeenCalled()
  })
})
