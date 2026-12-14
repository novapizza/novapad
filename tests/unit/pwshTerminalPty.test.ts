import { describe, it, expect, vi } from 'vitest'
import path from 'path'
import { createPtyStarter } from '../../examples/plugins/pwsh-terminal/ptyShell'

// The node-pty adapter behind the session's startShell boundary (NOT-023). node-pty itself is the
// faked boundary: it ships only in the staged plugin folder, never in the repo.

const PLUGIN_DIR = path.join(path.sep, 'plugin')
const OPTS = { shellPath: '/usr/bin/pwsh', args: ['-NoProfile'], cwd: '/work', cols: 80, rows: 24 }

function fakePty() {
  let dataCb: (data: string) => void = () => {}
  let exitCb: (e: { exitCode: number; signal?: number }) => void = () => {}
  const proc = {
    pid: 77,
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(),
    onData: vi.fn((cb: (data: string) => void) => {
      dataCb = cb
    }),
    onExit: vi.fn((cb: (e: { exitCode: number; signal?: number }) => void) => {
      exitCb = cb
    })
  }
  const nodePty = { spawn: vi.fn(() => proc) }
  return { proc, nodePty, emitData: (d: string) => dataCb(d), emitExit: (e: { exitCode: number; signal?: number }) => exitCb(e) }
}

function starter(overrides: Record<string, unknown> = {}) {
  const pty = fakePty()
  const chmod = vi.fn()
  const env = { PATH: '/usr/bin' }
  const startShell = createPtyStarter({
    pluginDir: PLUGIN_DIR,
    platform: 'linux',
    arch: 'x64',
    env,
    chmod,
    loadNodePty: () => pty.nodePty,
    ...overrides
  })
  return { startShell, chmod, env, ...pty }
}

describe('pwsh-terminal node-pty adapter', () => {
  it('spawns the shell in a pty with the given size, folder and environment', () => {
    const { startShell, nodePty, env } = starter()

    const shell = startShell(OPTS)

    expect(nodePty.spawn).toHaveBeenCalledWith('/usr/bin/pwsh', ['-NoProfile'], {
      name: 'xterm-256color',
      cols: 80,
      rows: 24,
      cwd: '/work',
      env
    })
    expect(shell.pid).toBe(77)
  })

  it('forwards output, input, resize and kill', () => {
    const { startShell, proc, emitData } = starter()
    const shell = startShell(OPTS)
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

  it('reports the exit code, and the signal as a string or null', () => {
    const { startShell, emitExit } = starter()
    const shell = startShell(OPTS)
    const onExit = vi.fn()
    shell.onExit(onExit)

    emitExit({ exitCode: 0, signal: 0 })
    emitExit({ exitCode: 1, signal: 15 })

    expect(onExit).toHaveBeenNthCalledWith(1, 0, null)
    expect(onExit).toHaveBeenNthCalledWith(2, 1, '15')
  })

  it('makes the macOS spawn-helper executable once, before the first spawn', () => {
    const { startShell, chmod, nodePty } = starter({ platform: 'darwin', arch: 'arm64' })

    startShell(OPTS)
    startShell(OPTS)

    const helper = path.join(PLUGIN_DIR, 'node_modules', 'node-pty', 'prebuilds', 'darwin-arm64', 'spawn-helper')
    expect(chmod).toHaveBeenCalledTimes(1)
    expect(chmod).toHaveBeenCalledWith(helper, 0o755)
    expect(chmod.mock.invocationCallOrder[0]).toBeLessThan(nodePty.spawn.mock.invocationCallOrder[0])
  })

  it('leaves file modes alone on Windows and Linux', () => {
    const win = starter({ platform: 'win32' })
    const linux = starter()

    win.startShell(OPTS)
    linux.startShell(OPTS)

    expect(win.chmod).not.toHaveBeenCalled()
    expect(linux.chmod).not.toHaveBeenCalled()
  })

  it('throws when node-pty cannot be loaded, so the session can report it', () => {
    const { startShell } = starter({
      loadNodePty: () => {
        throw new Error("Cannot find module 'node-pty'")
      }
    })

    expect(() => startShell(OPTS)).toThrow("Cannot find module 'node-pty'")
  })

  // An unstaged copy of the plugin (its source folder) has no node_modules, and a staged one may
  // lack the binary for this platform. The view shows this message, so it says what to do.
  it('says which node-pty folder failed to load and how to get a working copy', () => {
    const { startShell } = starter({
      platform: 'win32',
      loadNodePty: () => {
        throw new Error("Cannot find module 'node-pty'")
      }
    })

    expect(() => startShell(OPTS)).toThrow(
      `The terminal's native module (node-pty) could not be loaded from ${path.join(PLUGIN_DIR, 'node_modules', 'node-pty')} for win32-x64`
    )
    expect(() => startShell(OPTS)).toThrow('scripts/stage-pwsh-terminal.mjs')
  })
})
