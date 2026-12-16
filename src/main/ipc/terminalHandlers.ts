import type { App, IpcMain, WebContents } from 'electron'
import { createFakeShellStarter, FAKE_SHELL } from '../terminal/fakeShell'
import { createTerminalSessions } from '../terminal/sessions'

export interface TerminalIpcDeps {
  ipc: Pick<IpcMain, 'on'>
  app: Pick<App, 'on'>
  /** The main window's page: the only one that may use the terminal, and where its output goes. */
  getMainContents: () => WebContents | null
  /** E2E runs get a fake shell (terminal/fakeShell.ts). */
  fakeShell: boolean
}

/**
 * IPC for the terminal panel (shared/terminal.ts has the messages), registered once. Shells belong
 * to main, so a window reload attaches to the running ones. The renderer names a session, types
 * into it and sizes it; which program runs, with which arguments and environment, is main's alone.
 */
export function registerTerminalHandlers({ ipc, app, getMainContents, fakeShell }: TerminalIpcDeps): void {
  // The File Explorer's folder, pushed by the renderer: where a new shell starts.
  let folder: string | null = null

  const sessions = createTerminalSessions({
    send: (event) => {
      const contents = getMainContents()
      if (contents && !contents.isDestroyed()) contents.send('terminal:event', event)
    },
    getFolder: () => folder,
    ...(fakeShell
      ? { startShell: createFakeShellStarter(), findShell: () => FAKE_SHELL, shellName: () => 'fake' }
      : {})
  })

  const onMain = (channel: string, handle: (payload: unknown) => void): void => {
    ipc.on(channel, (event, payload: unknown) => {
      if (event.sender === getMainContents()) handle(payload)
    })
  }
  onMain('terminal:attach', () => sessions.attach())
  onMain('terminal:message', (message) => sessions.handle(message))
  onMain('workspace:folder-changed', (value) => {
    if (value === null || (typeof value === 'string' && value !== '')) folder = value
  })

  // Not 'before-quit': the unsaved-changes prompt can still cancel the quit then.
  app.on('will-quit', () => sessions.dispose())
}
