import { createTerminalSession, type TerminalSession } from '../utils/terminalSession'
import { useUIStore } from './uiStore'

let session: TerminalSession | null = null

/**
 * The window's one terminal session. Created on first use and kept for the
 * window's life, because the sidebar unmounts the Terminal panel whenever it
 * is hidden; the panel only attaches to it and detaches from it. pwsh starts
 * in the File browser's folder (null = main picks the home folder).
 */
export function getTerminalSession(): TerminalSession {
  session ??= createTerminalSession(window.api.terminal, () => useUIStore.getState().workspaceFolder)
  return session
}
