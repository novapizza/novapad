import {
  MAX_CELLS,
  MAX_TERMINALS,
  MIN_CELLS,
  type SessionEvent,
  type TerminalEvent,
  type TerminalRequest
} from '../../../../shared/terminal'

/**
 * The terminal panel's logic, free of xterm, React and window.api so it runs under vitest: one
 * xterm per session of main (main/terminal), fed from 'terminal:event'. terminalHost.ts wires it.
 */

/** The part of an xterm Terminal a tab uses. */
export interface TabTerminal {
  cols: number
  rows: number
  write(text: string, done?: () => void): void
  onData(cb: (data: string) => void): unknown
  onResize(cb: (size: { cols: number; rows: number }) => void): unknown
}

export interface TerminalTab {
  sessionId: string
  title: string
}

export interface TabsState {
  tabs: TerminalTab[]
  activeId: string | null
}

interface TabsDeps {
  send(message: TerminalRequest): void
  /** Make the session's xterm, and remove it. */
  openTab(sessionId: string): TabTerminal
  closeTab(sessionId: string): void
  onChange(state: TabsState): void
}

const RED = '\x1b[31m'
const GREY = '\x1b[90m'
const RESET = '\x1b[0m'

const exitNotice = (exitCode: number | null, signal: string | null): string =>
  signal ? `PowerShell was ended by ${signal}.` : `PowerShell exited with code ${exitCode}.`

/** Feeds one session's events to its terminal, and the user's keys and the grid's size back. */
function connectTerminal(
  sessionId: string,
  terminal: TabTerminal,
  send: TabsDeps['send']
): (event: SessionEvent) => void {
  // Main sends a live exit or start error twice: the new state, then the event. Only the first
  // state (a session that ended before this page loaded) shows a notice; later ones leave it to
  // the event, which also names the signal.
  let seenState = false
  // xterm answers the queries in what it draws (where is the cursor?). Those in a replay were
  // answered when they were new; a second answer would land in the shell as typed text.
  let replaying = false

  const size = () => ({ sessionId, cols: terminal.cols, rows: terminal.rows })
  // xterm moves down without returning to column 0 on a bare \n.
  const notice = (text: string, colour: string): void =>
    terminal.write(`\r\n${colour}${text.replace(/\r?\n/g, '\r\n')}${RESET}\r\n`)

  terminal.onData((data) => {
    if (!replaying) send({ type: 'input', sessionId, data })
  })
  terminal.onResize(() => send({ type: 'resize', ...size() }))

  return (event) => {
    switch (event.type) {
      case 'state': {
        const first = !seenState
        seenState = true
        if (event.status === 'idle') send({ type: 'start', ...size() })
        if (event.status === 'running') send({ type: 'resize', ...size() })
        if (!first) return
        if (event.error) notice(event.error.message, RED)
        if (event.status === 'exited') notice(exitNotice(event.exitCode, null), GREY)
        return
      }
      case 'data':
        terminal.write(event.data)
        return
      case 'replay':
        replaying = true
        terminal.write(event.data, () => (replaying = false))
        return
      case 'error':
        notice(event.error.message, RED)
        return
      case 'exit':
        notice(exitNotice(event.exitCode, event.signal), GREY)
    }
  }
}

export function createTerminalTabs({ send, openTab, closeTab, onChange }: TabsDeps) {
  const tabs: Array<TerminalTab & { receive: (event: SessionEvent) => void }> = []
  let activeId: string | null = null

  const find = (sessionId: string) => tabs.find((tab) => tab.sessionId === sessionId)
  const changed = (): void =>
    onChange({ tabs: tabs.map(({ sessionId, title }) => ({ sessionId, title })), activeId })

  function remove(sessionId: string): void {
    const index = tabs.findIndex((tab) => tab.sessionId === sessionId)
    if (index === -1) return
    tabs.splice(index, 1)
    closeTab(sessionId)
    if (activeId === sessionId) activeId = (tabs[index] ?? tabs[index - 1])?.sessionId ?? null
    changed()
  }

  return {
    receive(event: TerminalEvent): void {
      if (event.type === 'added') {
        const { sessionId, title } = event
        if (find(sessionId)) return
        tabs.push({ sessionId, title, receive: connectTerminal(sessionId, openTab(sessionId), send) })
        activeId = sessionId
        changed()
      } else if (event.type === 'closed') remove(event.sessionId)
      else find(event.sessionId)?.receive(event)
    },
    newSession(): void {
      if (tabs.length < MAX_TERMINALS) send({ type: 'new' })
    },
    /** End session for the active tab; its tab closes once main says the session ended. */
    endSession(): void {
      if (activeId) send({ type: 'kill', sessionId: activeId })
    },
    select(sessionId: string): void {
      if (sessionId === activeId || !find(sessionId)) return
      activeId = sessionId
      changed()
    }
  }
}

/** Ctrl+C alone, which copies a selection on Windows and Linux and otherwise interrupts the command.
 *  By keyCode, like xterm, so it is the same key on a non-Latin layout. */
export const isCtrlC = (e: Pick<KeyboardEvent, 'type' | 'keyCode' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>): boolean =>
  e.type === 'keydown' && e.keyCode === 67 && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey

const cellsIn = (length: number, cell: number): number =>
  Math.min(MAX_CELLS, Math.max(MIN_CELLS, Math.floor(length / cell)))

/** The grid of whole cells that fits an area, or null while the cell has no size (the panel is
 *  hidden, or the font isn't laid out). */
export function fitSize(
  area: { width: number; height: number },
  cell: { width: number; height: number }
): { cols: number; rows: number } | null {
  if (!(cell.width > 0 && cell.height > 0)) return null
  return { cols: cellsIn(area.width, cell.width), rows: cellsIn(area.height, cell.height) }
}
