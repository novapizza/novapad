'use strict'

// Wires the terminal page to the browser: xterm (window.Terminal, from vendor/xterm.js), the
// panel's size, the close button and the host's window messages. The logic lives in
// terminalView.js, which the unit tests cover.
;(function () {
  const { TERMINAL_OPTIONS, createTerminalView, portFromConnectMessage, fitSize } = window.PwshTerminalView

  const container = document.getElementById('terminal')
  const terminal = new window.Terminal(TERMINAL_OPTIONS)
  terminal.open(container)
  const view = createTerminalView({ terminal })

  // xterm sizes its screen to cols × rows whole cells, so one cell is the screen over the grid.
  const measureCell = () => {
    const screen = container.querySelector('.xterm-screen').getBoundingClientRect()
    return { width: screen.width / terminal.cols, height: screen.height / terminal.rows }
  }

  const fitToPanel = () => {
    const size = fitSize({ width: container.clientWidth, height: container.clientHeight }, measureCell())
    if (size && (size.cols !== terminal.cols || size.rows !== terminal.rows)) terminal.resize(size.cols, size.rows)
  }

  new ResizeObserver(fitToPanel).observe(container)

  window.addEventListener('message', (event) => {
    const port = portFromConnectMessage(event, window.parent)
    if (port) view.connect(port)
  })

  document.getElementById('close-session').addEventListener('click', () => {
    view.closeSession()
    terminal.focus()
  })

  terminal.focus()
})()
