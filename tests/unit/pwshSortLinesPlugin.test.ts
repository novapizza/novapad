import { describe, it, expect, vi } from 'vitest'
import path from 'path'
import * as plugin from '../../examples/plugins/pwsh-sort-lines/index'

const { createPlugin } = plugin

// The example plugin's index.js is a thin wrapper: menu item, editor text in, runner, text out.
// The runner is faked here; its own behaviour is covered in pwshRunner.test.ts.

const SCRIPT = path.join('plugins', 'pwsh-sort-lines', 'sort-lines.ps1')

function fakeApi(selection: string) {
  const items: { label: string; callback: () => Promise<void> }[] = []
  return {
    items,
    editor: {
      getSelectedText: vi.fn(async () => selection),
      insertText: vi.fn()
    },
    ui: {
      addMenuItem: vi.fn((item: { label: string; callback: () => Promise<void> }) => items.push(item)),
      showMessage: vi.fn()
    }
  }
}

function fakeRunner(run: (script: string, input: string, options?: unknown) => Promise<string>) {
  return { run: vi.fn(run), stopAll: vi.fn() }
}

describe('pwsh-sort-lines example plugin', () => {
  it('adds one menu item that replaces the selection with the script output', async () => {
    const api = fakeApi('b\na\n')
    const runner = fakeRunner(async () => 'a\nb\n')
    createPlugin(runner, SCRIPT).activate(api)

    expect(api.items.map((i) => i.label)).toEqual(['Sort Selected Lines (PowerShell)'])
    await api.items[0].callback()

    expect(runner.run).toHaveBeenCalledWith(SCRIPT, 'b\na\n', { timeoutMs: 10000 })
    expect(api.editor.insertText).toHaveBeenCalledWith('a\nb\n')
  })

  it('warns and runs nothing when no text is selected', async () => {
    const api = fakeApi('')
    const runner = fakeRunner(async () => '')
    createPlugin(runner, SCRIPT).activate(api)
    await api.items[0].callback()

    expect(runner.run).not.toHaveBeenCalled()
    expect(api.ui.showMessage).toHaveBeenCalledWith('Select the lines to sort first', 'warn')
  })

  it('shows the runner error and leaves the text unchanged when the script fails', async () => {
    const api = fakeApi('b\na\n')
    const runner = fakeRunner(async () => {
      throw new Error('PowerShell 7 (pwsh) not found.')
    })
    createPlugin(runner, SCRIPT).activate(api)
    await api.items[0].callback()

    expect(api.editor.insertText).not.toHaveBeenCalled()
    expect(api.ui.showMessage).toHaveBeenCalledWith(
      'Sort Selected Lines failed: PowerShell 7 (pwsh) not found.',
      'error'
    )
  })

  it('stops running pwsh processes on deactivate', () => {
    const runner = fakeRunner(async () => '')
    createPlugin(runner, SCRIPT).deactivate()
    expect(runner.stopAll).toHaveBeenCalledTimes(1)
  })

  it('exports activate and deactivate the way PluginLoader requires', () => {
    expect(typeof plugin.activate).toBe('function')
    expect(typeof plugin.deactivate).toBe('function')
  })
})
