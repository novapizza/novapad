import { describe, it, expect, vi } from 'vitest'
import { registerTerminalHandlers } from '../../src/main/ipc/terminalHandlers'

// The terminal's IPC edge, with Electron faked and the fake shell of E2E runs behind it.

function setup() {
  const listeners = new Map<string, (event: { sender: unknown }, payload?: unknown) => void>()
  let quit = () => {}
  const main = { isDestroyed: () => false, send: vi.fn() }
  let current: typeof main | null = main
  registerTerminalHandlers({
    ipc: { on: (channel: string, listener: never) => void listeners.set(channel, listener) } as never,
    app: { on: (event: string, listener: () => void) => void (event === 'will-quit' && (quit = listener)) } as never,
    getMainContents: () => current as never,
    fakeShell: true
  })
  return {
    main,
    from: (sender: unknown, channel: string, payload?: unknown) => listeners.get(channel)!({ sender }, payload),
    events: () => main.send.mock.calls.map(([, event]) => event as Record<string, unknown>),
    closeWindow: () => (current = null),
    quit: () => quit()
  }
}

const START = { type: 'start', sessionId: 's1', cols: 80, rows: 24 }
const settle = () => new Promise((resolve) => setImmediate(resolve))

describe('terminal IPC', () => {
  it("starts a shell in the File Explorer's folder for the main window", async () => {
    const { main, from, events } = setup()
    from(main, 'workspace:folder-changed', process.cwd())
    from(main, 'terminal:attach')
    from(main, 'terminal:message', START)
    await settle()

    expect(main.send.mock.calls.every(([channel]) => channel === 'terminal:event')).toBe(true)
    expect(events().at(-1)).toEqual({ type: 'data', data: `fake shell 1 in ${process.cwd()}\r\n> `, sessionId: 's1' })
  })

  it('ignores every other sender', async () => {
    const { main, from, events } = setup()
    const other = { send: vi.fn() }
    from(other, 'terminal:attach')
    expect(events()).toEqual([])

    from(main, 'terminal:attach')
    const before = events().length
    from(other, 'workspace:folder-changed', process.cwd())
    from(other, 'terminal:message', START)
    from(other, 'terminal:message', { type: 'new' })
    await settle()

    expect(events()).toHaveLength(before)
    expect(other.send).not.toHaveBeenCalled()
  })

  it('lets nobody in while there is no main window', () => {
    const { from, events, closeWindow } = setup()
    closeWindow()

    expect(() => from(null, 'terminal:message', { type: 'new' })).not.toThrow()
    expect(() => from(undefined, 'terminal:attach')).not.toThrow()
    expect(events()).toEqual([])
  })

  it('keeps the last good folder when the pushed one is malformed', async () => {
    const { main, from, events } = setup()
    from(main, 'workspace:folder-changed', process.cwd())
    for (const bad of [42, '', { path: 'C:/' }, undefined]) from(main, 'workspace:folder-changed', bad)
    from(main, 'terminal:attach')
    from(main, 'terminal:message', START)
    await settle()

    expect(events().at(-1)?.data).toContain(`in ${process.cwd()}`)
  })

  it('ends the shells on quit and takes no messages afterwards', async () => {
    const { main, from, events, quit } = setup()
    from(main, 'terminal:attach')
    from(main, 'terminal:message', START)
    await settle()
    const before = events().length

    quit()
    from(main, 'terminal:message', { type: 'input', sessionId: 's1', data: 'x' })
    from(main, 'terminal:attach')
    await settle()

    expect(events()).toHaveLength(before)
  })
})
