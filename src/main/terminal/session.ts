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
import { executableExists, pwshArgs, resolvePwsh } from './pwsh'
import { startPty, type Shell, type StartShell } from './ptyShell'

/**
 * One shell session: the pwsh of one terminal tab. It outlives its view: only {type:'kill'} (the
 * tab's End session) or dispose() ends the shell. Once a killed shell has exited (at once when none
 * is running) the session ends, calls onEnded, and ignores every later message. pwsh starts in the
 * File Explorer's folder at start time and stays there when that changes later.
 */

export const MAX_SCROLLBACK_CHARS = 200_000

export interface SessionDeps {
  send: (event: SessionEvent) => void
  onEnded: () => void
  getFolder: () => string | null
  startShell?: StartShell
  findShell?: () => string
  platform?: NodeJS.Platform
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

// A folder that cannot be read (deleted, drive unplugged) counts as missing: pwsh starts at home.
function isDirectoryOnDisk(folder: string): boolean {
  try {
    return fs.statSync(folder).isDirectory()
  } catch {
    return false
  }
}

const findPwsh = (): string =>
  resolvePwsh({ platform: process.platform, envPath: process.env.PATH, exists: (p) => executableExists(p) })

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
  findShell = findPwsh,
  platform = process.platform,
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
    let shellPath: string
    try {
      shellPath = findShell()
    } catch (err) {
      fail('PWSH_NOT_FOUND', (err as Error).message)
      return
    }
    let started: Shell
    try {
      started = startShell({ shellPath, args: pwshArgs(platform), cwd: startingFolder(), ...size })
    } catch (err) {
      fail('SPAWN_FAILED', `Could not start pwsh: ${(err as Error).message}`)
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
      setState('exited', exitCode, null)
      send({ type: 'exit', exitCode, signal })
      if (endRequested) end()
    })
    setState('running', null, null)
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
          shell.kill()
          return
      }
    },
    // Detaches the shell before killing it, so none of its later events reach the view.
    dispose() {
      disposed = true
      const old = shell
      shell = null
      if (!endRequested) old?.kill()
    }
  }
}
