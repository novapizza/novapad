import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { packSpecs, parseCliArgs, shipsNodePtyFile, stagePlugin } from '../../scripts/stage-pwsh-terminal.mjs'

// The staging script builds the plugin folder that gets zipped: the plugin source, node-pty with
// one prebuild folder per supported platform, and xterm's browser bundle for the view.

const PLUGIN_DIR = path.join(__dirname, '../../examples/plugins/pwsh-terminal')

function readManifest() {
  return JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'package.json'), 'utf8'))
}

describe('packSpecs', () => {
  it('fetches the exact node-pty and xterm versions the plugin manifest pins', () => {
    expect(packSpecs(readManifest())).toEqual(['node-pty@1.1.0', '@xterm/xterm@6.0.0'])
  })

  it('refuses a dependency that is not pinned to one exact version', () => {
    const manifest = { dependencies: { 'node-pty': '^1.1.0' } }

    expect(() => packSpecs(manifest)).toThrow(/node-pty.*\^1\.1\.0/)
  })

  // On Windows the spec reaches npm through a shell, so it may hold only npm name characters.
  it('refuses a dependency name that is not a valid npm package name', () => {
    const manifest = { dependencies: { 'node-pty & calc': '1.1.0' } }

    expect(() => packSpecs(manifest)).toThrow(/not a valid npm package name: node-pty & calc/)
  })
})

describe('shipsNodePtyFile', () => {
  it.each([
    'package.json',
    'LICENSE',
    'lib/index.js',
    'lib/worker/conoutSocketWorker.js',
    'typings/node-pty.d.ts',
    'prebuilds/win32-x64/pty.node',
    'prebuilds/win32-x64/winpty-agent.exe',
    'prebuilds/win32-x64/conpty/OpenConsole.exe',
    'prebuilds/darwin-x64/pty.node',
    'prebuilds/darwin-arm64/spawn-helper'
  ])('ships the runtime file %s', (file) => {
    expect(shipsNodePtyFile(file)).toBe(true)
  })

  it.each([
    // A build/ folder would win over prebuilds/ in node-pty's native module lookup.
    'build/Release/pty.node',
    'binding.gyp',
    'src/unix/pty.cc',
    'deps/winpty/src/agent/Agent.cc',
    'scripts/prebuild.js',
    'third_party/conpty/1.23.251008001/win10-x64/conpty.dll',
    'README.md',
    'lib/index.js.map',
    'lib/terminal.test.js',
    'prebuilds/win32-x64/pty.pdb',
    'prebuilds/win32-arm64/pty.node'
  ])('leaves out %s', (file) => {
    expect(shipsNodePtyFile(file)).toBe(false)
  })
})

describe('parseCliArgs', () => {
  it('reads the output folder and the Linux binary as absolute paths', () => {
    expect(parseCliArgs(['--out', 'stage', '--linux-pty', 'linux-out/pty.node'])).toEqual({
      outDir: path.resolve('stage'),
      linuxPty: path.resolve('linux-out/pty.node')
    })
  })

  it.each([
    [['--out', 'stage'], '--linux-pty'],
    [['--linux-pty', 'pty.node'], '--out']
  ])('names the missing argument in %j', (args, missing) => {
    expect(() => parseCliArgs(args)).toThrow(`Missing ${missing}`)
  })

  // A developer on Windows or macOS has no Linux pty.node (only CI builds it), so --local stages
  // a copy to install on this machine, with no Linux binary. CI keeps passing --linux-pty.
  it('stages for this machine only with --local, without a Linux binary', () => {
    expect(parseCliArgs(['--out', 'stage', '--local'])).toEqual({ outDir: path.resolve('stage'), linuxPty: null })
  })

  it('refuses --local together with --linux-pty', () => {
    expect(() => parseCliArgs(['--out', 'stage', '--local', '--linux-pty', 'pty.node'])).toThrow(
      '--local stages without the Linux binary: drop --linux-pty'
    )
  })
})

