'use strict'

// The terminal page's logic, free of the DOM: it renders the session's output into an xterm
// Terminal and talks to the plugin's session (session.js) only over the view's MessagePort, with
// NOT-009's messages as NOT-020 moved them onto the port:
//   view → session: {type:'start', cols, rows}, {type:'input', data}, {type:'resize', cols, rows}, {type:'kill'}
//   session → view: {type:'state', status, exitCode, error}, {type:'replay', data}, {type:'data', data},
//                   {type:'exit', exitCode, signal}, {type:'error', error: {code, message}}
// The page loads it with <script> (window.PwshTerminalView); the unit tests require() it.
;(function (root, factory) {
  const exported = factory()
  if (typeof module === 'object' && module.exports) module.exports = exported
  else root.PwshTerminalView = exported
})(typeof self !== 'undefined' ? self : globalThis, function () {
  const TERMINAL_OPTIONS = {
    cursorBlink: true,
    fontFamily: '"Cascadia Mono", Consolas, Menlo, "DejaVu Sans Mono", monospace',
    fontSize: 13
  }
  const CONNECT_MESSAGE = 'novapad:connect'
  // NOT-009 rule 4: the session clamps cols and rows to 1–1000.
  const MIN_CELLS = 1
  const MAX_CELLS = 1000

  const RED = '\x1b[31m'
  const GREY = '\x1b[90m'
  const RESET = '\x1b[0m'

  /** xterm moves down without returning to column 0 on a bare \n. */
  const toTerminalLines = (text) => text.replace(/\r?\n/g, '\r\n')

  const exitNotice = (exitCode, signal) =>
    signal ? `PowerShell was ended by ${signal}.` : `PowerShell exited with code ${exitCode}.`

  function createTerminalView({ terminal }) {
    let port = null

    const send = (message) => {
      if (port) port.postMessage(message)
    }

    const showNotice = (text, colour) => {
      terminal.write(`\r\n${colour}${toTerminalLines(text)}${RESET}\r\n`)
    }

    const showError = (error) => {
      if (error && typeof error.message === 'string') showNotice(error.message, RED)
    }

    const writeOutput = (data) => {
      if (typeof data === 'string') terminal.write(data)
    }

    // The session sends a live exit or start error twice: the new state, then the event. Only the
    // first state after connecting (a session that failed or exited before this view) shows a
    // notice; later ones leave it to the event, which also names the signal.
    let connectedState = false

    const handlers = {
      state(message) {
        const reconnected = !connectedState
        connectedState = true
        if (message.status === 'idle') send({ type: 'start', cols: terminal.cols, rows: terminal.rows })
        if (message.status === 'running') send({ type: 'resize', cols: terminal.cols, rows: terminal.rows })
        if (!reconnected) return
        if (message.status === 'error') showError(message.error)
        if (message.status === 'exited') showNotice(exitNotice(message.exitCode, null), GREY)
      },
      data(message) {
        writeOutput(message.data)
      },
      replay(message) {
        writeOutput(message.data)
      },
      error(message) {
        showError(message.error)
      },
      exit(message) {
        showNotice(exitNotice(message.exitCode, message.signal), GREY)
      }
    }

    terminal.onData((data) => send({ type: 'input', data }))
    terminal.onResize(({ cols, rows }) => send({ type: 'resize', cols, rows }))

    return {
      connect(newPort) {
        port = newPort
        port.onmessage = (event) => {
          const message = event.data
          if (message && typeof message === 'object' && Object.hasOwn(handlers, message.type)) {
            handlers[message.type](message)
          }
        }
      },
      // The only way the view ends the session: a port closing (panel switch, sidebar closed)
      // leaves it running (NOT-020's contract, user decision on NOT-027).
      closeSession() {
        send({ type: 'kill' })
      }
    }
  }

  /**
   * The view's MessagePort from a window message, or null. Only the host page (the iframe's
   * parent) hands it over, as `novapad:connect`.
   */
  function portFromConnectMessage(event, host) {
    if (event.source !== host || event.data?.type !== CONNECT_MESSAGE) return null
    return event.ports?.[0] ?? null
  }

  const cellsIn = (length, cellLength) =>
    Math.min(MAX_CELLS, Math.max(MIN_CELLS, Math.floor(length / cellLength)))

  /**
   * The grid of whole cells that fits the panel area, within the sizes the session accepts, or
   * null while the cell has no size yet (font not laid out).
   */
  function fitSize(area, cell) {
    if (!(cell.width > 0 && cell.height > 0)) return null
    return { cols: cellsIn(area.width, cell.width), rows: cellsIn(area.height, cell.height) }
  }

  const XTERM_MISSING =
    'The terminal could not start: view/vendor/xterm.js did not load. ' +
    'This copy of the plugin is its source folder. Install the folder staged by ' +
    'scripts/stage-pwsh-terminal.mjs instead (see the plugin README).'

  /**
   * An xterm Terminal opened in the panel container, or null after telling the user why not
   * (xterm missing or failing to open), so the panel never stays black without a word.
   */
  function openTerminal({ Terminal, container, showError }) {
    if (typeof Terminal !== 'function') {
      showError(XTERM_MISSING)
      return null
    }
    try {
      const terminal = new Terminal(TERMINAL_OPTIONS)
      terminal.open(container)
      return terminal
    } catch (err) {
      showError(`The terminal could not start: ${err && err.message ? err.message : err}`)
      return null
    }
  }

  return { TERMINAL_OPTIONS, createTerminalView, portFromConnectMessage, fitSize, openTerminal }
})
