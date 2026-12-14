import { describe, it, expect, vi } from 'vitest'
import path from 'path'
import { createSession } from '../../examples/plugins/pwsh-terminal/session'
import { createPtyStarter } from '../../examples/plugins/pwsh-terminal/ptyShell'
import * as terminalView from '../../examples/plugins/pwsh-terminal/view/terminalView'

// The view (view/terminalView.js) and the session (session.js) wired end to end through one
// MessageChannel, the way PluginLoader.views.connect links them: port1 (Electron's
// MessagePortMain) goes to the session, port2 (a browser MessagePort) into the view's iframe.
// Faked boundaries only: the channel, node-pty's spawn (startShell), the filesystem lookups,
// the home folder and the xterm Terminal.

const PLUGIN_DIR = path.join(path.sep, 'plugins', 'pwsh-terminal')
const PWSH = path.join(path.sep, 'usr', 'bin', 'pwsh')
const HOME = path.join(path.sep, 'home', 'me')
const BANNER = 'PowerShell 7.7.1\r\n'
const PROMPT = `PS ${HOME}> `

/** How many times the view wrote a notice: each must appear once. */
const shown = (screen: string, notice: string) => screen.split(notice).length - 1

/** One MessageChannel. Each end queues messages until it is started, as the real ones do. */
function channel() {
  const toView: unknown[] = []
  const toSession: unknown[] = []
  const sessionListeners: Array<(event: { data: unknown }) => void> = []
  const closeListeners: Array<() => void> = []
  let sessionStarted = false

  const flushToSession = (): void => {
    if (!sessionStarted) return
    while (toSession.length) {
      const data = toSession.shift()
      sessionListeners.forEach((cb) => cb({ data }))
    }
  }
  const flushToView = (): void => {
    if (!viewPort.onmessage) return
    while (toView.length) viewPort.onmessage({ data: toView.shift() })
  }

  const sessionPort = {
    on(event: string, cb: (...args: never[]) => void) {
      if (event === 'message') sessionListeners.push(cb as (event: { data: unknown }) => void)
      if (event === 'close') closeListeners.push(cb as () => void)
    },
    start() {
      sessionStarted = true
      flushToSession()
    },
    postMessage(message: unknown) {
      toView.push(structuredClone(message))
      flushToView()
    },
    close: vi.fn(() => closeListeners.forEach((cb) => cb()))
  }

  let onmessage: ((event: { data: unknown }) => void) | null = null
  const viewPort = {
    // Setting onmessage starts a browser MessagePort.
    get onmessage() {
      return onmessage
    },
    set onmessage(cb) {
      onmessage = cb
      flushToView()
    },
    postMessage(message: unknown) {
      toSession.push(structuredClone(message))
      flushToSession()
    }
  }
  return { sessionPort, viewPort, closeView: () => closeListeners.forEach((cb) => cb()) }
}

/** The part of xterm the view uses, recording what is shown on screen. */
function fakeTerminal(cols = 80, rows = 24) {
  let onData: (data: string) => void = () => {}
  let onResize: (size: { cols: number; rows: number }) => void = () => {}
  const terminal = {
    cols,
    rows,
    screen: '',
    write: vi.fn((data: string) => {
      terminal.screen += data
    }),
    onData: (cb: (data: string) => void) => {
      onData = cb
    },
    onResize: (cb: (size: { cols: number; rows: number }) => void) => {
      onResize = cb
    },
    type: (data: string) => onData(data),
    resized: (size: { cols: number; rows: number }) => {
      terminal.cols = size.cols
      terminal.rows = size.rows
      onResize(size)
    }
  }
  return terminal
}

function fakePty() {
  const pty = {
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(() => pty.exit(null, 'SIGKILL')),
    output: (_data: string) => {},
    exit: (_code: number | null, _signal: string | null) => {}
  }
  const shell = {
    pid: 4242,
    onData: (cb: (data: string) => void) => {
      pty.output = cb
    },
    onExit: (cb: (code: number | null, signal: string | null) => void) => {
      pty.exit = cb
    },
    write: pty.write,
    resize: pty.resize,
    kill: pty.kill
  }
  return { pty, shell }
}

