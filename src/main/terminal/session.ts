import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import {
  MAX_CELLS,
  MIN_CELLS,
  type SessionEvent,
  type SessionStatus,
  type TerminalError,
  type TerminalRequest
} from '../../shared/terminal'
import { findDefaultShell, type ShellProgram } from './defaultShell'
import { startPty, type Shell, type StartShell } from './ptyShell'

/**
 * One shell session: the shell of one terminal tab. It outlives its view: only {type:'kill'} (the
 * tab's End session) or dispose() ends the shell. Once a killed shell has exited or was given up on
 * (at once when none is running) the session ends, calls onEnded, and ignores every later message.
 * A shell starts in the File Explorer's folder at start time and stays there when that changes later.
 */

export const MAX_SCROLLBACK_CHARS = 200_000

/** How long a shell has to exit after End session before it is forced to (macOS and Linux). */
export const KILL_GRACE_MS = 2000

export interface SessionDeps {
  send: (event: SessionEvent) => void
  onEnded: () => void
  getFolder: () => string | null
  startShell?: StartShell
  findShell?: () => ShellProgram
  isDirectory?: (folder: string) => boolean
  homedir?: () => string
}

/** A request for one session, its sessionId already used to find it. */
export type SessionRequest = Exclude<TerminalRequest, { type: 'new' }>

export interface Session {
  /** Tell the view everything the shell printed so far, then the state. */
  replay(): void
  handle(message: { type: unknown } & Record<string, unknown>): void
  dispose(): void
}

// A folder that cannot be read (deleted, drive unplugged) counts as missing: the shell starts at
// home.
function isDirectoryOnDisk(folder: string): boolean {
  try {
    return fs.statSync(folder).isDirectory()
  } catch {
    return false
  }
}

const clampCells = (value: number): number => Math.min(MAX_CELLS, Math.max(MIN_CELLS, Math.round(value)))

/** {cols, rows} clamped to whole cells, or null when either is not a finite number. */
function readSize(message: Record<string, unknown>): { cols: number; rows: number } | null {
  const { cols, rows } = message
  if (!Number.isFinite(cols) || !Number.isFinite(rows)) return null
  return { cols: clampCells(cols as number), rows: clampCells(rows as number) }
}

export function createSession({
  send,
  onEnded,
  getFolder,
  startShell = startPty,
  findShell = findDefaultShell,
  isDirectory = isDirectoryOnDisk,
  homedir = os.homedir
}: SessionDeps): Session {
  let shell: Shell | null = null
  let scrollback = ''
  let state: { status: SessionStatus; exitCode: number | null; error: TerminalError | null } = {
    status: 'idle',
    exitCode: null,
    error: null
  }
  let disposed = false
  // The running shell was asked to end by {type:'kill'}.
  let endRequested = false
  let graceTimer: NodeJS.Timeout | undefined

  function setState(status: SessionStatus, exitCode: number | null, error: TerminalError | null): void {
    state = { status, exitCode, error }
    send({ type: 'state', ...state })
  }

  function fail(code: TerminalError['code'], message: string): void {
    const error = { code, message }
    setState('error', null, error)
    send({ type: 'error', error })
  }

  function startingFolder(): string {
    const folder = getFolder()
    return folder !== null && path.isAbsolute(folder) && isDirectory(folder) ? folder : homedir()
  }

  function start(size: { cols: number; rows: number }): void {
    let program: ShellProgram
    try {
      program = findShell()
    } catch (err) {
      fail('SHELL_NOT_FOUND', (err as Error).message)
      return
    }
    let started: Shell
    try {
      started = startShell({ ...program, cwd: startingFolder(), ...size })
    } catch (err) {
      fail('SPAWN_FAILED', `Could not start ${program.shellPath}: ${(err as Error).message}`)
      return
    }
    shell = started
    // Events of a disposed shell are dropped.
    started.onData((data) => {
      if (shell !== started) return
      scrollback = (scrollback + data).slice(-MAX_SCROLLBACK_CHARS)
      send({ type: 'data', data })
    })
    started.onExit((exitCode, signal) => {
      if (shell !== started) return
      shell = null
      clearTimeout(graceTimer)
      setState('exited', exitCode, null)
      send({ type: 'exit', exitCode, signal })
      if (endRequested) end()
    })
    setState('running', null, null)
  }

  // On macOS and Linux kill() only hangs up, which a shell can ignore (trap '' HUP) or be out of
  // reach of (exec sudo -i). Its tab closes all the same, and nothing it still prints is shown.
  function forceEnd(): void {
    const old = shell
    shell = null
    old?.forceKill?.()
    end()
  }

  function end(): void {
    disposed = true
    onEnded()
  }

  return {
    replay() {
      // The state last: its exit or error notice belongs under the old output.
      send({ type: 'replay', data: scrollback })
      send({ type: 'state', ...state })
    },
    handle(message) {
      if (disposed) return
      switch (message.type as SessionRequest['type']) {
        case 'start': {
          const size = readSize(message)
          if (!shell && size) start(size)
          return
        }
        case 'input':
          if (shell && typeof message.data === 'string') shell.write(message.data)
          return
        case 'resize': {
          const size = readSize(message)
          if (shell && size) shell.resize(size.cols, size.rows)
          return
        }
        case 'kill':
          if (!shell) {
            end()
            return
          }
          // Windows reports the exit about a second later; node-pty must not be told twice.
          if (endRequested) return
          endRequested = true
          if (shell.forceKill) graceTimer = setTimeout(forceEnd, KILL_GRACE_MS)
          shell.kill()
          return
      }
    },
    // Detaches the shell before killing it, so none of its later events reach the view.
    dispose() {
      disposed = true
      const old = shell
      shell = null
      clearTimeout(graceTimer)
      // The app quits: a shell that was already asked to end gets no more time.
      if (endRequested) old?.forceKill?.()
      else old?.kill()
    }
  }
}
