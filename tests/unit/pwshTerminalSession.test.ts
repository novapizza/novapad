import { describe, it, expect, vi } from 'vitest'
import path from 'path'
import { createSession, MAX_SCROLLBACK_CHARS } from '../../examples/plugins/pwsh-terminal/session'

// The pwsh-terminal plugin's shell session (NOT-023). It speaks NOT-020's port protocol with the
// view and owns pwsh. Only the boundaries are faked: the pty (startShell), the filesystem
// (existsSync, isDirectory), the home folder and the file browser's folder (getFolder).

const BIN = path.join(path.sep, 'usr', 'bin')
const PATH_PWSH = path.join(BIN, 'pwsh')
const WORK = path.join(path.sep, 'work')
const HOME = path.join(path.sep, 'home', 'me')
const PLUGIN_DIR = path.join(path.sep, 'plugin')

interface FakeShell {
  pid: number
  write: ReturnType<typeof vi.fn>
  resize: ReturnType<typeof vi.fn>
  kill: ReturnType<typeof vi.fn>
  onData(cb: (data: string) => void): void
  onExit(cb: (exitCode: number | null, signal: string | null) => void): void
  emitData(data: string): void
  emitExit(exitCode: number | null, signal: string | null): void
}

function fakeShell(): FakeShell {
  let dataCb: (data: string) => void = () => {}
  let exitCb: (exitCode: number | null, signal: string | null) => void = () => {}
  return {
    pid: 4242,
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(),
    onData: (cb) => {
      dataCb = cb
    },
    onExit: (cb) => {
      exitCb = cb
    },
    emitData: (data) => dataCb(data),
    emitExit: (exitCode, signal) => exitCb(exitCode, signal)
  }
}

// Models Electron's MessagePortMain: messages reach 'message' listeners only after start().
function fakePort() {
  const messageListeners: ((e: { data: unknown }) => void)[] = []
  const closeListeners: (() => void)[] = []
  let started = false
  const sent: { type: string; [key: string]: unknown }[] = []
  return {
    sent,
    postMessage: vi.fn((msg) => sent.push(msg)),
    start: vi.fn(() => {
      started = true
    }),
    close: vi.fn(),
    on: (event: string, cb: (...args: never[]) => void) => {
      if (event === 'message') messageListeners.push(cb as (e: { data: unknown }) => void)
      if (event === 'close') closeListeners.push(cb as () => void)
    },
    send(data: unknown) {
      if (started) messageListeners.forEach((cb) => cb({ data }))
    },
    emitClose() {
      closeListeners.forEach((cb) => cb())
    }
  }
}

function setup(overrides: Record<string, unknown> = {}) {
  const shells: FakeShell[] = []
  const startShell = vi.fn(() => {
    const shell = fakeShell()
    shells.push(shell)
    return shell
  })
  const deps = {
    pluginDir: PLUGIN_DIR,
    platform: 'linux',
    arch: 'x64',
    envPath: BIN,
    existsSync: (p: string) => p === PATH_PWSH,
    isDirectory: (p: string) => p === WORK || p === HOME,
    homedir: () => HOME,
    getFolder: vi.fn((): string | null => WORK),
    startShell,
    ...overrides
  }
  const session = createSession(deps)
  const port = fakePort()
  session.attach(port)
  return { session, port, startShell, shells, deps }
}

function started(overrides: Record<string, unknown> = {}) {
  const ctx = setup(overrides)
  ctx.port.send({ type: 'start', cols: 80, rows: 24 })
  return { ...ctx, shell: ctx.shells[0] }
}

const ofType = (port: ReturnType<typeof fakePort>, type: string) => port.sent.filter((m) => m.type === type)

