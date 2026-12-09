import { describe, it, expect } from 'vitest'
import path from 'path'
import { EventEmitter } from 'events'
import { createPwshRunner } from '../../examples/plugins/pwsh-sort-lines/pwshRunner'

// The runner ships inside a plugin folder as plain CommonJS. Its boundaries (spawn, file lookup,
// OS platform/arch, PATH, timers) are injected so these tests never start a real pwsh.

const PLUGIN_DIR = path.join('plugins', 'pwsh-sort-lines')

function lookupDeps(existing: string[], overrides: Record<string, unknown> = {}) {
  return {
    pluginDir: PLUGIN_DIR,
    platform: 'linux',
    arch: 'x64',
    envPath: ['/usr/local/bin', '/usr/bin'].join(path.delimiter),
    existsSync: (p: string) => existing.includes(p),
    ...overrides
  }
}

describe('createPwshRunner().resolvePwsh', () => {
  it('prefers the pwsh bundled inside the plugin for this platform/arch', () => {
    const bundled = path.join(PLUGIN_DIR, 'pwsh', 'linux-x64', 'pwsh')
    const onPath = path.join('/usr/bin', 'pwsh')
    const runner = createPwshRunner(lookupDeps([bundled, onPath]))
    expect(runner.resolvePwsh()).toBe(bundled)
  })

  it('falls back to the first pwsh found on PATH when nothing is bundled', () => {
    const onPath = path.join('/usr/bin', 'pwsh')
    const runner = createPwshRunner(lookupDeps([onPath]))
    expect(runner.resolvePwsh()).toBe(onPath)
  })

  it('looks for pwsh.exe on Windows', () => {
    const bundled = path.join(PLUGIN_DIR, 'pwsh', 'win32-x64', 'pwsh.exe')
    const runner = createPwshRunner(lookupDeps([bundled], { platform: 'win32' }))
    expect(runner.resolvePwsh()).toBe(bundled)
  })

  it('throws a clear error naming where it looked when pwsh is not found', () => {
    const runner = createPwshRunner(lookupDeps([]))
    expect(() => runner.resolvePwsh()).toThrow(/PowerShell 7 \(pwsh\) not found.*linux-x64.*PATH/s)
  })

  it('defaults to the real platform, arch and PATH when they are not injected', () => {
    const fileName = process.platform === 'win32' ? 'pwsh.exe' : 'pwsh'
    const firstPathDir = (process.env.PATH || '').split(path.delimiter).filter(Boolean)[0]
    const onPath = path.join(firstPathDir, fileName)
    const runner = createPwshRunner({ pluginDir: PLUGIN_DIR, existsSync: (p: string) => p === onPath })
    expect(runner.resolvePwsh()).toBe(onPath)
  })
})

// Stand-in for a node ChildProcess: just the parts the runner uses.
class FakeChild extends EventEmitter {
  stdin = Object.assign(new EventEmitter(), {
    written: [] as string[],
    ended: false,
    write(chunk: string) {
      this.written.push(chunk)
      return true
    },
    end() {
      this.ended = true
    }
  })
  stdout = new EventEmitter()
  stderr = new EventEmitter()
  killed = false
  kill() {
    this.killed = true
    return true
  }
}

const PWSH = path.join('/usr/bin', 'pwsh')
const SCRIPT = path.join(PLUGIN_DIR, 'script.ps1')

function runDeps(overrides: Record<string, unknown> = {}) {
  const children: FakeChild[] = []
  const calls: { command: string; args: string[]; options?: Record<string, unknown> }[] = []
  const spawn = (command: string, args: string[], options?: Record<string, unknown>) => {
    calls.push({ command, args, options })
    const child = new FakeChild()
    children.push(child)
    return child
  }
  return { children, calls, deps: lookupDeps([PWSH], { spawn, ...overrides }) }
}

