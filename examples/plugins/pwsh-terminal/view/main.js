'use strict'

// Wires the terminal page to the browser: one xterm (window.Terminal, from vendor/xterm.js) per
// tab, the tab strip, the panel's size, the new-session and close buttons and the host's window
// messages. The logic lives in terminalView.js, which the unit tests cover.
;(function () {
  const { openTerminal, createTabs, portFromConnectMessage, fitSize } = window.PwshTerminalView

  const area = document.getElementById('terminal')
  const strip = document.getElementById('tabs')
  const newButton = document.getElementById('new-session')
  const closeButton = document.getElementById('close-session')

  const showError = (message) => {
    const text = document.createElement('p')
    text.className = 'load-error'
    text.textContent = message
    area.replaceChildren(text)
    newButton.disabled = true
    closeButton.disabled = true
  }

  // sessionId → { terminal, pane }; only the active tab's pane is shown.
  const panes = new Map()
  let activeId = null

  // xterm sizes its screen to cols × rows whole cells, so one cell is the screen over the grid.
  const fit = ({ terminal, pane }) => {
    const screen = pane.querySelector('.xterm-screen')
    if (!screen) return
    const box = screen.getBoundingClientRect()
    const cell = { width: box.width / terminal.cols, height: box.height / terminal.rows }
    const size = fitSize({ width: area.clientWidth, height: area.clientHeight }, cell)
    if (size && (size.cols !== terminal.cols || size.rows !== terminal.rows)) terminal.resize(size.cols, size.rows)
  }

  let tabs = null
  tabs = createTabs({
    openTab(sessionId) {
      const pane = document.createElement('div')
      pane.className = 'pane'
      area.append(pane)
      const terminal = openTerminal({ Terminal: window.Terminal, container: pane, showError })
      if (!terminal) return null
      panes.set(sessionId, { terminal, pane })
      return terminal
    },
    closeTab(sessionId) {
      const entry = panes.get(sessionId)
      if (!entry) return
      panes.delete(sessionId)
      entry.terminal.dispose()
      entry.pane.remove()
    },
    showTabs({ tabs: list, activeId: id, canAdd }) {
      activeId = id
      strip.replaceChildren(
        ...list.map(({ sessionId, title }) => {
          const button = document.createElement('button')
          button.type = 'button'
          button.className = 'tab'
          button.setAttribute('role', 'tab')
          button.setAttribute('aria-selected', String(sessionId === id))
          button.textContent = title
          button.addEventListener('click', () => tabs.select(sessionId))
          return button
        })
      )
      for (const [sessionId, entry] of panes) entry.pane.hidden = sessionId !== id
      newButton.disabled = !canAdd
      closeButton.disabled = id === null
      const active = panes.get(id)
      if (active) {
        fit(active)
        active.terminal.focus()
      }
    }
  })

  new ResizeObserver(() => {
    const active = panes.get(activeId)
    if (active) fit(active)
  }).observe(area)

  window.addEventListener('message', (event) => {
    const port = portFromConnectMessage(event, window.parent)
    if (port) tabs.connect(port)
  })

  newButton.addEventListener('click', () => tabs.newSession())
  closeButton.addEventListener('click', () => tabs.closeSession())
})()
