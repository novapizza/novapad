import { describe, it, expect, vi } from 'vitest'
import path from 'path'
import { createSession } from '../../examples/plugins/pwsh-terminal/session'
import { createSessionManager } from '../../examples/plugins/pwsh-terminal/sessions'
import { createPtyStarter } from '../../examples/plugins/pwsh-terminal/ptyShell'
import * as terminalView from '../../examples/plugins/pwsh-terminal/view/terminalView'

// The view's tabs (view/terminalView.js) and the sessions (sessions.js over session.js) wired end
// to end through one MessageChannel, the way PluginLoader.views.connect links them: port1
// (Electron's MessagePortMain) goes to the sessions, port2 (a browser MessagePort) into the view's
// iframe. Faked boundaries only: the channel, node-pty's spawn (startShell), the filesystem
// lookups, the home folder, the xterm Terminals and the page's tab strip.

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

type Pty = ReturnType<typeof fakePty>['pty']

/** The plugin's sessions with one fake pty per pwsh started. */
function plugin(overrides: Record<string, unknown> = {}) {
  const ptys: Pty[] = []
  const startShell = vi.fn(() => {
    const { pty, shell } = fakePty()
    ptys.push(pty)
    return shell
  })
  const onEnded = vi.fn()
  const sessions = createSessionManager({
    getFolder: () => null,
    onEnded,
    createSession: (options: Record<string, unknown>) =>
      createSession({
        pluginDir: PLUGIN_DIR,
        platform: 'linux',
        arch: 'x64',
        envPath: path.dirname(PWSH),
        existsSync: (p: string) => p === PWSH,
        isDirectory: (p: string) => p === HOME,
        homedir: () => HOME,
        startShell,
        ...overrides,
        ...options
      })
  })
  return { sessions, ptys, startShell, onEnded }
}

/** One mount of the panel: a new channel, port1 to the sessions, port2 into the view's tabs. */
function openPanel(sessions: ReturnType<typeof createSessionManager>, size = { cols: 80, rows: 24 }) {
  const { sessionPort, viewPort, closeView } = channel()
  const terminals = new Map<string, ReturnType<typeof fakeTerminal>>()
  const strip = { titles: [] as string[], activeId: null as string | null, canAdd: true }
  const tabs = terminalView.createTabs({
    openTab: (sessionId: string) => {
      const terminal = fakeTerminal(size.cols, size.rows)
      terminals.set(sessionId, terminal)
      return terminal
    },
    closeTab: (sessionId: string) => terminals.delete(sessionId),
    showTabs: ({ tabs: list, activeId, canAdd }: { tabs: { title: string }[]; activeId: string | null; canAdd: boolean }) => {
      strip.titles = list.map((t) => t.title)
      strip.activeId = activeId
      strip.canAdd = canAdd
    }
  })
  tabs.connect(viewPort)
  sessions.attach(sessionPort)
  const active = () => terminals.get(strip.activeId as string) as ReturnType<typeof fakeTerminal>
  return { tabs, terminals, strip, active, sessionPort, closeView }
}