describe('pwsh-terminal session: starting pwsh', () => {
  it('spawns pwsh found on PATH with -NoProfile, its start-up command and the requested size', () => {
    const { startShell } = started()

    expect(startShell).toHaveBeenCalledTimes(1)
    expect(startShell).toHaveBeenCalledWith({
      shellPath: PATH_PWSH,
      args: ['-NoProfile', '-NoExit', '-Command', expect.any(String)],
      cwd: WORK,
      cols: 80,
      rows: 24
    })
  })

  it('adds -ExecutionPolicy Bypass on Windows only, before the start-up command', () => {
    const winBin = 'C:\\pwsh7'
    const winPwsh = path.join(winBin, 'pwsh.exe')
    const { startShell } = started({ platform: 'win32', envPath: winBin, existsSync: (p: string) => p === winPwsh })

    expect(startShell).toHaveBeenCalledWith(
      expect.objectContaining({
        shellPath: winPwsh,
        args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-NoExit', '-Command', expect.any(String)]
      })
    )
  })

  // NOT-005 Q2 option A: UTF-8 without BOM both ways, set by the script itself. pwsh hides its
  // banner when it runs a command, so the start-up command prints the same "PowerShell <version>".
  it('sets UTF-8 for console input, output and pipes, and still shows the banner', () => {
    const { startShell } = started()
    const args = startShell.mock.calls[0][0].args as string[]
    const command = args[args.length - 1]

    expect(command).toContain('$utf8 = [System.Text.UTF8Encoding]::new($false)')
    expect(command).toContain('[Console]::InputEncoding = $utf8')
    expect(command).toContain('[Console]::OutputEncoding = $utf8')
    expect(command).toContain('$OutputEncoding = $utf8')
    expect(command).toContain('Write-Host "PowerShell $($PSVersionTable.PSVersion)"')
  })

  it('prefers the pwsh bundled in the plugin folder over PATH', () => {
    const bundled = path.join(PLUGIN_DIR, 'pwsh', 'linux-x64', 'pwsh')
    const { startShell } = started({ existsSync: (p: string) => p === bundled || p === PATH_PWSH })

    expect(startShell).toHaveBeenCalledWith(expect.objectContaining({ shellPath: bundled }))
  })

  it('clamps the start size to 1..1000 whole cells', () => {
    const ctx = setup()
    ctx.port.send({ type: 'start', cols: 5000, rows: 0.4 })

    expect(ctx.startShell).toHaveBeenCalledWith(expect.objectContaining({ cols: 1000, rows: 1 }))
  })

  it('reports the running state to the view after start', () => {
    const { port } = started()

    expect(ofType(port, 'state').at(-1)).toEqual({ type: 'state', status: 'running', exitCode: null, error: null })
  })

  it('starts only once while a shell is running', () => {
    const { port, startShell } = started()
    port.send({ type: 'start', cols: 80, rows: 24 })

    expect(startShell).toHaveBeenCalledTimes(1)
  })

  it('starts the view port so its messages are delivered', () => {
    const { port } = setup()

    expect(port.start).toHaveBeenCalledTimes(1)
  })
})

describe('pwsh-terminal session: starting folder', () => {
  it("starts in the file browser's folder when it exists", () => {
    const { startShell } = started()

    expect(startShell).toHaveBeenCalledWith(expect.objectContaining({ cwd: WORK }))
  })

  it.each([
    ['no folder is open', null],
    ['the folder is empty', ''],
    ['the folder was deleted or unplugged', path.join(path.sep, 'gone')]
  ])('starts in the home folder when %s', (_case, folder) => {
    const { startShell } = started({ getFolder: () => folder })

    expect(startShell).toHaveBeenCalledWith(expect.objectContaining({ cwd: HOME }))
  })

  it('does not resolve a relative folder against the app process folder', () => {
    const { startShell } = started({ getFolder: () => 'relative', isDirectory: () => true })

    expect(startShell).toHaveBeenCalledWith(expect.objectContaining({ cwd: HOME }))
  })

  it('stays in its starting folder when the file browser changes folder', () => {
    const { deps, port, shell, startShell } = started()
    deps.getFolder.mockReturnValue(HOME)

    port.send({ type: 'input', data: 'x' })

    expect(startShell).toHaveBeenCalledTimes(1)
    expect(shell.write).toHaveBeenCalledWith('x')
    expect(shell.write).toHaveBeenCalledTimes(1)
  })
})

