import path from 'path'
import { BrowserWindow, Notification, type WebContents } from 'electron'
import type { AgentNotice } from '../../shared/claudeAgent'

/**
 * System notifications for the agent panel, for when the user is in another
 * app. Fixed words and the folder's name only: a lock screen may show them.
 */

const TITLES: Record<AgentNotice, string> = {
  ask: 'Claude needs your answer',
  done: 'Claude is done',
  failed: 'Claude stopped with an error'
}

/** The one shown per window. Also keeps it from being collected before a click. */
const shown = new Map<number, Notification>()

export function isAgentNotice(value: unknown): value is AgentNotice {
  return typeof value === 'string' && Object.keys(TITLES).includes(value)
}

export function notifyAgent(notice: AgentNotice, folder: string, sender: WebContents): void {
  const win = BrowserWindow.fromWebContents(sender)
  // Test windows never have focus and would fill the developer's screen.
  if (!win || win.isFocused() || process.env['NOVAPAD_TEST_QUIET'] === '1' || !Notification.isSupported()) return
  shown.get(win.id)?.close()

  const { id } = win
  const notification = new Notification({ title: TITLES[notice], body: path.basename(folder) })
  const clear = (): void => {
    if (shown.get(id) === notification) shown.delete(id)
  }
  shown.set(id, notification)
  notification.on('close', clear)
  notification.on('click', () => {
    clear()
    if (win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })
  // Back in NovaPad, the panel says it all.
  win.once('focus', () => notification.close())
  notification.show()
}
