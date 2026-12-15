import { describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import * as terminalView from '../../examples/plugins/pwsh-terminal/view/terminalView'

// The terminal page's logic (NOT-024). It talks to the plugin's session only over the view's
// MessagePort, with the port messages of NOT-020 › Changes to NOT-009's contract. The xterm
// instance and the port are the faked boundaries; the module is the real one the page loads.

const VIEW_DIR = path.join(__dirname, '../../examples/plugins/pwsh-terminal/view')

type Listener<T> = (value: T) => void

/** The part of an xterm Terminal the view uses. */
function fakeTerminal(cols = 80, rows = 24) {
  let onData: Listener<string> = () => {}
  let onResize: Listener<{ cols: number; rows: number }> = () => {}
  return {
    cols,
    rows,
    write: vi.fn(),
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

/** The view's end of a browser MessagePort. */
function fakePort() {
  const port = {
    postMessage: vi.fn(),
    onmessage: null as ((event: { data: unknown }) => void) | null,
    receive: (data: unknown) => port.onmessage?.({ data })
  }
  return port
}

function connectedView(terminal = fakeTerminal()) {
  const view = terminalView.createTerminalView({ terminal })
  const port = fakePort()
  view.connect(port)
  return { view, terminal, port }
}

describe('pwsh-terminal view', () => {
  it('asks xterm for a blinking cursor', () => {
    expect(terminalView.TERMINAL_OPTIONS.cursorBlink).toBe(true)
  })

  it('starts a session at the terminal size when the session is idle', () => {
    const { port } = connectedView(fakeTerminal(120, 30))

    port.receive({ type: 'state', status: 'idle', exitCode: null, error: null })

    expect(port.postMessage).toHaveBeenCalledWith({ type: 'start', cols: 120, rows: 30 })
  })

  it('sizes a running session to this view instead of starting another', () => {
    const { port } = connectedView(fakeTerminal(100, 40))

    port.receive({ type: 'state', status: 'running', exitCode: null, error: null })

    expect(port.postMessage.mock.calls).toEqual([[{ type: 'resize', cols: 100, rows: 40 }]])
  })

  it("writes the session's output to the terminal unchanged, escape sequences included", () => {
    const { terminal, port } = connectedView()
    const banner = 'PowerShell 7.5.0\r\n\x1b[32;1mPS C:\\Users\\me> \x1b[0m'

    port.receive({ type: 'data', data: banner })

    expect(terminal.write).toHaveBeenCalledWith(banner)
  })

  it('writes the scrollback the session replays when the view connects', () => {
    const { terminal, port } = connectedView()

    port.receive({ type: 'replay', data: 'PS C:\\> dir\r\n' })

    expect(terminal.write).toHaveBeenCalledWith('PS C:\\> dir\r\n')
  })

  it('sends every keystroke to the session as input, control keys included', () => {
    const { terminal, port } = connectedView()

    terminal.type('l')
    terminal.type('\x1b[D')
    terminal.type('\r')

    expect(port.postMessage.mock.calls).toEqual([
      [{ type: 'input', data: 'l' }],
      [{ type: 'input', data: '\x1b[D' }],
      [{ type: 'input', data: '\r' }]
    ])
  })

  it('drops keystrokes typed before the view has its port', () => {
    const terminal = fakeTerminal()
    terminalView.createTerminalView({ terminal })

    expect(() => terminal.type('a')).not.toThrow()
  })

  it('sends the new size to the session when the terminal resizes', () => {
    const { terminal, port } = connectedView()

    terminal.resized({ cols: 64, rows: 18 })

    expect(port.postMessage).toHaveBeenCalledWith({ type: 'resize', cols: 64, rows: 18 })
  })

  it("shows the session's message in the terminal when pwsh is not found", () => {
    const { terminal, port } = connectedView()
    const message = 'PowerShell 7 (pwsh) not found. Looked for C:\\p\\pwsh.exe and on PATH.\nInstall PowerShell 7.'

    port.receive({ type: 'error', error: { code: 'PWSH_NOT_FOUND', message } })

    const written = terminal.write.mock.calls.map(([text]) => text).join('')
    // xterm moves down without returning to column 0 on a bare \n.
    expect(written).toContain('PowerShell 7 (pwsh) not found. Looked for C:\\p\\pwsh.exe and on PATH.\r\nInstall PowerShell 7.')
  })

  it('shows the error again, without starting a session, when it connects to a failed session', () => {
    const { terminal, port } = connectedView()
    const error = { code: 'PWSH_NOT_FOUND', message: 'PowerShell 7 (pwsh) not found.' }

    port.receive({ type: 'state', status: 'error', exitCode: null, error })

    expect(terminal.write.mock.calls.join('')).toContain('PowerShell 7 (pwsh) not found.')
    expect(port.postMessage).not.toHaveBeenCalled()
  })

  it('tells the user when the shell exits, with its exit code', () => {
    const { terminal, port } = connectedView()

    port.receive({ type: 'exit', exitCode: 0, signal: null })

    expect(terminal.write.mock.calls.join('')).toContain('PowerShell exited with code 0.')
  })

  it('names the signal when the shell was ended by one', () => {
    const { terminal, port } = connectedView()

    port.receive({ type: 'exit', exitCode: null, signal: 'SIGKILL' })

    expect(terminal.write.mock.calls.join('')).toContain('PowerShell was ended by SIGKILL.')
  })

  it('shows that the shell has exited, without starting a session, when it connects to an exited session', () => {
    const { terminal, port } = connectedView()

    port.receive({ type: 'state', status: 'exited', exitCode: 1, error: null })

    expect(terminal.write.mock.calls.join('')).toContain('PowerShell exited with code 1.')
    expect(port.postMessage).not.toHaveBeenCalled()
  })

  // A live change arrives twice: session.js sends the new state, then the event itself. The
  // state alone is for a view that connects later; a connected view shows the event once.
  const occurrences = (text: string, part: string) => text.split(part).length - 1

  it('shows one notice when the running shell exits, from the exit event', () => {
    const { terminal, port } = connectedView()
    port.receive({ type: 'state', status: 'running', exitCode: null, error: null })

    port.receive({ type: 'state', status: 'exited', exitCode: null, error: null })
    port.receive({ type: 'exit', exitCode: null, signal: 'SIGKILL' })

    const written = terminal.write.mock.calls.join('')
    expect(occurrences(written, 'PowerShell was ended by SIGKILL.')).toBe(1)
    expect(written).not.toContain('PowerShell exited with code')
  })

  it('shows a start error once, when it follows the start the view asked for', () => {
    const { terminal, port } = connectedView()
    const error = { code: 'PWSH_NOT_FOUND', message: 'PowerShell 7 (pwsh) not found.' }
    port.receive({ type: 'state', status: 'idle', exitCode: null, error: null })

    port.receive({ type: 'state', status: 'error', exitCode: null, error })
    port.receive({ type: 'error', error })

    expect(occurrences(terminal.write.mock.calls.join(''), 'PowerShell 7 (pwsh) not found.')).toBe(1)
  })

  it("asks the session to end when the user closes the terminal from the view's own close button", () => {
    const { view, port } = connectedView()

    view.closeSession()

    expect(port.postMessage).toHaveBeenCalledWith({ type: 'kill' })
  })

  it('ignores port messages that do not match the contract', () => {
    const { terminal, port } = connectedView()

    for (const message of [null, 'hello', { type: 'toString' }, { type: 'data', data: 42 }, { type: 'error' }]) {
      expect(() => port.receive(message)).not.toThrow()
    }

    expect(terminal.write).not.toHaveBeenCalled()
    expect(port.postMessage).not.toHaveBeenCalled()
  })

  describe('tabs', () => {
    function tabbedView() {
      const terminals = new Map<string, ReturnType<typeof fakeTerminal>>()
      const closed: string[] = []
      const shown: Array<{ tabs: { sessionId: string; title: string }[]; activeId: string | null; canAdd: boolean }> = []
      const tabs = terminalView.createTabs({
        openTab: (sessionId: string) => {
          const terminal = fakeTerminal()
          terminals.set(sessionId, terminal)
          return terminal
        },
        closeTab: (sessionId: string) => closed.push(sessionId),
        showTabs: (strip: (typeof shown)[number]) => shown.push(strip)
      })
      const port = fakePort()
      tabs.connect(port)
      return { tabs, port, terminals, closed, shown, strip: () => shown.at(-1) }
    }

    it('opens a tab for each added session and makes the newest one active', () => {
      const { port, strip, terminals } = tabbedView()

      port.receive({ type: 'added', sessionId: 's1', title: 'pwsh 1' })
      port.receive({ type: 'added', sessionId: 's2', title: 'pwsh 2' })

      expect(terminals.size).toBe(2)
      expect(strip()).toEqual({
        tabs: [
          { sessionId: 's1', title: 'pwsh 1' },
          { sessionId: 's2', title: 'pwsh 2' }
        ],
        activeId: 's2',
        canAdd: true
      })
    })

    it("hands a session's messages to its own tab, and tags the tab's messages with its sessionId", () => {
      const { port, terminals } = tabbedView()
      port.receive({ type: 'added', sessionId: 's1', title: 'pwsh 1' })
      port.receive({ type: 'added', sessionId: 's2', title: 'pwsh 2' })

      port.receive({ type: 'data', sessionId: 's1', data: 'one' })
      terminals.get('s2')?.type('x')

      expect(terminals.get('s1')?.write).toHaveBeenCalledWith('one')
      expect(terminals.get('s2')?.write).not.toHaveBeenCalled()
      expect(port.postMessage).toHaveBeenLastCalledWith({ type: 'input', data: 'x', sessionId: 's2' })
    })

    it('asks for a new session, and ends only the active one', () => {
      const { tabs, port } = tabbedView()
      port.receive({ type: 'added', sessionId: 's1', title: 'pwsh 1' })
      port.receive({ type: 'added', sessionId: 's2', title: 'pwsh 2' })
      tabs.select('s1')

      tabs.newSession()
      tabs.closeSession()

      expect(port.postMessage.mock.calls).toEqual([[{ type: 'new' }], [{ type: 'kill', sessionId: 's1' }]])
    })

    it('switches the active tab on select, and ignores an unknown one', () => {
      const { tabs, port, strip } = tabbedView()
      port.receive({ type: 'added', sessionId: 's1', title: 'pwsh 1' })
      port.receive({ type: 'added', sessionId: 's2', title: 'pwsh 2' })

      tabs.select('s1')
      tabs.select('s9')

      expect(strip()?.activeId).toBe('s1')
    })

    it('removes the tab of a closed session and activates its neighbour', () => {
      const { port, strip, closed } = tabbedView()
      for (const n of [1, 2, 3]) port.receive({ type: 'added', sessionId: `s${n}`, title: `pwsh ${n}` })

      port.receive({ type: 'closed', sessionId: 's3' })
      expect(strip()?.activeId).toBe('s2')
      port.receive({ type: 'closed', sessionId: 's1' })
      expect(strip()?.activeId).toBe('s2')
      port.receive({ type: 'closed', sessionId: 's2' })

      expect(closed).toEqual(['s3', 's1', 's2'])
      expect(strip()).toEqual({ tabs: [], activeId: null, canAdd: true })
    })

    it(`allows no more than ${terminalView.MAX_TABS} tabs`, () => {
      const { tabs, port, strip } = tabbedView()
      for (let n = 1; n <= terminalView.MAX_TABS; n += 1) port.receive({ type: 'added', sessionId: `s${n}`, title: `pwsh ${n}` })

      tabs.newSession()

      expect(strip()?.canAdd).toBe(false)
      expect(port.postMessage).not.toHaveBeenCalledWith({ type: 'new' })
    })

    it('ignores session messages for unknown tabs and malformed tab messages', () => {
      const { port, terminals, shown } = tabbedView()

      for (const message of [null, { type: 'added', sessionId: 1, title: 'x' }, { type: 'added', sessionId: 's1' }, { type: 'data', sessionId: 's9', data: 'x' }, { type: 'closed', sessionId: 's9' }]) {
        expect(() => port.receive(message)).not.toThrow()
      }

      expect(terminals.size).toBe(0)
      expect(shown).toEqual([])
    })
  })

  describe('connect message', () => {
    const host = {}
    const port = fakePort()

    it("takes the port from the host's novapad:connect message", () => {
      const event = { source: host, data: { type: 'novapad:connect' }, ports: [port] }

      expect(terminalView.portFromConnectMessage(event, host)).toBe(port)
    })

    it('refuses a port from any window but the host, and any other message', () => {
      const events = [
        { source: {}, data: { type: 'novapad:connect' }, ports: [port] },
        { source: host, data: { type: 'novapad:theme', theme: 'dark' }, ports: [] },
        { source: host, data: null, ports: [port] },
        { source: host, data: { type: 'novapad:connect' }, ports: [] }
      ]

      for (const event of events) expect(terminalView.portFromConnectMessage(event, host)).toBeNull()
    })
  })

  describe('page', () => {
    const html = fs.readFileSync(path.join(VIEW_DIR, 'index.html'), 'utf8')

    it('loads the vendored xterm before the view scripts, all from the plugin folder', () => {
      const scripts = Array.from(html.matchAll(/<script src="([^"]+)"/g), (m) => m[1])

      expect(scripts).toEqual(['vendor/xterm.js', 'terminalView.js', 'main.js'])
      for (const file of ['terminalView.js', 'main.js']) expect(fs.existsSync(path.join(VIEW_DIR, file))).toBe(true)
      expect(html).toContain('<link rel="stylesheet" href="vendor/xterm.css"')
    })

    it("keeps scripts to the plugin's own files and allows the style elements xterm adds", () => {
      const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1]

      expect(csp).toContain("script-src 'self';")
      expect(csp).toContain("style-src 'self' 'unsafe-inline'")
    })

    it('has the tab strip, the new-session button and the close button that ends the session', () => {
      expect(html).toMatch(/<div[^>]*id="tabs"/)
      expect(html).toMatch(/<button[^>]*id="new-session"/)
      expect(html).toMatch(/<button[^>]*id="close-session"/)
    })
  })

  // The page's xterm comes from vendor/xterm.js, which only a staged copy of the plugin has.
  // Without it the page used to throw on `new window.Terminal` and leave a black, dead panel.
  describe('openTerminal', () => {
    it('opens xterm with the view options in the panel container', () => {
      const container = {}
      const terminal = { open: vi.fn() }
      const Terminal = vi.fn(function () {
        return terminal
      })
      const showError = vi.fn()

      const opened = terminalView.openTerminal({ Terminal, container, showError })

      expect(Terminal).toHaveBeenCalledWith(terminalView.TERMINAL_OPTIONS)
      expect(terminal.open).toHaveBeenCalledWith(container)
      expect(opened).toBe(terminal)
      expect(showError).not.toHaveBeenCalled()
    })

    it('shows a readable message instead of a black panel when xterm did not load', () => {
      const showError = vi.fn()

      const opened = terminalView.openTerminal({ Terminal: undefined, container: {}, showError })

      expect(opened).toBeNull()
      expect(showError).toHaveBeenCalledWith(expect.stringContaining('view/vendor/xterm.js'))
      expect(showError).toHaveBeenCalledWith(expect.stringContaining('scripts/stage-pwsh-terminal.mjs'))
    })

    it('shows the reason when xterm fails to open', () => {
      const Terminal = vi.fn(function () {
        return {
          open: () => {
            throw new Error('canvas unavailable')
          }
        }
      })
      const showError = vi.fn()

      expect(terminalView.openTerminal({ Terminal, container: {}, showError })).toBeNull()
      expect(showError).toHaveBeenCalledWith(expect.stringContaining('canvas unavailable'))
    })
  })

  describe('fitSize', () => {
    it('fits whole cells into the panel area', () => {
      expect(terminalView.fitSize({ width: 405, height: 302 }, { width: 8, height: 17 })).toEqual({ cols: 50, rows: 17 })
    })

    it('keeps the size within the 1–1000 cells the session accepts', () => {
      expect(terminalView.fitSize({ width: 0, height: 3 }, { width: 8, height: 17 })).toEqual({ cols: 1, rows: 1 })
      expect(terminalView.fitSize({ width: 9000, height: 20000 }, { width: 8, height: 17 })).toEqual({ cols: 1000, rows: 1000 })
    })

    it('gives no size while the cell has not been measured yet', () => {
      expect(terminalView.fitSize({ width: 405, height: 302 }, { width: 0, height: 0 })).toBeNull()
    })
  })
})
