import { describe, it, expect, vi } from 'vitest'
import path from 'path'
import { createSession, type SessionDeps, MAX_SCROLLBACK_CHARS } from '../../src/main/terminal/session'
import type { ShellOptions } from '../../src/main/terminal/ptyShell'
import type { SessionEvent } from '../../src/shared/terminal'

// One terminal tab's shell. Only the boundaries are faked: the pty (startShell), the pwsh lookup
// (findShell), the filesystem (isDirectory), the home folder and the File Explorer's folder.

const PWSH = path.join(path.sep, 'usr', 'bin', 'pwsh')
const WORK = path.join(path.sep, 'work')
const HOME = path.join(path.sep, 'home', 'me')

interface FakeShell {
  write: ReturnType<typeof vi.fn>
  resize: ReturnType<typeof vi.fn>
  kill: ReturnType<typeof vi.fn>
  onData(cb: (data: string) => void): void
  onExit(cb: (exitCode: number, signal: string | null) => void): void
  emitData(data: string): void
  emitExit(exitCode: number, signal: string | null): void
}

function fakeShell(): FakeShell {
  let dataCb: (data: string) => void = () => {}
  let exitCb: (exitCode: number, signal: string | null) => void = () => {}
  return {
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

function setup(overrides: Partial<SessionDeps> = {}) {
  const shells: FakeShell[] = []
  const startShell = vi.fn((_options: ShellOptions) => {
    const shell = fakeShell()
    shells.push(shell)
    return shell
  })
  const getFolder = vi.fn((): string | null => WORK)
  const sent: SessionEvent[] = []
  const session = createSession({
    send: (event) => sent.push(event),
    onEnded: () => {},
    platform: 'linux',
    findShell: () => PWSH,
    isDirectory: (p) => p === WORK || p === HOME,
    homedir: () => HOME,
    getFolder,
    startShell,
    ...overrides
  })
  return { session, sent, startShell, shells, getFolder }
}

function started(overrides: Partial<SessionDeps> = {}) {
  const ctx = setup(overrides)
  ctx.session.handle({ type: 'start', cols: 80, rows: 24 })
  return { ...ctx, shell: ctx.shells[0] }
}

const ofType = <T extends SessionEvent['type']>(sent: SessionEvent[], type: T) =>
  sent.filter((m): m is Extract<SessionEvent, { type: T }> => m.type === type)

const notFound = () => {
  throw new Error('PowerShell 7 (pwsh) not found')
}

describe('terminal session: starting pwsh', () => {
  it('spawns pwsh with -NoProfile, its start-up command and the requested size', () => {
    const { startShell } = started()

    expect(startShell).toHaveBeenCalledTimes(1)
    expect(startShell).toHaveBeenCalledWith({
      shellPath: PWSH,
      args: ['-NoProfile', '-NoExit', '-Command', expect.any(String)],
      cwd: WORK,
      cols: 80,
      rows: 24
    })
  })

  it('adds -ExecutionPolicy Bypass on Windows only, before the start-up command', () => {
    const { startShell } = started({ platform: 'win32' })

    expect(startShell).toHaveBeenCalledWith(
      expect.objectContaining({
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

  it('clamps the start size to 1..1000 whole cells', () => {
    const ctx = setup()
    ctx.session.handle({ type: 'start', cols: 5000, rows: 0.4 })

    expect(ctx.startShell).toHaveBeenCalledWith(expect.objectContaining({ cols: 1000, rows: 1 }))
  })

  it('reports the running state to the view after start', () => {
    const { sent } = started()

    expect(ofType(sent, 'state').at(-1)).toEqual({ type: 'state', status: 'running', exitCode: null, error: null })
  })

  it('starts only once while a shell is running', () => {
    const { session, startShell } = started()
    session.handle({ type: 'start', cols: 80, rows: 24 })

    expect(startShell).toHaveBeenCalledTimes(1)
  })

})

describe('terminal session: starting folder', () => {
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
    const { getFolder, session, shell, startShell } = started()
    getFolder.mockReturnValue(HOME)

    session.handle({ type: 'input', data: 'x' })

    expect(startShell).toHaveBeenCalledTimes(1)
    expect(shell.write).toHaveBeenCalledWith('x')
    expect(shell.write).toHaveBeenCalledTimes(1)
  })
})

describe('terminal session: input, output and resize', () => {
  it('sends pty output to the view', () => {
    const { sent, shell } = started()
    shell.emitData('PS /work> ')

    expect(ofType(sent, 'data')).toEqual([{ type: 'data', data: 'PS /work> ' }])
  })

  it('writes view input to the pty', () => {
    const { session, shell } = started()
    session.handle({ type: 'input', data: 'dir\r' })

    expect(shell.write).toHaveBeenCalledWith('dir\r')
  })

  it('drops input that is not a string', () => {
    const { session, shell } = started()
    session.handle({ type: 'input', data: 42 })

    expect(shell.write).not.toHaveBeenCalled()
  })

  it('resizes the pty, clamped to 1..1000', () => {
    const { session, shell } = started()
    session.handle({ type: 'resize', cols: 120.6, rows: -3 })

    expect(shell.resize).toHaveBeenCalledWith(121, 1)
  })

  it('drops a resize with sizes that are not numbers', () => {
    const { session, shell } = started()
    session.handle({ type: 'resize', cols: '80', rows: 24 })

    expect(shell.resize).not.toHaveBeenCalled()
  })
})

describe('terminal session: errors', () => {
  it('tells the view when pwsh is not found, without spawning or throwing', () => {
    const ctx = setup({ findShell: notFound })

    expect(() => ctx.session.handle({ type: 'start', cols: 80, rows: 24 })).not.toThrow()

    expect(ctx.startShell).not.toHaveBeenCalled()
    const [msg] = ofType(ctx.sent, 'error')
    expect(msg.error).toMatchObject({ code: 'PWSH_NOT_FOUND' })
    expect((msg.error as { message: string }).message).toMatch(/PowerShell 7 \(pwsh\) not found/)
    expect(ofType(ctx.sent, 'state').at(-1)).toMatchObject({ status: 'error', error: { code: 'PWSH_NOT_FOUND' } })
  })

  it('tells the view when the pty cannot be spawned, without throwing', () => {
    const ctx = setup({
      startShell: () => {
        throw new Error('posix_spawnp failed')
      }
    })

    expect(() => ctx.session.handle({ type: 'start', cols: 80, rows: 24 })).not.toThrow()

    expect(ofType(ctx.sent, 'error')).toEqual([
      { type: 'error', error: { code: 'SPAWN_FAILED', message: 'Could not start pwsh: posix_spawnp failed' } }
    ])
  })
})

describe('terminal session: exit and stop', () => {
  it('tells the view when the shell exits', () => {
    const { sent, shell } = started()
    shell.emitExit(0, null)

    expect(ofType(sent, 'exit')).toEqual([{ type: 'exit', exitCode: 0, signal: null }])
    expect(ofType(sent, 'state').at(-1)).toEqual({ type: 'state', status: 'exited', exitCode: 0, error: null })
  })

  it('drops input and resize after the shell exited', () => {
    const { session, shell } = started()
    shell.emitExit(1, null)

    session.handle({ type: 'input', data: 'x' })
    session.handle({ type: 'resize', cols: 10, rows: 10 })

    expect(shell.write).not.toHaveBeenCalled()
    expect(shell.resize).not.toHaveBeenCalled()
  })

  it('can start a new shell after the old one exited', () => {
    const { session, shell, startShell } = started()
    shell.emitExit(0, null)

    session.handle({ type: 'start', cols: 80, rows: 24 })

    expect(startShell).toHaveBeenCalledTimes(2)
  })

  it('kills pwsh on End session (kill)', () => {
    const { session, shell } = started()
    session.handle({ type: 'kill' })

    expect(shell.kill).toHaveBeenCalledTimes(1)
  })

  it('kills pwsh once, however often it is ended and even when the app quits meanwhile', () => {
    const { session, shell } = started()
    session.handle({ type: 'kill' })
    session.handle({ type: 'kill' })
    session.dispose()

    expect(shell.kill).toHaveBeenCalledTimes(1)
  })

  it('ends the session once pwsh exits after End session (kill)', () => {
    const onEnded = vi.fn()
    const { session, shell } = started({ onEnded })
    session.handle({ type: 'kill' })

    expect(onEnded).not.toHaveBeenCalled()
    shell.emitExit(0, 'SIGTERM')
    expect(onEnded).toHaveBeenCalledTimes(1)
  })

  it('ends the session at once on End session when pwsh already exited or never started', () => {
    for (const before of ['exited', 'idle', 'error']) {
      const onEnded = vi.fn()
      const ctx =
        before === 'idle' ? setup({ onEnded }) : before === 'error' ? setup({ onEnded, findShell: notFound }) : started({ onEnded })
      if (before === 'exited') ctx.shells[0].emitExit(0, null)
      if (before === 'error') ctx.session.handle({ type: 'start', cols: 80, rows: 24 })

      ctx.session.handle({ type: 'kill' })

      expect(onEnded, before).toHaveBeenCalledTimes(1)
    }
  })

  it('ignores messages once the session ended', () => {
    const { session, shell, startShell } = started()
    session.handle({ type: 'kill' })
    shell.emitExit(0, null)

    session.handle({ type: 'start', cols: 80, rows: 24 })

    expect(startShell).toHaveBeenCalledTimes(1)
  })

  it('does not end the session when pwsh exits by itself', () => {
    const onEnded = vi.fn()
    const { shell } = started({ onEnded })
    shell.emitExit(0, null)

    expect(onEnded).not.toHaveBeenCalled()
  })

  it('reports no end on dispose', () => {
    const onEnded = vi.fn()
    const { session, shell } = started({ onEnded })
    session.dispose()
    shell.emitExit(0, null)

    expect(onEnded).not.toHaveBeenCalled()
  })

  it('kills pwsh on dispose and sends nothing afterwards', () => {
    const { session, sent, shell } = started()
    const sentBefore = sent.length

    session.dispose()
    shell.emitData('late')
    shell.emitExit(0, null)

    expect(shell.kill).toHaveBeenCalledTimes(1)
    expect(sent.length).toBe(sentBefore)
  })

  it('starts no pwsh after dispose', () => {
    const { session, startShell } = setup()

    session.dispose()
    session.handle({ type: 'start', cols: 80, rows: 24 })

    expect(startShell).not.toHaveBeenCalled()
  })

  it('disposes without error when no shell was started', () => {
    const { session } = setup()

    expect(() => session.dispose()).not.toThrow()
  })

})

describe('terminal session: replay after a window reload', () => {
  it('replays the scrollback, then the state, to a page that loads later', () => {
    const { session, sent, shell } = started()
    shell.emitData('PS> ')
    shell.emitData('dir')
    sent.length = 0

    session.replay()

    expect(sent).toEqual([
      { type: 'replay', data: 'PS> dir' },
      { type: 'state', status: 'running', exitCode: null, error: null }
    ])
  })

  it('replays idle with an empty scrollback before any start', () => {
    const { session, sent } = setup()

    session.replay()

    expect(sent).toEqual([
      { type: 'replay', data: '' },
      { type: 'state', status: 'idle', exitCode: null, error: null }
    ])
  })

  it('keeps only the newest MAX_SCROLLBACK_CHARS characters of scrollback', () => {
    const { session, sent, shell } = started()
    shell.emitData('a'.repeat(MAX_SCROLLBACK_CHARS))
    shell.emitData('tail')

    session.replay()
    const replay = ofType(sent, 'replay')[0].data

    expect(replay.length).toBe(MAX_SCROLLBACK_CHARS)
    expect(replay.endsWith('tail')).toBe(true)
  })

})
