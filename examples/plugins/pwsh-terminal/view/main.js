'use strict'

// Wires the terminal page to the browser: xterm (window.Terminal, from vendor/xterm.js), the
// panel's size, the close button and the host's window messages. The logic lives in
// terminalView.js, which the unit tests cover.
;(function () {
  const { openTerminal, createTerminalView, portFromConnectMessage, fitSize } = window.PwshTerminalView

  const container = document.getElementById('terminal')
  const closeButton = document.getElementById('close-session')

  const showError = (message) => {
    const text = document.createElement('p')
    text.className = 'load-error'
    text.textContent = message
    container.replaceChildren(text)
    closeButton.disabled = true
  }

  const terminal = openTerminal({ Terminal: window.Terminal, container, showError })
  if (!terminal) return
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

  closeButton.addEventListener('click', () => {
    view.closeSession()
    terminal.focus()
  })

  terminal.focus()
})()
