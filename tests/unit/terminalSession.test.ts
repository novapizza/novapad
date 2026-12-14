import { describe, it, expect, vi } from 'vitest'
import {
  createTerminalSession,
  SCROLLBACK_MAX_CHARS,
  type TerminalApi,
  type TerminalView,
  type TerminalStartReply,
  type TerminalDataEvent,
  type TerminalExitEvent,
  type TerminalErrorEvent
} from '../../src/renderer/src/utils/terminalSession'

// The IPC channel to the shell backend, faked: records what the view sends and lets
// the test push terminal:data / terminal:exit / terminal:error events.
function fakeApi(reply: TerminalStartReply = {
  ok: true, sessionId: 's1', pid: 42, cwd: 'C:\\work', shellPath: 'C:\\pwsh.exe'
}) {
  const dataListeners: ((p: TerminalDataEvent) => void)[] = []
  const exitListeners: ((p: TerminalExitEvent) => void)[] = []
  const errorListeners: ((p: TerminalErrorEvent) => void)[] = []
  const api = {
    start: vi.fn(async () => reply),
    input: vi.fn(),
    resize: vi.fn(),
    dispose: vi.fn(async () => {}),
    onData: (cb: (p: TerminalDataEvent) => void) => { dataListeners.push(cb); return () => {} },
    onExit: (cb: (p: TerminalExitEvent) => void) => { exitListeners.push(cb); return () => {} },
    onError: (cb: (p: TerminalErrorEvent) => void) => { errorListeners.push(cb); return () => {} }
  } satisfies TerminalApi
  return {
    api,
    emitData: (p: TerminalDataEvent) => dataListeners.forEach((cb) => cb(p)),
    emitExit: (p: TerminalExitEvent) => exitListeners.forEach((cb) => cb(p)),
    emitError: (p: TerminalErrorEvent) => errorListeners.forEach((cb) => cb(p))
  }
}

// The terminal rendering component, faked: records what is written and lets the
// test type keys and resize the panel.
function fakeView(cols = 80, rows = 24) {
  let inputCb: ((data: string) => void) | null = null
  let resizeCb: ((size: { cols: number; rows: number }) => void) | null = null
  const view = {
    cols,
    rows,
    write: vi.fn(),
    onInput: (cb: (data: string) => void) => { inputCb = cb; return () => { inputCb = null } },
    onResize: (cb: (size: { cols: number; rows: number }) => void) => {
      resizeCb = cb
      return () => { resizeCb = null }
    }
  } satisfies TerminalView
  return {
    view,
    type: (data: string) => inputCb?.(data),
    resizeTo: (c: number, r: number) => resizeCb?.({ cols: c, rows: r }),
    written: () => view.write.mock.calls.map((c) => c[0]).join('')
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0))