describe('pwsh-terminal session: input, output and resize', () => {
  it('sends pty output to the view', () => {
    const { port, shell } = started()
    shell.emitData('PS /work> ')

    expect(ofType(port, 'data')).toEqual([{ type: 'data', data: 'PS /work> ' }])
  })

  it('writes view input to the pty', () => {
    const { port, shell } = started()
    port.send({ type: 'input', data: 'dir\r' })

    expect(shell.write).toHaveBeenCalledWith('dir\r')
  })

  it('drops input that is not a string', () => {
    const { port, shell } = started()
    port.send({ type: 'input', data: 42 })
    port.send(null)

    expect(shell.write).not.toHaveBeenCalled()
  })

  it('resizes the pty, clamped to 1..1000', () => {
    const { port, shell } = started()
    port.send({ type: 'resize', cols: 120.6, rows: -3 })

    expect(shell.resize).toHaveBeenCalledWith(121, 1)
  })

  it('drops a resize with sizes that are not numbers', () => {
    const { port, shell } = started()
    port.send({ type: 'resize', cols: '80', rows: 24 })

    expect(shell.resize).not.toHaveBeenCalled()
  })
})

describe('pwsh-terminal session: errors', () => {
  it('tells the view when pwsh is not found, without spawning or throwing', () => {
    const ctx = setup({ existsSync: () => false })

    expect(() => ctx.port.send({ type: 'start', cols: 80, rows: 24 })).not.toThrow()

    expect(ctx.startShell).not.toHaveBeenCalled()
    const [msg] = ofType(ctx.port, 'error')
    expect(msg.error).toMatchObject({ code: 'PWSH_NOT_FOUND' })
    expect((msg.error as { message: string }).message).toMatch(/PowerShell 7 \(pwsh\) not found/)
    expect(ofType(ctx.port, 'state').at(-1)).toMatchObject({ status: 'error', error: { code: 'PWSH_NOT_FOUND' } })
  })

  it('tells the view when the pty cannot be spawned, without throwing', () => {
    const ctx = setup({
      startShell: () => {
        throw new Error('posix_spawnp failed')
      }
    })

    expect(() => ctx.port.send({ type: 'start', cols: 80, rows: 24 })).not.toThrow()

    expect(ofType(ctx.port, 'error')).toEqual([
      { type: 'error', error: { code: 'SPAWN_FAILED', message: 'Could not start pwsh: posix_spawnp failed' } }
    ])
  })
})

