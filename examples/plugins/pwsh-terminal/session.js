'use strict'

// One shell session (NOT-023), the pwsh of one terminal tab. It owns the pty running pwsh and talks
// to that tab (view/, NOT-024) over a port per view mount, which sessions.js gives it, with
// NOT-020's messages:
//   view → session: {type:'start', cols, rows}, {type:'input', data}, {type:'resize', cols, rows},
//                   {type:'kill'}, {type:'restart'}
//   session → view: {type:'data', data}, {type:'exit', exitCode, signal}, {type:'error', error},
//                   and {type:'state', status, exitCode, error} whenever the status changes and,
//                   with {type:'replay', data}, on every connect.
// A view port closing does not end the shell; only {type:'kill'} or dispose() on deactivate does.
// {type:'kill'} is the tab's End session: once pwsh has exited (at once when none is running) the
// session ends, calls onEnded so sessions.js can close the tab, and ignores every later message.
// pwsh starts in the file browser's folder at start time and stays there when it changes later.
const fs = require('fs')
const os = require('os')
const path = require('path')
const { resolvePwsh, pwshArgs, executableExists } = require('./pwsh')
const { createPtyStarter } = require('./ptyShell')

const MAX_SCROLLBACK_CHARS = 200000
const MIN_CELLS = 1
const MAX_CELLS = 1000

// A folder that cannot be read (deleted, drive unplugged) counts as missing: pwsh starts at home.
function isDirectory(folder) {
  try {
    return fs.statSync(folder).isDirectory()
  } catch {
    return false
  }
}

function defaultDeps() {
  return {
    pluginDir: __dirname,
    platform: process.platform,
    arch: process.arch,
    envPath: process.env.PATH,
    existsSync: (candidate) => executableExists(candidate),
    isDirectory,
    homedir: os.homedir,
    getFolder: () => null,
    onEnded: () => {}
  }
}

function clampCells(value) {
  return Math.min(MAX_CELLS, Math.max(MIN_CELLS, Math.round(value)))
}

// {cols, rows} clamped to whole cells, or null when either is not a finite number.
function readSize(msg) {
  if (!Number.isFinite(msg.cols) || !Number.isFinite(msg.rows)) return null
  return { cols: clampCells(msg.cols), rows: clampCells(msg.rows) }
}

function createSession(overrides) {
  const deps = { ...defaultDeps(), ...overrides }
  const startShell = deps.startShell || createPtyStarter({ pluginDir: deps.pluginDir })
  const ports = new Set()
  let shell = null
  let size = null
  let scrollback = ''
  let state = { status: 'idle', exitCode: null, error: null }
  let disposed = false
  // The running shell was asked to end by {type:'kill'}.
  let endRequested = false

  function broadcast(msg) {
    for (const port of ports) port.postMessage(msg)
  }

  function setState(status, exitCode, error) {
    state = { status, exitCode, error }
    broadcast({ type: 'state', ...state })
  }

  function fail(code, message) {
    const error = { code, message }
    setState('error', null, error)
    broadcast({ type: 'error', error })
  }

  function startingFolder() {
    const folder = deps.getFolder()
    const usable = typeof folder === 'string' && path.isAbsolute(folder) && deps.isDirectory(folder)
    return usable ? folder : deps.homedir()
  }

  function start() {
    const cwd = startingFolder()
    let shellPath
    try {
      shellPath = resolvePwsh(deps)
    } catch (err) {
      fail('PWSH_NOT_FOUND', err.message)
      return
    }
    let started
    try {
      started = startShell({ shellPath, args: pwshArgs(deps.platform), cwd, ...size })
    } catch (err) {
      fail('SPAWN_FAILED', `Could not start pwsh: ${err.message}`)
      return
    }
    shell = started
    endRequested = false
    // Events of a shell that was restarted or disposed are dropped.
    started.onData((data) => {
      if (shell !== started) return
      scrollback = (scrollback + data).slice(-MAX_SCROLLBACK_CHARS)
      broadcast({ type: 'data', data })
    })
    started.onExit((exitCode, signal) => {
      if (shell !== started) return
      shell = null
      setState('exited', exitCode, null)
      broadcast({ type: 'exit', exitCode, signal })
      if (endRequested) endSession()
    })
    setState('running', null, null)
  }

  function endSession() {
    endRequested = false
    disposed = true
    deps.onEnded()
  }

  // Detaches the current shell before killing it, so none of its later events reach the view.
  function stopSilently() {
    const old = shell
    shell = null
    if (old) old.kill()
  }

  function handleMessage(msg) {
    if (disposed || !msg || typeof msg !== 'object') return
    switch (msg.type) {
      case 'start': {
        const requested = readSize(msg)
        if (shell || !requested) return
        size = requested
        start()
        return
      }
      case 'input':
        if (shell && typeof msg.data === 'string') shell.write(msg.data)
        return
      case 'resize': {
        const requested = readSize(msg)
        if (!shell || !requested) return
        size = requested
        shell.resize(size.cols, size.rows)
        return
      }
      case 'kill':
        if (!shell) {
          endSession()
          return
        }
        endRequested = true
        shell.kill()
        return
      case 'restart':
        if (!size) return
        stopSilently()
        start()
        return
    }
  }

  return {
    // Every view mount brings a new port; the session replays its state into it.
    attach(port) {
      ports.add(port)
      port.on('close', () => ports.delete(port))
      port.on('message', (event) => handleMessage(event.data))
      port.start()
      port.postMessage({ type: 'state', ...state })
      port.postMessage({ type: 'replay', data: scrollback })
    },
    // Called on deactivate: kills the shell and drops the attached ports.
    // After it, messages from any port still open are ignored, so no new pwsh can start.
    dispose() {
      disposed = true
      for (const port of ports) port.close()
      ports.clear()
      stopSilently()
    }
  }
}

module.exports = { createSession, MAX_SCROLLBACK_CHARS }
