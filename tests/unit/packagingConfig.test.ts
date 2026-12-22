import { describe, it, expect, afterEach, vi } from 'vitest'
import { createRequire } from 'module'
import path from 'path'

// The terminal's node-pty is the app's one native module. Its Node-API binaries run in Electron as
// they are, so the app still needs no @electron/rebuild.
const require = createRequire(import.meta.url)
// electron-builder's own minimatch, so the patterns are read the way it reads them.
const { minimatch } = createRequire(
  createRequire(require.resolve('electron-builder/package.json')).resolve('app-builder-lib/package.json')
)('minimatch')
const CONFIG_PATH = path.resolve(__dirname, '../../electron-builder.cjs')

afterEach(() => {
  delete require.cache[CONFIG_PATH]
})

describe('electron-builder packaging config', () => {
  it('skips the native rebuild', () => {
    delete require.cache[CONFIG_PATH]
    expect(require(CONFIG_PATH).npmRebuild).toBe(false)
  })

  it('pins node-pty, whose private kill() helper the app replaces (main/terminal/ptyShell.ts)', () => {
    const pkg = require(path.resolve(__dirname, '../../package.json'))
    expect(pkg.dependencies['node-pty']).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it("unpacks node-pty's binaries, which the system cannot load from app.asar", () => {
    expect(require(CONFIG_PATH).asarUnpack).toEqual(['**/node_modules/node-pty/{build,prebuilds}/**'])
  })
})

describe('node-pty in the packaged app', () => {
  const FILES = [
    'package.json',
    'lib/index.js',
    'lib/worker/conoutSocketWorker.js',
    'lib/windowsTerminal.test.js',
    'binding.gyp',
    'src/win/conpty.cc',
    'build/Makefile',
    'build/Release/pty.node',
    'build/Release/conpty/conpty.dll',
    'build/Release/obj.target/pty/src/unix/pty.o',
    'prebuilds/win32-x64/conpty.node',
    'prebuilds/win32-x64/conpty.pdb',
    'prebuilds/win32-x64/winpty-agent.exe',
    'prebuilds/win32-x64/conpty/OpenConsole.exe',
    'prebuilds/win32-arm64/conpty.node',
    'prebuilds/darwin-x64/pty.node',
    'prebuilds/darwin-arm64/pty.node',
    'prebuilds/darwin-arm64/spawn-helper'
  ]
  const ALWAYS = ['package.json', 'lib/index.js', 'lib/worker/conoutSocketWorker.js']

  it.each([
    ['win', 'x64', ['prebuilds/win32-x64/conpty.node', 'prebuilds/win32-x64/winpty-agent.exe']],
    ['mac', 'arm64', ['prebuilds/darwin-arm64/pty.node', 'prebuilds/darwin-arm64/spawn-helper']],
    ['mac', 'x64', ['prebuilds/darwin-x64/pty.node']],
    // Compiled by `pnpm install`; the other targets have this file only if they were compiled too.
    ['linux', 'x64', []]
  ])('%s %s keeps its own binaries and leaves out the rest', (platform, arch, binaries) => {
    const config = require(CONFIG_PATH)
    const excluded = [...config.files, ...config[platform].files]
      .filter((pattern: string) => pattern.startsWith('!'))
      .map((pattern: string) => pattern.slice(1).replace('${arch}', arch))
    const kept = FILES.filter(
      (file) => !excluded.some((pattern) => minimatch(`node_modules/node-pty/${file}`, pattern, { dot: true }))
    )

    expect(kept).toEqual([...ALWAYS, 'build/Release/pty.node', ...binaries])
  })

  it("makes macOS's spawn-helper executable, for every arch there", () => {
    const { makeSpawnHelperExecutable } = require(path.resolve(__dirname, '../../scripts/spawn-helper.cjs'))
    const chmodSync = vi.fn()

    makeSpawnHelperExecutable('/pty', { readdirSync: () => ['darwin-arm64', 'win32-x64'], chmodSync })

    expect(chmodSync.mock.calls).toEqual([[path.join('/pty/prebuilds/darwin-arm64/spawn-helper'), 0o755]])
  })
})

describe('Claude Agent SDK in the packaged app', () => {
  const excludedBy = (file: string): boolean => {
    const config = require(CONFIG_PATH)
    return (config.files as string[])
      .filter((pattern) => pattern.startsWith('!'))
      .some((pattern) => minimatch(file, pattern.slice(1), { dot: true }))
  }

  it("leaves out the SDK's bundled Claude Code binaries, since the user's own claude is used", () => {
    expect(excludedBy('node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude')).toBe(true)
    expect(excludedBy('node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe')).toBe(true)
    expect(excludedBy('node_modules/@anthropic-ai/claude-agent-sdk-linux-x64/package.json')).toBe(true)
  })

  it('keeps the SDK itself, which main loads at runtime', () => {
    expect(excludedBy('node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs')).toBe(false)
    expect(excludedBy('node_modules/@anthropic-ai/claude-agent-sdk/package.json')).toBe(false)
  })
})
