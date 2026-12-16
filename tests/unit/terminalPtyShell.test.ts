import { describe, it, expect, vi } from 'vitest'
import { wrapPty } from '../../src/main/terminal/ptyShell'

// The node-pty adapter behind the session's startShell boundary, over a faked pty.

function fakePty(extra: Record<string, unknown> = {}) {
  let dataCb: (data: string) => void = () => {}
  let exitCb: (e: { exitCode: number; signal?: number }) => void = () => {}
  const proc = {
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(),
    onData: (cb: typeof dataCb) => {
      dataCb = cb
    },
    onExit: (cb: typeof exitCb) => {
      exitCb = cb
    },
    ...extra
  }
  return {
    proc,
    shell: wrapPty(proc as never),
    emitData: (d: string) => dataCb(d),
    emitExit: (e: { exitCode: number; signal?: number }) => exitCb(e)
  }
}

describe('terminal node-pty adapter', () => {
  it('forwards output, input, resize and kill', () => {
    const { shell, proc, emitData } = fakePty()
    const onData = vi.fn()
    shell.onData(onData)

    emitData('hi')
    shell.write('dir\r')
    shell.resize(100, 30)
    shell.kill()

    expect(onData).toHaveBeenCalledWith('hi')
    expect(proc.write).toHaveBeenCalledWith('dir\r')
    expect(proc.resize).toHaveBeenCalledWith(100, 30)
    expect(proc.kill).toHaveBeenCalledTimes(1)
  })

  it('forces a shell to end with SIGKILL, except on Windows, where node-pty takes no signal', () => {
    const { proc } = fakePty()

    wrapPty(proc as never, 'linux').forceKill!()

    expect(proc.kill).toHaveBeenCalledWith('SIGKILL')
    expect(wrapPty(proc as never, 'win32').forceKill).toBeUndefined()
  })

  it('ignores a resize that node-pty refuses because the shell has just exited', () => {
    const { shell, proc } = fakePty()
    proc.resize.mockImplementation(() => {
      throw new Error('Cannot resize a pty that has already exited')
    })

    expect(() => shell.resize(100, 30)).not.toThrow()
  })

  it('reports the exit code, and the signal as a string or null', () => {
    const { shell, emitExit } = fakePty()
    const onExit = vi.fn()
    shell.onExit(onExit)

    emitExit({ exitCode: 0, signal: 0 })
    emitExit({ exitCode: 1, signal: 15 })

    expect(onExit).toHaveBeenNthCalledWith(1, 0, null)
    expect(onExit).toHaveBeenNthCalledWith(2, 1, '15')
  })

  // node-pty's own kill() on Windows forks process.execPath, which in the packaged app starts a
  // second NovaPad, and closes the console before the shell has ended (see endShellFirst).
  it('ends the shell itself when node-pty asks for the console processes, without a fork', async () => {
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => {
      throw new Error('ESRCH')
    })
    const forkApp = vi.fn()
    const agent = { innerPid: 77, _getConsoleProcessList: forkApp }
    fakePty({ _agent: agent })

    await expect((agent._getConsoleProcessList as () => Promise<number[]>)()).resolves.toEqual([])
    expect(kill).toHaveBeenCalledWith(77)
    expect(forkApp).not.toHaveBeenCalled()
    kill.mockRestore()
  })

  it.runIf(process.platform === 'win32')('overrides a method the installed node-pty still has', () => {
    const { WindowsPtyAgent } = require('node-pty/lib/windowsPtyAgent')

    expect(WindowsPtyAgent.prototype._getConsoleProcessList).toBeTypeOf('function')
  })
})
