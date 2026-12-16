import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { create } from 'zustand'
import type { TerminalEvent } from '../../../../shared/terminal'
import { useConfigStore } from '../../store/configStore'
import { useUIStore } from '../../store/uiStore'
import { readRole } from '../../utils/monacoThemes'
import { isMacOS } from '../../utils/platform'
import { createTerminalTabs, fitSize, isCtrlC, type TabsState } from './terminalTabs'

/**
 * The page's terminals. They live here, outside React, in one element that the panel takes in
 * wherever it is docked: moving or closing the panel neither rebuilds an xterm nor touches a shell.
 * After a window reload main replays each shell's scrollback into new ones.
 */

const FONT_SIZE = 13
/** xterm draws its scrollbar over the screen; this keeps the last column clear of it. */
const SCROLLBAR_WIDTH = 14

export const useTerminalTabs = create<TabsState>(() => ({ tabs: [], activeId: null }))

/** sessionId → its xterm and the element it draws in. Only the active tab's shows. */
const panes = new Map<string, { terminal: Terminal; pane: HTMLElement }>()

const host = document.createElement('div')
host.className = 'h-full overflow-hidden'

/** Whether main was asked for its sessions; false again once the last one ended. */
let attached = false
/** focusTerminal() ran before there was a terminal. */
let focusPending = false

const activePane = () => panes.get(useTerminalTabs.getState().activeId ?? '')

/** The app's roles as xterm colours (the terminal sits on the editor's fill). */
function terminalTheme() {
  const fg = readRole('fg')
  const background = readRole('editor')
  return {
    background,
    foreground: fg,
    cursor: fg,
    cursorAccent: background,
    selectionBackground: readRole('editor-selection')
  }
}

// xterm sizes its screen to cols × rows whole cells, so one cell is the screen over the grid.
function fit(): void {
  const active = activePane()
  const screen = active?.pane.querySelector('.xterm-screen')?.getBoundingClientRect()
  if (!active || !screen) return
  const { terminal } = active
  const size = fitSize(
    { width: host.clientWidth - SCROLLBAR_WIDTH, height: host.clientHeight },
    { width: screen.width / terminal.cols, height: screen.height / terminal.rows }
  )
  if (size && (size.cols !== terminal.cols || size.rows !== terminal.rows)) terminal.resize(size.cols, size.rows)
}

/** Fit again when the interface size or the monitor's scale changes the cell but not the panel. */
function followScale(): () => void {
  let query: MediaQueryList
  const watch = (): void => {
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
    query.addEventListener('change', onChange, { once: true })
  }
  const onChange = (): void => {
    watch()
    // After xterm's own listener for this has measured the new cell.
    requestAnimationFrame(fit)
  }
  watch()
  return () => query.removeEventListener('change', onChange)
}

export const terminalTabs = createTerminalTabs({
  send: (message) => window.api.terminal.send(message),
  openTab(sessionId) {
    const pane = document.createElement('div')
    pane.className = 'h-full'
    host.append(pane)
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: useConfigStore.getState().fontFamily,
      fontSize: FONT_SIZE,
      // Keeps the shell's ANSI colours readable on the light theme.
      minimumContrastRatio: 4.5,
      // Links a program prints (http and https only). xterm's own handler asks with confirm(), which
      // freezes Monaco. A link's text can hide its address, so the prompt shows the address.
      linkHandler: {
        activate: async (_event, url) => {
          if (await window.api.dialog.confirm('Open this link in your browser?', url, 'Open link')) window.open(url)
        }
      },
      theme: terminalTheme()
    })
    terminal.attachCustomKeyEventHandler((e) => {
      if (isMacOS() || !terminal.hasSelection() || !isCtrlC(e)) return true
      e.preventDefault()
      void navigator.clipboard.writeText(terminal.getSelection())
      terminal.clearSelection()
      return false
    })
    terminal.open(pane)
    panes.set(sessionId, { terminal, pane })
    // Sized before the shell starts, so its first lines are laid out for this panel.
    useTerminalTabs.setState({ activeId: sessionId })
    showActive()
    return terminal
  },
  closeTab(sessionId) {
    const entry = panes.get(sessionId)
    panes.delete(sessionId)
    entry?.terminal.dispose()
    entry?.pane.remove()
  },
  onChange(state) {
    useTerminalTabs.setState(state)
    showActive()
    // Only when the user is in the panel or asked for it, so a restored one leaves the editor be.
    if (focusPending || host.closest('[data-testid="terminal"]')?.contains(document.activeElement)) focusTerminal()
    // The last session ended: opening the panel again starts a new one.
    if (state.tabs.length === 0) {
      attached = false
      useUIStore.getState().closeTerminal()
    }
  }
})

export function focusTerminal(): void {
  const active = activePane()
  active?.terminal.focus()
  focusPending = !active
}

function showActive(): void {
  const { activeId } = useTerminalTabs.getState()
  for (const [sessionId, { pane }] of panes) pane.hidden = sessionId !== activeId
  fit()
}

/** Show the terminals in `slot`, connecting to main's sessions the first time. */
export function mountTerminals(slot: HTMLElement): () => void {
  slot.append(host)
  fit()
  if (!attached) {
    attached = true
    // xterm measures its cell once, so the font has to be there first.
    const { fontFamily } = useConfigStore.getState()
    void document.fonts.load(`${FONT_SIZE}px ${fontFamily}`).finally(() => window.api.terminal.attach())
  }
  const unfollowScale = followScale()
  return () => {
    unfollowScale()
    host.remove()
  }
}

new ResizeObserver(fit).observe(host)

window.api.on('terminal:event', (event) => terminalTabs.receive(event as TerminalEvent))

// Follow Settings › Appearance, Editor colours and Choose font. The mode's class lands on <html>
// in an effect after the store changes, hence the frame.
const restyle = (): void => {
  const theme = terminalTheme()
  for (const { terminal } of panes.values()) terminal.options.theme = theme
}
window.addEventListener('theme:roles-changed', restyle)
useUIStore.subscribe((s, prev) => {
  if (s.theme !== prev.theme) requestAnimationFrame(restyle)
})
useConfigStore.subscribe((s, prev) => {
  if (s.fontFamily === prev.fontFamily) return
  void document.fonts.load(`${FONT_SIZE}px ${s.fontFamily}`).finally(() => {
    for (const { terminal } of panes.values()) terminal.options.fontFamily = s.fontFamily
    fit()
  })
})
