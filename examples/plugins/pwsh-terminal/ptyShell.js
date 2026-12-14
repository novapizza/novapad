'use strict'

// The session's startShell boundary on node-pty. node-pty is this plugin's own copy in
// node_modules/node-pty, with one prebuilds/<platform>-<arch> folder per shipped platform (see
// scripts/stage-pwsh-terminal.mjs). It is loaded on the first spawn, so the plugin still activates
// when it is missing and the session can report the failure to the view.
const fs = require('fs')
const path = require('path')

const TERMINAL_NAME = 'xterm-256color'
const EXECUTABLE_MODE = 0o755

function defaultDeps() {
  return {
    platform: process.platform,
    arch: process.arch,
    env: process.env,
    chmod: fs.chmodSync,
    loadNodePty: () => require('node-pty')
  }
}

// NovaPad's zip install drops file modes, so node-pty's macOS spawn-helper loses its execute bit.
function spawnHelperPath(pluginDir, arch) {
  return path.join(pluginDir, 'node_modules', 'node-pty', 'prebuilds', `darwin-${arch}`, 'spawn-helper')
}

// The plugin's source folder has no node_modules (it is staged by the script), and a staged copy
// may lack this platform's binary. The view shows this message, so it says what to do.
function loadNodePty(deps) {
  try {
    return deps.loadNodePty()
  } catch (err) {
    const folder = path.join(deps.pluginDir, 'node_modules', 'node-pty')
    throw new Error(
      `The terminal's native module (node-pty) could not be loaded from ${folder} for ` +
        `${deps.platform}-${deps.arch}: ${err.message}\n` +
        'Install the plugin folder staged by scripts/stage-pwsh-terminal.mjs (see the README), not its source folder.'
    )
  }
}

function createPtyStarter(overrides) {
  const deps = { ...defaultDeps(), ...overrides }
  let helperReady = deps.platform !== 'darwin'

  return function startShell({ shellPath, args, cwd, cols, rows }) {
    const nodePty = loadNodePty(deps)
    if (!helperReady) {
      deps.chmod(spawnHelperPath(deps.pluginDir, deps.arch), EXECUTABLE_MODE)
      helperReady = true
    }
    const proc = nodePty.spawn(shellPath, args, { name: TERMINAL_NAME, cols, rows, cwd, env: deps.env })
    return {
      pid: proc.pid,
      onData: (cb) => {
        proc.onData(cb)
      },
      onExit: (cb) => {
        proc.onExit(({ exitCode, signal }) => cb(exitCode, signal ? String(signal) : null))
      },
      write: (data) => proc.write(data),
      resize: (newCols, newRows) => proc.resize(newCols, newRows),
      kill: () => proc.kill()
    }
  }
}

module.exports = { createPtyStarter }