describe('createTerminalSession', () => {
  it('sends start with the panel size and the workspace folder when opened', async () => {
    const { api } = fakeApi()
    const session = createTerminalSession(api, () => 'C:\\work')
    session.attach(fakeView(100, 30).view)
    await flush()
    expect(api.start).toHaveBeenCalledWith({ cwd: 'C:\\work', cols: 100, rows: 30 })
  })

  it('renders data out of its own session and ignores other sessions', async () => {
    const backend = fakeApi()
    const v = fakeView()
    createTerminalSession(backend.api, () => null).attach(v.view)
    await flush()
    backend.emitData({ sessionId: 's1', data: 'PowerShell 7.5.0\r\nPS C:\\work> ' })
    backend.emitData({ sessionId: 'other', data: 'not mine' })
    expect(v.written()).toBe('PowerShell 7.5.0\r\nPS C:\\work> ')
  })

  it('sends keystrokes as data in', async () => {
    const { api } = fakeApi()
    const v = fakeView()
    createTerminalSession(api, () => null).attach(v.view)
    await flush()
    v.type('dir\r')
    expect(api.input).toHaveBeenCalledWith({ sessionId: 's1', data: 'dir\r' })
  })

  it('drops keystrokes typed before the session has started', () => {
    const { api } = fakeApi()
    const v = fakeView()
    createTerminalSession(api, () => null).attach(v.view)
    v.type('x')
    expect(api.input).not.toHaveBeenCalled()
  })

  it('sends resize when the panel size changes', async () => {
    const { api } = fakeApi()
    const v = fakeView()
    createTerminalSession(api, () => null).attach(v.view)
    await flush()
    v.resizeTo(120, 40)
    expect(api.resize).toHaveBeenCalledWith({ sessionId: 's1', cols: 120, rows: 40 })
  })

  it('shows the exit code in the panel and stops sending input', async () => {
    const backend = fakeApi()
    const v = fakeView()
    const session = createTerminalSession(backend.api, () => null)
    session.attach(v.view)
    await flush()
    backend.emitExit({ sessionId: 's1', exitCode: 3, signal: null })
    v.type('x')
    expect(v.written()).toContain('[Process exited with code 3]')
    expect(session.getState().status).toBe('exited')
    expect(backend.api.input).not.toHaveBeenCalled()
  })

  it('shows a failed start in the panel', async () => {
    const { api } = fakeApi({
      ok: false,
      error: { code: 'PWSH_NOT_FOUND', message: 'PowerShell 7 (pwsh) not found.' }
    })
    const v = fakeView()
    const session = createTerminalSession(api, () => null)
    session.attach(v.view)
    await flush()
    expect(v.written()).toContain('PowerShell 7 (pwsh) not found.')
    expect(session.getState().status).toBe('error')
  })

  it('shows a start call that throws in the panel', async () => {
    const { api } = fakeApi()
    api.start.mockRejectedValueOnce(new Error("No handler registered for 'terminal:start'"))
    const v = fakeView()
    const session = createTerminalSession(api, () => null)
    session.attach(v.view)
    await flush()
    expect(v.written()).toContain("No handler registered for 'terminal:start'")
    expect(session.getState().status).toBe('error')
  })

  it('shows an error event of its session in the panel', async () => {
    const backend = fakeApi()
    const v = fakeView()
    createTerminalSession(backend.api, () => null).attach(v.view)
    await flush()
    backend.emitError({ sessionId: 's1', error: { code: 'SPAWN_FAILED', message: 'spawn failed' } })
    expect(v.written()).toContain('spawn failed')
  })

  it('sends dispose when the panel is closed', async () => {
    const { api } = fakeApi()
    const session = createTerminalSession(api, () => null)
    session.attach(fakeView().view)
    await flush()
    await session.close()
    expect(api.dispose).toHaveBeenCalledWith({ sessionId: 's1' })
    expect(session.getState().status).toBe('idle')
  })

  it('disposes a session that finishes starting after the panel was closed', async () => {
    const { api } = fakeApi()
    const session = createTerminalSession(api, () => null)
    session.attach(fakeView().view)
    await session.close()
    await flush()
    expect(api.dispose).toHaveBeenCalledWith({ sessionId: 's1' })
    expect(session.getState()).toMatchObject({ status: 'idle', sessionId: null })
  })

  it('keeps the session when the view detaches and replays its output on re-attach', async () => {
    const backend = fakeApi()
    const session = createTerminalSession(backend.api, () => null)
    const first = fakeView()
    session.attach(first.view)
    await flush()
    backend.emitData({ sessionId: 's1', data: 'PS C:\\> ' })
    session.detach()
    first.type('ignored')
    backend.emitData({ sessionId: 's1', data: 'more' })

    const second = fakeView(90, 20)
    session.attach(second.view)
    await flush()
    expect(backend.api.dispose).not.toHaveBeenCalled()
    expect(backend.api.input).not.toHaveBeenCalled()
    expect(backend.api.start).toHaveBeenCalledTimes(1)
    expect(second.written()).toBe('PS C:\\> more')
    expect(backend.api.resize).toHaveBeenCalledWith({ sessionId: 's1', cols: 90, rows: 20 })
  })

  it('keeps only the newest output in a bounded scrollback', async () => {
    const backend = fakeApi()
    const session = createTerminalSession(backend.api, () => null)
    session.attach(fakeView().view)
    await flush()
    backend.emitData({ sessionId: 's1', data: 'a'.repeat(SCROLLBACK_MAX_CHARS) })
    backend.emitData({ sessionId: 's1', data: 'END' })
    session.detach()
    const again = fakeView()
    session.attach(again.view)
    expect(again.written()).toHaveLength(SCROLLBACK_MAX_CHARS)
    expect(again.written().endsWith('END')).toBe(true)
  })
})
