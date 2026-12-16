import type { ShellProgram } from './defaultShell'
import type { StartShell } from './ptyShell'

export const FAKE_SHELL: ShellProgram = { shellPath: 'fake', args: [], env: {} }

/**
 * The shell of E2E runs (E2E_TEST=1), so the terminal's tests are the same on every machine. It
 * prints its folder and a number that tells one shell from the next, then echoes what is typed.
 */
export function createFakeShellStarter(): StartShell {
  let started = 0
  return ({ cwd }) => {
    started += 1
    const banner = `fake shell ${started} in ${cwd}\r\n> `
    let exit: (exitCode: number, signal: string | null) => void = () => {}
    let emit: (data: string) => void = () => {}
    return {
      onData: (cb) => {
        emit = cb
        setImmediate(() => cb(banner))
      },
      onExit: (cb) => {
        exit = cb
      },
      write: (data) => emit(data.replace(/\r/g, '\r\n> ')),
      resize: () => {},
      kill: () => setImmediate(() => exit(0, null))
    }
  }
}