function plugin(overrides: Record<string, unknown> = {}) {
  const { pty, shell } = fakePty()
  const startShell = vi.fn(() => shell)
  const session = createSession({
    pluginDir: PLUGIN_DIR,
    platform: 'linux',
    arch: 'x64',
    envPath: path.dirname(PWSH),
    existsSync: (p: string) => p === PWSH,
    isDirectory: (p: string) => p === HOME,
    homedir: () => HOME,
    getFolder: () => null,
    startShell,
    ...overrides
  })
  return { session, pty, startShell }
}

/** One mount of the panel: a new channel, port1 to the session, port2 into the view. */
function openPanel(session: ReturnType<typeof createSession>, terminal = fakeTerminal()) {
  const { sessionPort, viewPort, closeView } = channel()
  session.attach(sessionPort)
  const view = terminalView.createTerminalView({ terminal })
  view.connect(viewPort)
  return { view, terminal, sessionPort, closeView }
}

describe('pwsh-terminal view and session, end to end', () => {
  it("opening the panel starts pwsh at the terminal's size, and its banner and prompt reach the view", () => {
    const { session, pty, startShell } = plugin()
    const { terminal } = openPanel(session, fakeTerminal(120, 30))

    expect(startShell).toHaveBeenCalledTimes(1)
    expect(startShell).toHaveBeenCalledWith(expect.objectContaining({ shellPath: PWSH, cwd: HOME, cols: 120, rows: 30 }))

    pty.output(BANNER)
    pty.output(PROMPT)

    expect(terminal.screen).toBe(BANNER + PROMPT)
  })

  it('writes keystrokes typed in the view to the pty, and passes resizes through', () => {
    const { session, pty } = plugin()
    const { terminal } = openPanel(session)

    terminal.type('Get-Date\r')
    terminal.resized({ cols: 100, rows: 40 })

    expect(pty.write).toHaveBeenCalledWith('Get-Date\r')
    expect(pty.resize).toHaveBeenLastCalledWith(100, 40)
  })

  it('a panel opened again attaches to the running pwsh and shows its earlier output', () => {
    const { session, pty, startShell } = plugin()
    const first = openPanel(session)
    pty.output(BANNER + PROMPT)
    first.closeView()

    const again = openPanel(session)

    expect(startShell).toHaveBeenCalledTimes(1)
    expect(pty.kill).not.toHaveBeenCalled()
    expect(again.terminal.screen).toBe(BANNER + PROMPT)
  })

  it('End session kills pwsh and the view shows the session has ended', () => {
    const { session, pty } = plugin()
    const { view, terminal } = openPanel(session)

    view.closeSession()

    expect(pty.kill).toHaveBeenCalledTimes(1)
    expect(shown(terminal.screen, 'PowerShell was ended by SIGKILL.')).toBe(1)
  })

  it('shows that the session ended when the user types exit', () => {
    const { session, pty } = plugin()
    const { terminal } = openPanel(session)

    pty.exit(0, null)

    expect(shown(terminal.screen, 'PowerShell exited with code 0.')).toBe(1)
  })

  it('shows a readable message in the view when pwsh is not found', () => {
    const { session, startShell } = plugin({ existsSync: () => false })
    const { terminal } = openPanel(session)

    expect(startShell).not.toHaveBeenCalled()
    expect(shown(terminal.screen, 'PowerShell 7 (pwsh) not found.')).toBe(1)
  })

  it("shows a readable message in the view when node-pty's native binary cannot be loaded", () => {
    const startShell = createPtyStarter({
      pluginDir: PLUGIN_DIR,
      platform: 'win32',
      arch: 'x64',
      loadNodePty: () => {
        throw new Error("Cannot find module 'node-pty'")
      }
    })
    const { session } = plugin({ startShell })
    const { terminal } = openPanel(session)

    expect(shown(terminal.screen, "The terminal's native module (node-pty) could not be loaded")).toBe(1)
  })
})