describe('pwsh-terminal tabs and sessions, end to end', () => {
  it("opening the panel starts pwsh in a first tab at the terminal's size, and its output reaches it", () => {
    const { sessions, ptys, startShell } = plugin()
    const { strip, active } = openPanel(sessions, { cols: 120, rows: 30 })

    expect(strip.titles).toEqual(['pwsh 1'])
    expect(startShell).toHaveBeenCalledTimes(1)
    expect(startShell).toHaveBeenCalledWith(expect.objectContaining({ shellPath: PWSH, cwd: HOME, cols: 120, rows: 30 }))

    ptys[0].output(BANNER)
    ptys[0].output(PROMPT)

    expect(active().screen).toBe(BANNER + PROMPT)
  })

  it('a new tab starts its own pwsh; keystrokes, resizes and output stay with their tab', () => {
    const { sessions, ptys, startShell } = plugin()
    const { tabs, strip, terminals, active } = openPanel(sessions)

    tabs.newSession()

    expect(strip.titles).toEqual(['pwsh 1', 'pwsh 2'])
    expect(strip.activeId).toBe('s2')
    expect(startShell).toHaveBeenCalledTimes(2)

    active().type('Get-Date\r')
    active().resized({ cols: 100, rows: 40 })
    ptys[0].output('first')
    ptys[1].output('second')

    expect(ptys[1].write).toHaveBeenCalledWith('Get-Date\r')
    expect(ptys[0].write).not.toHaveBeenCalled()
    expect(ptys[1].resize).toHaveBeenLastCalledWith(100, 40)
    expect(terminals.get('s1')?.screen).toBe('first')
    expect(terminals.get('s2')?.screen).toBe('second')
  })

  it('a panel opened again shows every running tab with its earlier output', () => {
    const { sessions, ptys, startShell } = plugin()
    const first = openPanel(sessions)
    first.tabs.newSession()
    ptys[0].output(BANNER + PROMPT)
    ptys[1].output('two')
    first.closeView()

    const again = openPanel(sessions)

    expect(startShell).toHaveBeenCalledTimes(2)
    expect(ptys.map((p) => p.kill.mock.calls.length)).toEqual([0, 0])
    expect(again.strip.titles).toEqual(['pwsh 1', 'pwsh 2'])
    expect(again.terminals.get('s1')?.screen).toBe(BANNER + PROMPT)
    expect(again.terminals.get('s2')?.screen).toBe('two')
  })

  it('End session kills the active tab\'s pwsh and closes that tab; the last one closes the panel', () => {
    const { sessions, ptys, onEnded } = plugin()
    const { tabs, strip } = openPanel(sessions)
    tabs.newSession()

    tabs.closeSession()

    expect(ptys[1].kill).toHaveBeenCalledTimes(1)
    expect(ptys[0].kill).not.toHaveBeenCalled()
    expect(strip.titles).toEqual(['pwsh 1'])
    expect(strip.activeId).toBe('s1')
    expect(onEnded).not.toHaveBeenCalled()

    tabs.closeSession()

    expect(strip.titles).toEqual([])
    expect(onEnded).toHaveBeenCalledTimes(1)
  })

  it('opening the panel after the last tab ended starts a new pwsh', () => {
    const { sessions, startShell } = plugin()
    const first = openPanel(sessions)
    first.tabs.closeSession()
    first.closeView()

    const again = openPanel(sessions)

    expect(again.strip.titles).toEqual(['pwsh 2'])
    expect(startShell).toHaveBeenCalledTimes(2)
  })

  it('shows that the session ended when the user types exit, and End session then closes the tab', () => {
    const { sessions, ptys, onEnded } = plugin()
    const { tabs, active, strip } = openPanel(sessions)

    ptys[0].exit(0, null)

    expect(shown(active().screen, 'PowerShell exited with code 0.')).toBe(1)
    expect(strip.titles).toEqual(['pwsh 1'])

    tabs.closeSession()

    expect(strip.titles).toEqual([])
    expect(onEnded).toHaveBeenCalledTimes(1)
  })

  it('shows a readable message in the tab when pwsh is not found', () => {
    const { sessions, startShell } = plugin({ existsSync: () => false })
    const { active } = openPanel(sessions)

    expect(startShell).not.toHaveBeenCalled()
    expect(shown(active().screen, 'PowerShell 7 (pwsh) not found.')).toBe(1)
  })

  it("shows a readable message in the tab when node-pty's native binary cannot be loaded", () => {
    const startShell = createPtyStarter({
      pluginDir: PLUGIN_DIR,
      platform: 'win32',
      arch: 'x64',
      loadNodePty: () => {
        throw new Error("Cannot find module 'node-pty'")
      }
    })
    const { sessions } = plugin({ startShell })
    const { active } = openPanel(sessions)

    expect(shown(active().screen, "The terminal's native module (node-pty) could not be loaded")).toBe(1)
  })
})