describe('pwsh-terminal session: exit and stop', () => {
  it('tells the view when the shell exits', () => {
    const { port, shell } = started()
    shell.emitExit(0, null)

    expect(ofType(port, 'exit')).toEqual([{ type: 'exit', exitCode: 0, signal: null }])
    expect(ofType(port, 'state').at(-1)).toEqual({ type: 'state', status: 'exited', exitCode: 0, error: null })
  })

  it('drops input and resize after the shell exited', () => {
    const { port, shell } = started()
    shell.emitExit(1, null)

    port.send({ type: 'input', data: 'x' })
    port.send({ type: 'resize', cols: 10, rows: 10 })

    expect(shell.write).not.toHaveBeenCalled()
    expect(shell.resize).not.toHaveBeenCalled()
  })

  it('can start a new shell after the old one exited', () => {
    const { port, shell, startShell } = started()
    shell.emitExit(0, null)

    port.send({ type: 'start', cols: 80, rows: 24 })

    expect(startShell).toHaveBeenCalledTimes(2)
  })

  it('kills pwsh when the view closes the panel with kill', () => {
    const { port, shell } = started()
    port.send({ type: 'kill' })

    expect(shell.kill).toHaveBeenCalledTimes(1)
  })

  it('ends the session once pwsh exits after End session (kill)', () => {
    const onEnded = vi.fn()
    const { port, shell } = started({ onEnded })
    port.send({ type: 'kill' })

    expect(onEnded).not.toHaveBeenCalled()
    shell.emitExit(0, 'SIGTERM')
    expect(onEnded).toHaveBeenCalledTimes(1)
  })

  it('ends the session at once on End session when pwsh already exited or never started', () => {
    for (const before of ['exited', 'idle', 'error']) {
      const onEnded = vi.fn()
      const ctx =
        before === 'idle' ? setup({ onEnded }) : before === 'error' ? setup({ onEnded, existsSync: () => false }) : started({ onEnded })
      if (before === 'exited') ctx.shells[0].emitExit(0, null)
      if (before === 'error') ctx.port.send({ type: 'start', cols: 80, rows: 24 })

      ctx.port.send({ type: 'kill' })

      expect(onEnded, before).toHaveBeenCalledTimes(1)
    }
  })

  it('ignores messages once the session ended', () => {
    const { port, shell, startShell } = started()
    port.send({ type: 'kill' })
    shell.emitExit(0, null)

    port.send({ type: 'start', cols: 80, rows: 24 })
    port.send({ type: 'restart' })

    expect(startShell).toHaveBeenCalledTimes(1)
  })

  it('does not tell the plugin when pwsh exits by itself', () => {
    const onEnded = vi.fn()
    const { shell } = started({ onEnded })
    shell.emitExit(0, null)

    expect(onEnded).not.toHaveBeenCalled()
  })

  it('does not tell the plugin on dispose', () => {
    const onEnded = vi.fn()
    const { session, shell } = started({ onEnded })
    session.dispose()
    shell.emitExit(0, null)

    expect(onEnded).not.toHaveBeenCalled()
  })

  it('keeps pwsh running when only the view port closes', () => {
    const { port, shell } = started()
    port.emitClose()

    expect(shell.kill).not.toHaveBeenCalled()
  })

  it('kills pwsh on dispose and sends nothing afterwards', () => {
    const { session, port, shell } = started()
    const sentBefore = port.sent.length

    session.dispose()
    shell.emitData('late')
    shell.emitExit(0, null)

    expect(shell.kill).toHaveBeenCalledTimes(1)
    expect(port.sent.length).toBe(sentBefore)
  })

  it('closes its view ports on dispose and starts no pwsh afterwards', () => {
    const { session, port, startShell } = setup()

    session.dispose()
    port.send({ type: 'start', cols: 80, rows: 24 })
    port.send({ type: 'restart' })

    expect(port.close).toHaveBeenCalledTimes(1)
    expect(startShell).not.toHaveBeenCalled()
  })

  it('disposes without error when no shell was started', () => {
    const { session } = setup()

    expect(() => session.dispose()).not.toThrow()
  })

  it('restarts: kills the old shell, ignores its events and starts a new one at the last size', () => {
    const { port, shell, shells, startShell } = started()
    port.send({ type: 'resize', cols: 100, rows: 30 })

    port.send({ type: 'restart' })
    shell.emitExit(0, null)

    expect(shell.kill).toHaveBeenCalledTimes(1)
    expect(startShell).toHaveBeenCalledTimes(2)
    expect(startShell).toHaveBeenLastCalledWith(expect.objectContaining({ cols: 100, rows: 30 }))
    expect(ofType(port, 'exit')).toEqual([])
    shells[1].emitData('new')
    expect(ofType(port, 'data').at(-1)).toEqual({ type: 'data', data: 'new' })
  })
})

describe('pwsh-terminal session: reconnecting views', () => {
  it('replays the state and the scrollback to a newly connected view', () => {
    const { session, port, shell } = started()
    shell.emitData('PS> ')
    shell.emitData('dir')
    port.emitClose()

    const next = fakePort()
    session.attach(next)

    expect(next.sent).toEqual([
      { type: 'state', status: 'running', exitCode: null, error: null },
      { type: 'replay', data: 'PS> dir' }
    ])
  })

  it('replays idle with an empty scrollback before any start', () => {
    const { port } = setup()

    expect(port.sent).toEqual([
      { type: 'state', status: 'idle', exitCode: null, error: null },
      { type: 'replay', data: '' }
    ])
  })

  it('keeps only the newest MAX_SCROLLBACK_CHARS characters of scrollback', () => {
    const { session, shell } = started()
    shell.emitData('a'.repeat(MAX_SCROLLBACK_CHARS))
    shell.emitData('tail')

    const next = fakePort()
    session.attach(next)
    const replay = next.sent.find((m) => m.type === 'replay')?.data as string

    expect(replay.length).toBe(MAX_SCROLLBACK_CHARS)
    expect(replay.endsWith('tail')).toBe(true)
  })

  it('stops sending to a view port after it closed', () => {
    const { port, shell } = started()
    port.emitClose()
    const sentBefore = port.sent.length

    shell.emitData('x')

    expect(port.sent.length).toBe(sentBefore)
  })
})
