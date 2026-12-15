'use strict'

// NovaPad loads this file with require() in the main process. It only wires the plugin API:
// the terminal page (view/, NOT-024) runs in a sandboxed sidebar iframe, and its MessagePort is
// handed to the sessions (sessions.js), one pwsh (session.js, NOT-023) per terminal tab.
const { createSessionManager } = require('./sessions')

const TERMINAL_VIEW = { id: 'terminal', title: 'PowerShell', entry: 'view/index.html' }
const MENU_LABEL = 'PowerShell Terminal'

let view = null
let session = null

// PluginLoader calls activate(api) only; the options let tests pass in fake sessions.
function activate(api, { makeSessions = createSessionManager } = {}) {
  let newView = null
  const newSession = makeSessions({
    getFolder: () => api.workspace.getFolder(),
    // The last tab's session ended: close the panel; opening it again starts a new pwsh.
    onEnded: () => newView && newView.hide()
  })
  newView = api.ui.registerSidebarView({
    ...TERMINAL_VIEW,
    onConnect: (port) => newSession.attach(port)
  })
  api.ui.addMenuItem({ label: MENU_LABEL, callback: () => newView.reveal() })
  session = newSession
  view = newView
}

function deactivate() {
  if (view) view.dispose()
  if (session) session.dispose()
  view = null
  session = null
}

module.exports = { activate, deactivate }
