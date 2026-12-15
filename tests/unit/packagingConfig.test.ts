import { describe, it, expect, afterEach } from 'vitest'
import { createRequire } from 'module'
import path from 'path'

// The terminal's node-pty and xterm ship inside the pwsh-terminal plugin
// (examples/plugins/pwsh-terminal, staged by scripts/stage-pwsh-terminal.mjs),
// so the app itself carries no native module and needs no @electron/rebuild.
const require = createRequire(import.meta.url)
const CONFIG_PATH = path.resolve(__dirname, '../../electron-builder.cjs')

afterEach(() => {
  delete require.cache[CONFIG_PATH]
})

describe('electron-builder packaging config', () => {
  it('skips the native rebuild', () => {
    delete require.cache[CONFIG_PATH]
    expect(require(CONFIG_PATH).npmRebuild).toBe(false)
  })

  it('leaves node-pty and @xterm/xterm to the pwsh-terminal plugin', () => {
    const pkg = require(path.resolve(__dirname, '../../package.json'))
    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    expect(deps['node-pty']).toBeUndefined()
    expect(deps['@xterm/xterm']).toBeUndefined()
  })
})
