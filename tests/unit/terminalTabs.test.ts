import { describe, it, expect, vi } from 'vitest'
import { createTerminalTabs, fitSize, isCtrlC, type TabsState } from '../../src/renderer/src/components/Terminal/terminalTabs'
import { MAX_TERMINALS, type TerminalEvent, type TerminalRequest } from '../../src/shared/terminal'

// The terminal panel's logic. Its xterms and the IPC channel are the faked boundaries.

type Listener<T> = (value: T) => void

function fakeTerminal(cols = 80, rows = 24) {
  let onData: Listener<string> = () => {}
  let onResize: Listener<{ cols: number; rows: number }> = () => {}
  return {
    cols,
    rows,
    write: vi.fn((_text: string, _done?: () => void) => {}),
    onData: vi.fn((cb: Listener<string>) => {
      onData = cb
      return { dispose: vi.fn() }
    }),
    onResize: vi.fn((cb: Listener<{ cols: number; rows: number }>) => {
      onResize = cb
      return { dispose: vi.fn() }
    }),
    type: (data: string) => onData(data),
    resized: (size: { cols: number; rows: number }) => onResize(size)
  }
}

function setup() {
  const terminals = new Map<string, ReturnType<typeof fakeTerminal>>()
  const closed: string[] = []
  const sent: TerminalRequest[] = []
  const shown: TabsState[] = []
  const tabs = createTerminalTabs({
    send: (message) => sent.push(message),
    openTab: (sessionId) => {
      const terminal = fakeTerminal()
      terminals.set(sessionId, terminal)
      return terminal
    },
    closeTab: (sessionId) => closed.push(sessionId),
    onChange: (state) => shown.push(state)
  })
  const add = (n: number) => tabs.receive({ type: 'added', sessionId: `s${n}`, title: `pwsh ${n}` })
  return { tabs, add, terminals, closed, sent, shown }
}

/** One open tab, s1, and what its terminal was told to write. */
function oneTab() {
  const ctx = setup()
  ctx.add(1)
  const terminal = ctx.terminals.get('s1')!
  return {
    ...ctx,
    terminal,
    receive: (event: Record<string, unknown>) => ctx.tabs.receive({ sessionId: 's1', ...event } as TerminalEvent),
    written: () => terminal.write.mock.calls.join('')
  }
}

const occurrences = (text: string, part: string) => text.split(part).length - 1

describe('terminal tab', () => {
  it('starts a shell at the terminal size when the session is idle', () => {
    const { receive, sent } = oneTab()

    receive({ type: 'state', status: 'idle', exitCode: null, error: null })

    expect(sent).toEqual([{ type: 'start', sessionId: 's1', cols: 80, rows: 24 }])
  })

  it('sizes a running shell to this panel instead of starting another', () => {
    const { receive, sent } = oneTab()

    receive({ type: 'state', status: 'running', exitCode: null, error: null })

    expect(sent).toEqual([{ type: 'resize', sessionId: 's1', cols: 80, rows: 24 }])
  })

  it("writes the shell's output to the terminal unchanged, escape sequences included", () => {
    const { receive, terminal } = oneTab()
    const banner = 'PowerShell 7.5.0\r\n\x1b[32;1mPS C:\\Users\\me> \x1b[0m'

    receive({ type: 'data', data: banner })

    expect(terminal.write).toHaveBeenCalledWith(banner)
  })

  it('draws a replay without sending the answers xterm gives to its old queries', () => {
    const { receive, terminal, sent } = oneTab()
    terminal.write.mockImplementation((text: string, done?: () => void) => {
      if (text === 'old\x1b[6n') terminal.type('\x1b[1;4R')
      done?.()
    })

    receive({ type: 'replay', data: 'old\x1b[6n' })
    expect(sent).toEqual([])

    terminal.type('x')
    expect(sent).toEqual([{ type: 'input', sessionId: 's1', data: 'x' }])
  })

  it('puts the notice of an ended session under its replayed output', () => {
    const { receive, written } = oneTab()

    receive({ type: 'replay', data: 'old output' })
    receive({ type: 'state', status: 'exited', exitCode: 1, error: null })

    expect(written()).toMatch(/old output[^]*PowerShell exited with code 1\./)
  })

  it.each([
    ['idle', 'start'],
    ['running', 'resize']
  ])('answers the state %s with %s though a replay is still being drawn', (status, type) => {
    const { receive, sent } = oneTab()

    receive({ type: 'replay', data: 'old output' }) // The fake never reports it drawn.
    receive({ type: 'state', status, exitCode: null, error: null })

    expect(sent).toEqual([{ type, sessionId: 's1', cols: 80, rows: 24 }])
  })

  it('sends every keystroke as input, control keys included, and the new size on a resize', () => {
    const { terminal, sent } = oneTab()

    terminal.type('l')
    terminal.type('\x1b[D')
    terminal.cols = 64
    terminal.resized({ cols: 64, rows: 24 })

    expect(sent).toEqual([
      { type: 'input', sessionId: 's1', data: 'l' },
      { type: 'input', sessionId: 's1', data: '\x1b[D' },
      { type: 'resize', sessionId: 's1', cols: 64, rows: 24 }
    ])
  })

  it('shows why a shell did not start, once, though state and event both carry the error', () => {
    const { receive, written } = oneTab()
    const error = { code: 'PWSH_NOT_FOUND', message: 'PowerShell 7 (pwsh) not found.\nInstall PowerShell 7.' }
    receive({ type: 'state', status: 'idle', exitCode: null, error: null })

    receive({ type: 'state', status: 'error', exitCode: null, error })
    receive({ type: 'error', error })

    // xterm moves down without returning to column 0 on a bare \n.
    expect(occurrences(written(), 'PowerShell 7 (pwsh) not found.\r\nInstall PowerShell 7.')).toBe(1)
  })

  it('shows one notice when the running shell exits, with its code or signal', () => {
    for (const [exit, notice] of [
      [{ exitCode: 3, signal: null }, 'PowerShell exited with code 3.'],
      [{ exitCode: 0, signal: '9' }, 'PowerShell was ended by 9.']
    ] as const) {
      const { receive, written } = oneTab()
      receive({ type: 'state', status: 'running', exitCode: null, error: null })

      receive({ type: 'state', status: 'exited', exitCode: exit.exitCode, error: null })
      receive({ type: 'exit', ...exit })

      expect(occurrences(written(), 'PowerShell ')).toBe(1)
      expect(written()).toContain(notice)
    }
  })

  it('shows the error or exit of a session that ended before the window reloaded, without starting it', () => {
    const error = { code: 'PWSH_NOT_FOUND', message: 'PowerShell 7 (pwsh) not found.' }
    const failed = oneTab()
    const exited = oneTab()

    failed.receive({ type: 'state', status: 'error', exitCode: null, error })
    exited.receive({ type: 'state', status: 'exited', exitCode: 1, error: null })

    expect(failed.written()).toContain('PowerShell 7 (pwsh) not found.')
    expect(exited.written()).toContain('PowerShell exited with code 1.')
    expect([...failed.sent, ...exited.sent]).toEqual([])
  })
})

