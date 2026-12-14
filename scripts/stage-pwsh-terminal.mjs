// Stages the self-contained pwsh-terminal plugin folder, ready to zip:
//   node scripts/stage-pwsh-terminal.mjs --out <dir> --linux-pty <pty.node>
// or, to install on this Windows or macOS machine (no Linux binary in the result):
//   node scripts/stage-pwsh-terminal.mjs --out <dir> --local
// It fetches the node-pty and @xterm/xterm versions pinned in the plugin's package.json with
// `npm pack`, and copies upstream's Windows and macOS prebuilds plus a Linux pty.node built in CI
// (.github/workflows/pwsh-terminal-plugin.yml) into the plugin's own node_modules. Zip the result
// on macOS or Linux (`zip -r -y`) so spawn-helper keeps its execute bit.
import { spawnSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { parseArgs } from 'util'

const PLUGIN_DIR = fileURLToPath(new URL('../examples/plugins/pwsh-terminal', import.meta.url))
const EXACT_VERSION = /^\d+\.\d+\.\d+$/
const NPM_PACKAGE_NAME = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/

/** The `${process.platform}-${process.arch}` folders the plugin ships a node-pty binary for. */
export const NATIVE_PLATFORMS = ['win32-x64', 'darwin-x64', 'darwin-arm64', 'linux-x64']

const NODE_PTY_ROOT_FILES = ['package.json', 'LICENSE']
const NODE_PTY_RUNTIME_DIRS = ['lib/', 'typings/']
const NOT_SHIPPED = /\.(map|pdb)$|\.test\.js$/
const USAGE =
  'Usage: node scripts/stage-pwsh-terminal.mjs --out <dir> --linux-pty <pty.node> ' +
  '(or --out <dir> --local, to install on this Windows or macOS machine)'
const SPAWN_HELPER = 'spawn-helper'
const EXECUTABLE_MODE = 0o755

/**
 * Whether a file of the node-pty package (path relative to its root, with `/`) belongs in the
 * plugin: only what loads at runtime, and prebuilds only for NATIVE_PLATFORMS. Sources, build
 * scripts and debug symbols stay out, and so does any build/ folder, which would win over
 * prebuilds/ in node-pty's native module lookup.
 */
export function shipsNodePtyFile(file) {
  if (NOT_SHIPPED.test(file)) return false
  if (NODE_PTY_ROOT_FILES.includes(file)) return true
  if (NODE_PTY_RUNTIME_DIRS.some((dir) => file.startsWith(dir))) return true
  return NATIVE_PLATFORMS.some((platform) => file.startsWith(`prebuilds/${platform}/`))
}

/**
 * The npm specs to fetch, taken from the plugin manifest's dependencies. Each must be pinned to
 * one exact version, so every staged zip ships the same binaries.
 */
export function packSpecs(manifest) {
  return Object.entries(manifest.dependencies).map(([name, version]) => {
    if (!NPM_PACKAGE_NAME.test(name)) throw new Error(`Plugin dependency is not a valid npm package name: ${name}`)
    if (!EXACT_VERSION.test(version)) {
      throw new Error(`Plugin dependency ${name} must be pinned to an exact version, got "${version}"`)
    }
    return `${name}@${version}`
  })
}

/**
 * `--out <dir> --linux-pty <file>`, resolved against the current folder. `--local` instead of
 * `--linux-pty` stages a copy to install on this Windows or macOS machine: linuxPty is null.
 */
export function parseCliArgs(args) {
  const { values } = parseArgs({
    args,
    options: { out: { type: 'string' }, 'linux-pty': { type: 'string' }, local: { type: 'boolean' } }
  })
  if (values.local && values['linux-pty']) {
    throw new Error(`--local stages without the Linux binary: drop --linux-pty. ${USAGE}`)
  }
  const required = values.local ? ['out'] : ['out', 'linux-pty']
  for (const name of required) {
    if (!values[name]) throw new Error(`Missing --${name}. ${USAGE}`)
  }
  const linuxPty = values.local ? null : path.resolve(values['linux-pty'])
  return { outDir: path.resolve(values.out), linuxPty }
}

function readManifest(pluginDir) {
  return JSON.parse(fs.readFileSync(path.join(pluginDir, 'package.json'), 'utf8'))
}

/**
 * Builds `<outDir>/<plugin name>/` from the plugin source and the unpacked npm packages.
 * linuxPty null (a `--local` stage) leaves the Linux binary out. Returns the staged folder.
 */
export function stagePlugin({ pluginDir, nodePtyDir, xtermDir, linuxPty, outDir }) {
  // Upstream ships no Linux prebuild; CI builds it from the same node-pty version.
  if (linuxPty !== null && !fs.existsSync(linuxPty)) throw new Error(`Linux node-pty binary not found: ${linuxPty}`)
  const staged = path.join(outDir, readManifest(pluginDir).name)
  // Leftovers would ship too, and a node-pty build/ folder would win over prebuilds/.
  if (fs.existsSync(staged)) throw new Error(`Staged plugin folder already exists: ${staged}`)
  fs.cpSync(pluginDir, staged, { recursive: true })
  const nodePty = path.join(staged, 'node_modules', 'node-pty')
  copyNodePty(nodePtyDir, nodePty)
  if (linuxPty !== null) copyFile(linuxPty, path.join(nodePty, 'prebuilds', 'linux-x64', 'pty.node'))
  // The view runs in a sandboxed iframe with no bundler: it loads xterm's UMD build by <script>.
  const vendor = path.join(staged, 'view', 'vendor')
  copyFile(path.join(xtermDir, 'lib', 'xterm.js'), path.join(vendor, 'xterm.js'))
  copyFile(path.join(xtermDir, 'css', 'xterm.css'), path.join(vendor, 'xterm.css'))
  copyFile(path.join(xtermDir, 'LICENSE'), path.join(vendor, 'xterm.LICENSE'))
  return staged
}

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(from, to)
}

