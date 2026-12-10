import { describe, it, expect, vi } from 'vitest'
import {
  pluginPanelId,
  findPluginView,
  panelAfterViewsChange,
  connectPluginView,
  themeMessage,
  startFolderPush,
  VIEW_PORT_MESSAGE,
  type PluginViewInfo
} from '../../src/renderer/src/utils/pluginViews'

const VIEW: PluginViewInfo = { pluginName: 'pwsh-terminal', viewId: 'terminal', title: 'Terminal', url: 'novapad-plugin://pwsh-terminal/view/index.html' }

/** The page's window boundary: records listeners so a test can deliver message events. */
function makeWindow() {
  const listeners = new Set<(e: MessageEvent) => void>()
  const win = {
    addEventListener: vi.fn((_type: 'message', l: (e: MessageEvent) => void) => { listeners.add(l) }),
    removeEventListener: vi.fn((_type: 'message', l: (e: MessageEvent) => void) => { listeners.delete(l) }),
    deliver(event: Partial<MessageEvent>) {
      for (const l of [...listeners]) l(event as MessageEvent)
    },
    get listenerCount() { return listeners.size }
  }
  return win
}

const flush = () => new Promise((r) => setTimeout(r, 0))

describe('plugin panel ids', () => {
  it('names a plugin view panel plugin:<pluginName>/<viewId>', () => {
    expect(pluginPanelId('pwsh-terminal', 'terminal')).toBe('plugin:pwsh-terminal/terminal')
  })

  it('finds the view a panel id names, and nothing for a built-in or unknown panel', () => {
    expect(findPluginView('plugin:pwsh-terminal/terminal', [VIEW])).toBe(VIEW)
    expect(findPluginView('plugin:pwsh-terminal/other', [VIEW])).toBeUndefined()
    expect(findPluginView('files', [VIEW])).toBeUndefined()
  })

  it('falls back to the file browser when the open plugin view is gone', () => {
    expect(panelAfterViewsChange('plugin:pwsh-terminal/terminal', [])).toBe('files')
    expect(panelAfterViewsChange('plugin:pwsh-terminal/terminal', [VIEW])).toBe('plugin:pwsh-terminal/terminal')
    expect(panelAfterViewsChange('docmap', [])).toBe('docmap')
  })
})

describe('connectPluginView', () => {
  function setup(requestPort = vi.fn(async () => {})) {
    const win = makeWindow()
    const frame = { postMessage: vi.fn() }
    const cancel = connectPluginView({ requestPort, window: win, frame, pluginName: 'pwsh-terminal', viewId: 'terminal' })
    return { win, frame, requestPort, cancel }
  }

  it('asks main for a port and passes it into the iframe as novapad:connect', async () => {
    const { win, frame, requestPort } = setup()
    const port = { name: 'port2' }

    win.deliver({ source: win as never, data: { type: VIEW_PORT_MESSAGE, pluginName: 'pwsh-terminal', viewId: 'terminal' }, ports: [port as never] })

    expect(requestPort).toHaveBeenCalledTimes(1)
    expect(frame.postMessage).toHaveBeenCalledWith({ type: 'novapad:connect' }, '*', [port])
    expect(win.listenerCount).toBe(0)
  })

  it('ignores port messages that are not from the preload or are for another view', () => {
    const { win, frame } = setup()
    const port = { name: 'port2' }

    win.deliver({ source: {} as never, data: { type: VIEW_PORT_MESSAGE, pluginName: 'pwsh-terminal', viewId: 'terminal' }, ports: [port as never] })
    win.deliver({ source: win as never, data: { type: VIEW_PORT_MESSAGE, pluginName: 'pwsh-terminal', viewId: 'other' }, ports: [port as never] })
    win.deliver({ source: win as never, data: { type: 'something-else' }, ports: [port as never] })
    win.deliver({ source: win as never, data: { type: VIEW_PORT_MESSAGE, pluginName: 'pwsh-terminal', viewId: 'terminal' }, ports: [] })

    expect(frame.postMessage).not.toHaveBeenCalled()
    expect(win.listenerCount).toBe(1)
  })

  it('stops waiting for the port when cancelled (view unmounted first)', () => {
    const { win, frame, cancel } = setup()
    cancel()
    win.deliver({ source: win as never, data: { type: VIEW_PORT_MESSAGE, pluginName: 'pwsh-terminal', viewId: 'terminal' }, ports: [{} as never] })
    expect(frame.postMessage).not.toHaveBeenCalled()
    expect(win.listenerCount).toBe(0)
  })

  it('stops waiting and logs when main refuses the connect', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { win } = setup(vi.fn(async () => { throw new Error('No view registered') }))
    await flush()
    expect(win.listenerCount).toBe(0)
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})

describe('themeMessage', () => {
  it('tells the view the light/dark mode of the app theme', () => {
    expect(themeMessage('dark')).toEqual({ type: 'novapad:theme', theme: 'dark' })
    expect(themeMessage('light')).toEqual({ type: 'novapad:theme', theme: 'light' })
    expect(themeMessage('paper')).toEqual({ type: 'novapad:theme', theme: 'light' })
  })
})

describe('startFolderPush', () => {
  function makeStore(initial: string | null) {
    let state = { workspaceFolder: initial, other: 0 }
    const listeners = new Set<(s: typeof state, prev: typeof state) => void>()
    return {
      getState: () => state,
      subscribe: (l: (s: typeof state, prev: typeof state) => void) => { listeners.add(l); return () => listeners.delete(l) },
      setState(patch: Partial<typeof state>) {
        const prev = state
        state = { ...state, ...patch }
        for (const l of listeners) l(state, prev)
      }
    }
  }

  it('pushes the current folder, then every folder change, to main', () => {
    const store = makeStore('C:/start')
    const send = vi.fn()
    startFolderPush(store, send)
    store.setState({ workspaceFolder: 'C:/work' })
    store.setState({ workspaceFolder: null })
    expect(send.mock.calls).toEqual([
      ['workspace:folder-changed', 'C:/start'],
      ['workspace:folder-changed', 'C:/work'],
      ['workspace:folder-changed', null]
    ])
  })

  it('does not push when another part of the state changes, nor after stop', () => {
    const store = makeStore(null)
    const send = vi.fn()
    const stop = startFolderPush(store, send)
    send.mockClear()
    store.setState({ other: 1 })
    stop()
    store.setState({ workspaceFolder: 'C:/work' })
    expect(send).not.toHaveBeenCalled()
  })
})
