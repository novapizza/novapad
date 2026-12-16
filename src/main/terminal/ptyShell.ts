import type * as NodePty from 'node-pty'
import type { ShellProgram } from './defaultShell'

/** One running shell, as session.ts drives it. */
export interface Shell {
  onData(cb: (data: string) => void): void
  onExit(cb: (exitCode: number, signal: string | null) => void): void
  write(data: string): void
  resize(cols: number, rows: number): void
  kill(): void
  /** Ends a shell that outlives kill(). Not on Windows, where kill() already ends it for certain. */
  forceKill?(): void
}

export interface ShellOptions extends ShellProgram {
  cwd: string
  cols: number
  rows: number
}

export type StartShell = (options: ShellOptions) => Shell

/** The part of node-pty's Windows pty that endShellFirst replaces. */
interface WindowsAgent {
  innerPid: number
  _getConsoleProcessList?: () => Promise<number[]>
}

/**
 * On Windows, node-pty's kill() lists the console's processes by forking process.execPath as Node,
 * closes the pseudo console, then ends the listed processes. Both halves are trouble here:
 *   - The packaged app has the RunAsNode fuse off (build/fuses.cjs), so the fork would start a
 *     second NovaPad.
 *   - Closing the console gives a busy shell 5 s to leave, which holds up End session and quitting.
 * So the list, which kill() asks for first, ends the shell itself and names nothing more to end;
 * closing the console then ends the shell's children. The method is private to node-pty, whose
 * version is pinned for this (package.json).
 */
function endShellFirst(proc: NodePty.IPty): void {
  const agent = (proc as unknown as { _agent?: WindowsAgent })._agent
  if (!agent?._getConsoleProcessList) return
  agent._getConsoleProcessList = () => {
    try {
      process.kill(agent.innerPid)
    } catch {
      // It already exited.
    }
    return Promise.resolve([])
  }
}

/** node-pty is loaded here, on the first shell, so the app starts without it. */
export const startPty: StartShell = ({ shellPath, args, env, cwd, cols, rows }) => {
  let nodePty: typeof NodePty
  try {
    nodePty = require('node-pty')
  } catch (err) {
    throw new Error(
      `the terminal's native module (node-pty) could not be loaded for ${process.platform}-${process.arch}: ${(err as Error).message}`
    )
  }
  return wrapPty(nodePty.spawn(shellPath, args, { name: 'xterm-256color', cols, rows, cwd, env }))
}

export function wrapPty(proc: NodePty.IPty, platform: NodeJS.Platform = process.platform): Shell {
  endShellFirst(proc)
  return {
    onData: (cb) => void proc.onData(cb),
    onExit: (cb) => void proc.onExit(({ exitCode, signal }) => cb(exitCode, signal ? String(signal) : null)),
    write: (data) => proc.write(data),
    resize: (cols, rows) => {
      try {
        proc.resize(cols, rows)
      } catch {
        // The shell has exited and node-pty has yet to report it.
      }
    },
    kill: () => proc.kill(),
    // node-pty ignores a failure here, such as a shell that now runs as root.
    ...(platform === 'win32' ? {} : { forceKill: () => proc.kill('SIGKILL') })
  }
}
