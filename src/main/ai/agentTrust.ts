import fs from 'fs'
import path from 'path'
import { app, BrowserWindow, dialog, type WebContents } from 'electron'

/**
 * Folders the user has agreed to run Claude Code in. A folder's own settings,
 * hooks and MCP servers can start programs as soon as a session opens, so the
 * question comes first, from a native dialog the renderer can't answer.
 */

const listFile = (): string => path.join(app.getPath('userData'), 'claude-agent', 'trusted-folders.json')

function readTrusted(): string[] {
  try {
    const list: unknown = JSON.parse(fs.readFileSync(listFile(), 'utf8'))
    return Array.isArray(list) ? list.filter((f): f is string => typeof f === 'string') : []
  } catch {
    // Missing or damaged: nothing is trusted, so the user is asked again.
    return []
  }
}

/** `folder` must be a real path. */
export async function ensureTrusted(folder: string, sender: WebContents): Promise<boolean> {
  const trusted = readTrusted()
  if (trusted.includes(folder)) return true

  const options = {
    type: 'question' as const,
    buttons: ['Trust folder', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    message: `Do you trust the files in “${path.basename(folder) || folder}”?`,
    detail: `Claude will work in ${folder}.\n\nThe mode picked in the panel decides what it asks about first, and this folder's own Claude settings, hooks and MCP servers can run programs without asking. Only continue if you trust where the folder came from.`
  }
  const win = BrowserWindow.fromWebContents(sender)
  const { response } = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options)
  if (response !== 0) return false

  fs.mkdirSync(path.dirname(listFile()), { recursive: true })
  fs.writeFileSync(listFile(), JSON.stringify([...trusted, folder], null, 2), 'utf8')
  return true
}
