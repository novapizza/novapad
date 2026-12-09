'use strict'

// Thin JS wrapper: NovaPad loads this file with require(); the PowerShell script does the work.
const path = require('path')
const { createPwshRunner } = require('./pwshRunner')

const MENU_LABEL = 'Sort Selected Lines (PowerShell)'
const SCRIPT_TIMEOUT_MS = 10000

function createPlugin(runner, scriptPath) {
  // Errors are reported here: NovaPad's native menu does not catch callback errors.
  async function sortSelection(api) {
    const selection = await api.editor.getSelectedText()
    if (!selection) {
      api.ui.showMessage('Select the lines to sort first', 'warn')
      return
    }
    try {
      const sorted = await runner.run(scriptPath, selection, { timeoutMs: SCRIPT_TIMEOUT_MS })
      api.editor.insertText(sorted)
    } catch (err) {
      api.ui.showMessage(`Sort Selected Lines failed: ${err.message}`, 'error')
    }
  }

  return {
    activate(api) {
      api.ui.addMenuItem({ label: MENU_LABEL, callback: () => sortSelection(api) })
    },
    deactivate() {
      runner.stopAll()
    }
  }
}

const { activate, deactivate } = createPlugin(
  createPwshRunner({ pluginDir: __dirname }),
  path.join(__dirname, 'sort-lines.ps1')
)

module.exports = { activate, deactivate, createPlugin }