describe('createPwshRunner().run', () => {
  it('runs the script non-interactively, pipes the text to stdin and resolves with stdout', async () => {
    const { children, calls, deps } = runDeps()
    const runner = createPwshRunner(deps)

    const result = runner.run(SCRIPT, 'b\na\n')
    const child = children[0]
    expect(calls).toHaveLength(1)
    expect(calls[0].command).toBe(PWSH)
    expect(calls[0].args).toEqual(['-NoProfile', '-NonInteractive', '-File', SCRIPT])
    expect(child.stdin.written.join('')).toBe('b\na\n')
    expect(child.stdin.ended).toBe(true)

    // A UTF-8 character split across two chunks must still decode correctly.
    const bytes = Buffer.from('a\nb\né', 'utf8')
    child.stdout.emit('data', bytes.subarray(0, bytes.length - 1))
    child.stdout.emit('data', bytes.subarray(bytes.length - 1))
    child.emit('close', 0)
    await expect(result).resolves.toBe('a\nb\né')
  })

  it('pipes all three streams and hides the console window', () => {
    const { calls, deps } = runDeps()
    createPwshRunner(deps).run(SCRIPT, '')
    expect(calls[0].options).toEqual({ stdio: 'pipe', windowsHide: true })
  })

  it('bypasses the execution policy for this process only on Windows', () => {
    const winPwsh = path.join('C:/pwsh', 'pwsh.exe')
    const { calls, deps } = runDeps({
      platform: 'win32',
      envPath: 'C:/pwsh',
      existsSync: (p: string) => p === winPwsh
    })
    createPwshRunner(deps).run(SCRIPT, '')
    expect(calls[0].args).toEqual([
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      SCRIPT
    ])
  })

  it('rejects instead of throwing when pwsh is not found, and spawns nothing', async () => {
    const { calls, deps } = runDeps({ existsSync: () => false })
    const runner = createPwshRunner(deps)
    let result: Promise<string> | undefined
    expect(() => {
      result = runner.run(SCRIPT, 'x')
    }).not.toThrow()
    await expect(result).rejects.toThrow(/PowerShell 7 \(pwsh\) not found/)
    expect(calls).toEqual([])
  })

  it('rejects with the stderr text when pwsh exits non-zero', async () => {
    const { children, deps } = runDeps()
    const result = createPwshRunner(deps).run(SCRIPT, 'x')
    children[0].stderr.emit('data', Buffer.from('Boom: bad input\n'))
    children[0].emit('close', 1)
    await expect(result).rejects.toThrow('Boom: bad input')
  })

  it('names the exit code when pwsh exits non-zero without stderr', async () => {
    const { children, deps } = runDeps()
    const result = createPwshRunner(deps).run(SCRIPT, 'x')
    children[0].emit('close', 3)
    await expect(result).rejects.toThrow('pwsh exited with code 3')
  })

  it('rejects with the stderr text even when pwsh exits 0', async () => {
    const { children, deps } = runDeps()
    const result = createPwshRunner(deps).run(SCRIPT, 'x')
    children[0].stdout.emit('data', Buffer.from('partial'))
    children[0].stderr.emit('data', Buffer.from('Write-Error: something broke'))
    children[0].emit('close', 0)
    await expect(result).rejects.toThrow('Write-Error: something broke')
  })

  it('rejects when the process cannot be started', async () => {
    const { children, deps } = runDeps()
    const result = createPwshRunner(deps).run(SCRIPT, 'x')
    children[0].emit('error', new Error('spawn EACCES'))
    await expect(result).rejects.toThrow('spawn EACCES')
  })

  it('does not throw when stdin breaks because pwsh exited early', async () => {
    const { children, deps } = runDeps()
    const result = createPwshRunner(deps).run(SCRIPT, 'x')
    expect(() => children[0].stdin.emit('error', new Error('write EPIPE'))).not.toThrow()
    children[0].stderr.emit('data', Buffer.from('script failed'))
    children[0].emit('close', 1)
    await expect(result).rejects.toThrow('script failed')
  })
})

function fakeTimers() {
  const pending = new Map<number, { fn: () => void; ms: number }>()
  let nextId = 1
  return {
    pending,
    setTimeout: (fn: () => void, ms: number) => {
      pending.set(nextId, { fn, ms })
      return nextId++
    },
    clearTimeout: (id: number) => {
      pending.delete(id)
    },
    fireAll() {
      for (const [id, { fn }] of [...pending]) {
        pending.delete(id)
        fn()
      }
    }
  }
}

describe('createPwshRunner().run with a timeout', () => {
  it('kills pwsh and rejects when the timeout expires', async () => {
    const timers = fakeTimers()
    const { children, deps } = runDeps(timers)
    const result = createPwshRunner(deps).run(SCRIPT, 'x', { timeoutMs: 50 })
    expect([...timers.pending.values()].map((t) => t.ms)).toEqual([50])

    timers.fireAll()
    expect(children[0].killed).toBe(true)
    await expect(result).rejects.toThrow('pwsh timed out after 50 ms')
  })

  it('clears the timer when pwsh finishes in time', async () => {
    const timers = fakeTimers()
    const { children, deps } = runDeps(timers)
    const result = createPwshRunner(deps).run(SCRIPT, 'x', { timeoutMs: 50 })
    children[0].emit('close', 0)
    await expect(result).resolves.toBe('')
    expect(timers.pending.size).toBe(0)
  })

  it('sets no timer when no timeout is given', () => {
    const timers = fakeTimers()
    const { deps } = runDeps(timers)
    createPwshRunner(deps).run(SCRIPT, 'x')
    expect(timers.pending.size).toBe(0)
  })
})

describe('createPwshRunner().stopAll', () => {
  it('kills every pwsh still running and leaves finished ones alone', async () => {
    const { children, deps } = runDeps()
    const runner = createPwshRunner(deps)
    const finished = runner.run(SCRIPT, 'a')
    const running1 = runner.run(SCRIPT, 'b')
    const running2 = runner.run(SCRIPT, 'c')
    children[0].emit('close', 0)
    await finished

    runner.stopAll()
    expect(children.map((c) => c.killed)).toEqual([false, true, true])
    children[1].emit('close', null)
    children[2].emit('close', null)
    await expect(running1).rejects.toThrow()
    await expect(running2).rejects.toThrow()
  })
})