describe('stagePlugin', () => {
  let tmp: string

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-pwsh-terminal-'))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  function writeFile(file: string, content = file) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content)
  }

  // The unpacked npm packages, cut down to a few files of each kind.
  function fixtures() {
    const nodePtyDir = path.join(tmp, 'node-pty')
    for (const file of [
      'package.json',
      'lib/index.js',
      'build/Release/pty.node',
      'prebuilds/win32-x64/pty.node',
      'prebuilds/win32-x64/pty.pdb',
      'prebuilds/darwin-arm64/spawn-helper'
    ]) {
      writeFile(path.join(nodePtyDir, file))
    }
    const xtermDir = path.join(tmp, 'xterm')
    writeFile(path.join(xtermDir, 'lib/xterm.js'), 'xterm bundle')
    writeFile(path.join(xtermDir, 'css/xterm.css'), 'xterm styles')
    writeFile(path.join(xtermDir, 'LICENSE'), 'xterm licence')
    const linuxPty = path.join(tmp, 'linux-out', 'pty.node')
    writeFile(linuxPty, 'linux pty binary')
    return { pluginDir: PLUGIN_DIR, nodePtyDir, xtermDir, linuxPty, outDir: path.join(tmp, 'out') }
  }

  it('copies the plugin source into a folder named after the plugin', () => {
    const staged = stagePlugin(fixtures())

    expect(staged).toBe(path.join(tmp, 'out', 'pwsh-terminal'))
    for (const file of ['package.json', 'index.js', 'session.js', 'view/index.html']) {
      expect(fs.readFileSync(path.join(staged, file), 'utf8')).toBe(
        fs.readFileSync(path.join(PLUGIN_DIR, file), 'utf8')
      )
    }
  })

  it('puts the runtime part of node-pty and the Linux binary in the plugin node_modules', () => {
    const nodePty = path.join(stagePlugin(fixtures()), 'node_modules', 'node-pty')

    for (const file of ['package.json', 'lib/index.js', 'prebuilds/win32-x64/pty.node']) {
      expect(fs.existsSync(path.join(nodePty, file))).toBe(true)
    }
    expect(fs.existsSync(path.join(nodePty, 'build'))).toBe(false)
    expect(fs.existsSync(path.join(nodePty, 'prebuilds/win32-x64/pty.pdb'))).toBe(false)
    expect(fs.readFileSync(path.join(nodePty, 'prebuilds/linux-x64/pty.node'), 'utf8')).toBe(
      'linux pty binary'
    )
  })

  it("puts xterm's browser bundle and stylesheet in the view's vendor folder", () => {
    const vendor = path.join(stagePlugin(fixtures()), 'view', 'vendor')

    expect(fs.readFileSync(path.join(vendor, 'xterm.js'), 'utf8')).toBe('xterm bundle')
    expect(fs.readFileSync(path.join(vendor, 'xterm.css'), 'utf8')).toBe('xterm styles')
  })

  it("keeps xterm's MIT licence next to its vendored files", () => {
    const vendor = path.join(stagePlugin(fixtures()), 'view', 'vendor')

    expect(fs.readFileSync(path.join(vendor, 'xterm.LICENSE'), 'utf8')).toBe('xterm licence')
  })

  // node-pty 1.1.0 packs spawn-helper as 0644, and macOS then fails with "posix_spawnp failed".
  // Windows has no execute bit to read back, so the chmod call itself is checked.
  it('makes the macOS spawn-helper executable', () => {
    const chmod = vi.spyOn(fs, 'chmodSync')

    const staged = stagePlugin(fixtures())

    const helper = path.join(staged, 'node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper')
    expect(chmod).toHaveBeenCalledWith(helper, 0o755)
  })

  // Every file node-pty 1.1.0's win32-x64 prebuild loads or spawns: pty.node/conpty.node/
  // conpty_console_list.node are required by lib/, winpty-agent.exe and conpty/OpenConsole.exe are
  // spawned, and the DLLs are found next to them. One missing file breaks the Windows terminal.
  it('lays out every Windows x64 native file node-pty loads under prebuilds/win32-x64', () => {
    const windowsNativeFiles = [
      'pty.node',
      'conpty.node',
      'conpty_console_list.node',
      'winpty.dll',
      'winpty-agent.exe',
      'conpty/conpty.dll',
      'conpty/OpenConsole.exe'
    ]
    const options = fixtures()
    for (const file of windowsNativeFiles) {
      writeFile(path.join(options.nodePtyDir, 'prebuilds/win32-x64', file))
    }

    const prebuild = path.join(stagePlugin({ ...options, linuxPty: null }), 'node_modules/node-pty/prebuilds/win32-x64')

    const missing = windowsNativeFiles.filter((file) => !fs.existsSync(path.join(prebuild, file)))
    expect(missing).toEqual([])
  })

  // The view loads xterm by <script>/<link> from vendor/ (view/index.html); the staged folder
  // must hold every file it names, or the panel stays blank.
  it('stages every vendor file the terminal view loads', () => {
    const html = fs.readFileSync(path.join(PLUGIN_DIR, 'view/index.html'), 'utf8')
    const vendorRefs = [...html.matchAll(/(?:src|href)="(vendor\/[^"]+)"/g)].map((match) => match[1])

    const view = path.join(stagePlugin(fixtures()), 'view')

    expect(vendorRefs).toEqual(expect.arrayContaining(['vendor/xterm.js', 'vendor/xterm.css']))
    expect(vendorRefs.filter((ref) => !fs.existsSync(path.join(view, ref)))).toEqual([])
  })

  it('stages node-pty and xterm without a Linux binary for a local install', () => {
    const staged = stagePlugin({ ...fixtures(), linuxPty: null })
    const nodePty = path.join(staged, 'node_modules', 'node-pty')

    expect(fs.existsSync(path.join(nodePty, 'prebuilds/win32-x64/pty.node'))).toBe(true)
    expect(fs.existsSync(path.join(nodePty, 'prebuilds/linux-x64'))).toBe(false)
    expect(fs.readFileSync(path.join(staged, 'view/vendor/xterm.js'), 'utf8')).toBe('xterm bundle')
  })

  it('stops before staging anything when the Linux binary is missing', () => {
    const options = { ...fixtures(), linuxPty: path.join(tmp, 'missing', 'pty.node') }

    expect(() => stagePlugin(options)).toThrow(/Linux node-pty binary not found: .*missing/)
    expect(fs.existsSync(options.outDir)).toBe(false)
  })

  // Old files left in the folder would ship in the zip, a node-pty build/ folder among them.
  it('refuses to stage over a plugin folder that already exists', () => {
    const options = fixtures()
    const stale = path.join(options.outDir, 'pwsh-terminal', 'node_modules/node-pty/build/Release/pty.node')
    writeFile(stale)

    expect(() => stagePlugin(options)).toThrow(/already exists/)
    expect(fs.existsSync(path.join(options.outDir, 'pwsh-terminal', 'index.js'))).toBe(false)
  })
})