describe('terminal tabs', () => {
  it('opens a tab for each added session and makes the newest one active', () => {
    const { add, shown } = setup()

    add(1)
    add(2)

    expect(shown.at(-1)).toEqual({
      tabs: [
        { sessionId: 's1', title: 'pwsh 1' },
        { sessionId: 's2', title: 'pwsh 2' }
      ],
      activeId: 's2'
    })
  })

  it("hands a session's messages to its own tab only", () => {
    const { tabs, add, terminals } = setup()
    add(1)
    add(2)

    tabs.receive({ type: 'data', sessionId: 's1', data: 'one' })

    expect(terminals.get('s1')?.write).toHaveBeenCalledWith('one')
    expect(terminals.get('s2')?.write).not.toHaveBeenCalled()
  })

  it('asks for a new session, and ends only the active one', () => {
    const { tabs, add, sent } = setup()
    add(1)
    add(2)
    tabs.select('s1')

    tabs.newSession()
    tabs.endSession()

    expect(sent).toEqual([{ type: 'new' }, { type: 'kill', sessionId: 's1' }])
  })

  it('switches the active tab on select, and ignores an unknown one', () => {
    const { tabs, add, shown } = setup()
    add(1)
    add(2)

    tabs.select('s1')
    tabs.select('s9')

    expect(shown.at(-1)?.activeId).toBe('s1')
  })

  it('removes the tab of a closed session and activates its neighbour', () => {
    const { tabs, add, shown, closed } = setup()
    for (const n of [1, 2, 3]) add(n)

    tabs.receive({ type: 'closed', sessionId: 's3' })
    expect(shown.at(-1)?.activeId).toBe('s2')
    tabs.receive({ type: 'closed', sessionId: 's1' })
    expect(shown.at(-1)?.activeId).toBe('s2')
    tabs.receive({ type: 'closed', sessionId: 's2' })

    expect(closed).toEqual(['s3', 's1', 's2'])
    expect(shown.at(-1)).toEqual({ tabs: [], activeId: null })
  })

  it(`asks for no more than ${MAX_TERMINALS} sessions`, () => {
    const { tabs, add, sent } = setup()
    for (let n = 1; n <= MAX_TERMINALS; n += 1) add(n)

    tabs.newSession()

    expect(sent).toEqual([])
  })

  it('ignores events of sessions it has no tab for, and a session added twice', () => {
    const { tabs, add, shown } = setup()

    tabs.receive({ type: 'data', sessionId: 's9', data: 'x' })
    tabs.receive({ type: 'closed', sessionId: 's9' })
    add(1)
    add(1)

    expect(shown).toHaveLength(1)
  })
})

describe('isCtrlC', () => {
  const ctrlC = { type: 'keydown', keyCode: 67, ctrlKey: true, shiftKey: false, altKey: false, metaKey: false }

  it('is the press of Ctrl+C with no other modifier', () => {
    expect(isCtrlC(ctrlC)).toBe(true)
    for (const other of [{ type: 'keyup' }, { keyCode: 86 }, { ctrlKey: false }, { shiftKey: true }, { altKey: true }, { metaKey: true }]) {
      expect(isCtrlC({ ...ctrlC, ...other })).toBe(false)
    }
  })
})

describe('fitSize', () => {
  it('fits whole cells into the panel area', () => {
    expect(fitSize({ width: 405, height: 302 }, { width: 8, height: 17 })).toEqual({ cols: 50, rows: 17 })
  })

  it('keeps the size within the 1–1000 cells the session accepts', () => {
    expect(fitSize({ width: 0, height: 3 }, { width: 8, height: 17 })).toEqual({ cols: 1, rows: 1 })
    expect(fitSize({ width: 9000, height: 20000 }, { width: 8, height: 17 })).toEqual({ cols: 1000, rows: 1000 })
  })

  it('gives no size while the cell has not been measured yet', () => {
    expect(fitSize({ width: 405, height: 302 }, { width: 0, height: 0 })).toBeNull()
  })
})
