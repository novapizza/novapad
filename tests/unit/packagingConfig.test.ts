import { describe, it, expect, afterEach } from 'vitest'
import { createRequire } from 'module'
import path from 'path'

// electron-builder.cjs reads process.env at load time, so each test loads a fresh copy.
const require = createRequire(import.meta.url)
const CONFIG_PATH = path.resolve(__dirname, '../../electron-builder.cjs')

const AZURE_VARS = {
  AZURE_TRUSTED_SIGNING_ENDPOINT: 'https://example.invalid',
  AZURE_CODE_SIGNING_ACCOUNT_NAME: 'placeholder-account',
  AZURE_CERT_PROFILE_NAME: 'placeholder-profile',
  AZURE_PUBLISHER_NAME: 'placeholder-publisher'
}

function loadConfig(env: Record<string, string> = {}) {
  const saved = { ...process.env }
  Object.assign(process.env, env)
  try {
    delete require.cache[CONFIG_PATH]
    return require(CONFIG_PATH)
  } finally {
    process.env = saved
  }
}

afterEach(() => {
  delete require.cache[CONFIG_PATH]
})

describe('electron-builder packaging config', () => {
  it('rebuilds native deps (node-pty) against Electron', () => {
    expect(loadConfig().npmRebuild).toBe(true)
  })

  it('unpacks node-pty from app.asar so its .node binaries and helpers can load', () => {
    expect(loadConfig().asarUnpack).toContain('**/node_modules/node-pty/**')
  })

  it('keeps the node-pty settings when Windows Azure signing is configured', () => {
    const config = loadConfig(AZURE_VARS)
    expect(config.win.azureSignOptions).toBeDefined()
    expect(config.npmRebuild).toBe(true)
    expect(config.asarUnpack).toContain('**/node_modules/node-pty/**')
  })

  it('strips the renderer-bundled @xterm packages from app.asar', () => {
    expect(loadConfig().files).toContain('!**/node_modules/@xterm/**')
  })

  it('does not strip node-pty from app.asar', () => {
    const files: string[] = loadConfig().files
    expect(files.some((f) => f.includes('node-pty'))).toBe(false)
  })

  // npmRebuild rebuilds every installed native prod dep. magika's optional
  // @tensorflow/tfjs-node is never used (magika runs on WebGL in the renderer),
  // so it must not be installed, or packaging would try to compile it too.
  it('keeps the unused native @tensorflow/tfjs-node out of the install', () => {
    const pkg = require(path.resolve(__dirname, '../../package.json'))
    expect(pkg.pnpm?.ignoredOptionalDependencies).toContain('@tensorflow/tfjs-node')
  })
})
