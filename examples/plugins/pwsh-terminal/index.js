'use strict'

// NovaPad loads this file with require() in the main process. It only wires the plugin API:
// the terminal page (view/, NOT-024) runs in a sandboxed sidebar iframe, and its MessagePort is
// handed to the shell session (session.js, NOT-023), which owns pwsh.
const { createSession } = require('./session')

const TERMINAL_VIEW = { id: 'terminal', title: 'PowerShell', entry: 'view/index.html' }
const MENU_LABEL = 'PowerShell Terminal'

function createPlugin(deps) {
  let view = null
  let session = null

  return {
    activate(api) {
      const newSession = deps.createSession()
      const newView = api.ui.registerSidebarView({
        ...TERMINAL_VIEW,
        onConnect: (port) => newSession.attach(port)
      })
      api.ui.addMenuItem({ label: MENU_LABEL, callback: () => newView.reveal() })
      session = newSession
      view = newView
    },
    deactivate() {
      if (view) view.dispose()
      if (session) session.dispose()
      view = null
      session = null
    }
  }
}

const { activate, deactivate } = createPlugin({ createSession })

module.exports = { activate, deactivate, createPlugin }