function copyNodePty(from, to) {
  for (const entry of fs.readdirSync(from, { recursive: true })) {
    const source = path.join(from, entry)
    const file = entry.split(path.sep).join('/')
    if (!fs.statSync(source).isFile() || !shipsNodePtyFile(file)) continue
    const target = path.join(to, entry)
    copyFile(source, target)
    // node-pty packs spawn-helper without the execute bit; macOS then fails with posix_spawnp.
    if (path.basename(target) === SPAWN_HELPER) fs.chmodSync(target, EXECUTABLE_MODE)
  }
}

function run(command, args, cwd) {
  const options = { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }
  // npm is npm.cmd on Windows, which Node starts only through a shell, as one command line. Its
  // args are a spec checked by packSpecs and fixed flags, never a path.
  const result =
    command === 'npm' && process.platform === 'win32'
      ? spawnSync([command, ...args].join(' '), { ...options, shell: true })
      : spawnSync(command, args, options)
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed with exit code ${result.status}`)
  }
  return result.stdout
}

/** Downloads one npm package with `npm pack` (no install scripts run) and unpacks it. */
function fetchPackage(spec, workDir) {
  const [{ filename }] = JSON.parse(run('npm', ['pack', spec, '--json'], workDir))
  const folder = filename.replace(/\.tgz$/, '')
  fs.mkdirSync(path.join(workDir, folder))
  // Relative paths: GNU tar reads a "C:" prefix as a remote host.
  run('tar', ['-xzf', filename, '-C', folder, '--strip-components=1'], workDir)
  return path.join(workDir, folder)
}

function main() {
  const { outDir, linuxPty } = parseCliArgs(process.argv.slice(2))
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-pwsh-terminal-'))
  try {
    const fetched = {}
    for (const spec of packSpecs(readManifest(PLUGIN_DIR))) {
      fetched[spec.slice(0, spec.lastIndexOf('@'))] = fetchPackage(spec, workDir)
    }
    const staged = stagePlugin({
      pluginDir: PLUGIN_DIR,
      nodePtyDir: fetched['node-pty'],
      xtermDir: fetched['@xterm/xterm'],
      linuxPty,
      outDir
    })
    console.log(`Staged ${staged}`)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (err) {
    console.error(err instanceof Error ? err.message : err)
    process.exitCode = 1
  }
}
