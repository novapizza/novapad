import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import path from 'path'
import { createSession, KILL_GRACE_MS, type SessionDeps, MAX_SCROLLBACK_CHARS } from '../../src/main/terminal/session'
import type { ShellOptions } from '../../src/main/terminal/ptyShell'
import type { SessionEvent } from '../../src/shared/terminal'

// One terminal tab's shell. Only the boundaries are faked: the pty (startShell), the shell lookup
// (findShell), the filesystem (isDirectory), the home folder and the File Explorer's folder.

const PROGRAM = { shellPath: path.join(path.sep, 'bin', 'zsh'), args: ['-l'], env: { LANG: 'C' } }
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
    findShell: () => PROGRAM,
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
  throw new Error('No shell found')
}

describe('terminal session: starting the shell', () => {
  it('spawns the shell that was found, with its arguments and environment, in the requested size', () => {
    const { startShell } = started()

    expect(startShell).toHaveBeenCalledTimes(1)
    expect(startShell).toHaveBeenCalledWith({
      ...PROGRAM,
      cwd: WORK,
      cols: 80,
      rows: 24
    })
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
  it('tells the view when no shell is found, without spawning or throwing', () => {
    const ctx = setup({ findShell: notFound })

    expect(() => ctx.session.handle({ type: 'start', cols: 80, rows: 24 })).not.toThrow()

    expect(ctx.startShell).not.toHaveBeenCalled()
    const [msg] = ofType(ctx.sent, 'error')
    expect(msg.error).toMatchObject({ code: 'SHELL_NOT_FOUND' })
    expect((msg.error as { message: string }).message).toMatch(/No shell found/)
    expect(ofType(ctx.sent, 'state').at(-1)).toMatchObject({ status: 'error', error: { code: 'SHELL_NOT_FOUND' } })
  })

  it('tells the view when the pty cannot be spawned, without throwing', () => {
    const ctx = setup({
      startShell: () => {
        throw new Error('posix_spawnp failed')
      }
    })

    expect(() => ctx.session.handle({ type: 'start', cols: 80, rows: 24 })).not.toThrow()

    expect(ofType(ctx.sent, 'error')).toEqual([
      { type: 'error', error: { code: 'SPAWN_FAILED', message: `Could not start ${PROGRAM.shellPath}: posix_spawnp failed` } }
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

  it('kills the shell on End session (kill)', () => {
    const { session, shell } = started()
    session.handle({ type: 'kill' })

    expect(shell.kill).toHaveBeenCalledTimes(1)
  })

  it('kills the shell once, however often it is ended and even when the app quits meanwhile', () => {
    const { session, shell } = started()
    session.handle({ type: 'kill' })
    session.handle({ type: 'kill' })
    session.dispose()

    expect(shell.kill).toHaveBeenCalledTimes(1)
  })

  it('ends the session once the shell exits after End session (kill)', () => {
    const onEnded = vi.fn()
    const { session, shell } = started({ onEnded })
    session.handle({ type: 'kill' })

    expect(onEnded).not.toHaveBeenCalled()
    shell.emitExit(0, 'SIGTERM')
    expect(onEnded).toHaveBeenCalledTimes(1)
  })

  it('ends the session at once on End session when the shell already exited or never started', () => {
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

  it('does not end the session when the shell exits by itself', () => {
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

  it('kills the shell on dispose and sends nothing afterwards', () => {
    const { session, sent, shell } = started()
    const sentBefore = sent.length

    session.dispose()
    shell.emitData('late')
    shell.emitExit(0, null)

    expect(shell.kill).toHaveBeenCalledTimes(1)
    expect(sent.length).toBe(sentBefore)
  })

  it('starts no shell after dispose', () => {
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

// macOS and Linux: kill() hangs up, which a shell can ignore, so it can also be forced to end.
describe('terminal session: a shell that does not exit on End session', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  function ending() {
    const shell = { ...fakeShell(), forceKill: vi.fn() }
    const onEnded = vi.fn()
    const { session, sent } = started({ onEnded, startShell: () => shell as never })
    session.handle({ type: 'kill' })
    return { session, sent, shell, onEnded }
  }

  it('is forced to end after the grace period, and its tab closes whatever it does next', () => {
    const { sent, shell, onEnded } = ending()
    vi.advanceTimersByTime(KILL_GRACE_MS - 1)
    expect(shell.forceKill).not.toHaveBeenCalled()
    expect(onEnded).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    const sentBefore = sent.length
    shell.emitData('late')
    shell.emitExit(0, '9')

    expect(shell.kill).toHaveBeenCalledTimes(1)
    expect(shell.forceKill).toHaveBeenCalledTimes(1)
    expect(onEnded).toHaveBeenCalledTimes(1)
    expect(sent).toHaveLength(sentBefore)
  })

  it('is not forced when it exits in time', () => {
    const { shell, onEnded } = ending()
    shell.emitExit(0, '1')
    vi.runAllTimers()

    expect(shell.forceKill).not.toHaveBeenCalled()
    expect(onEnded).toHaveBeenCalledTimes(1)
  })

  it('is forced at once when the app quits meanwhile', () => {
    const { session, shell, onEnded } = ending()
    session.dispose()
    expect(shell.forceKill).toHaveBeenCalledTimes(1)

    vi.runAllTimers()
    expect(shell.forceKill).toHaveBeenCalledTimes(1)
    expect(onEnded).not.toHaveBeenCalled()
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
