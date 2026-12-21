import { BrowserWindow, dialog, ipcMain } from 'electron'
import { readVscodeTheme, type ThemeJson } from '../vscodeThemeFile'
import { extensionThemes, searchThemes, type ExtensionThemes, type OpenVsxPage } from '../openVsx'
import { openVsxFetch } from '../openVsxHttp'

export interface ThemeImportResult {
  canceled: boolean
  theme: ThemeJson | null
  error: string | null
}

/** Settings › Editor colours › Import VS Code theme: pick a theme file and
 *  return its JSON (includes merged). The renderer maps the colours. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

const errorOf = (err: unknown): string => (err instanceof Error ? err.message : 'Something went wrong.')

export function registerThemeImportHandlers(): void {
  // Settings › Editor colours › Browse Open VSX.
  ipcMain.handle('theme:openvsx-search', async (_e, query: unknown, offset: unknown): Promise<Result<OpenVsxPage>> => {
    try {
      return { ok: true, value: await searchThemes(openVsxFetch, String(query ?? ''), Number(offset) || 0) }
    } catch (err) {
      return { ok: false, error: errorOf(err) }
    }
  })
  ipcMain.handle('theme:openvsx-themes', async (_e, namespace: unknown, name: unknown): Promise<Result<ExtensionThemes>> => {
    try {
      return { ok: true, value: await extensionThemes(openVsxFetch, String(namespace ?? ''), String(name ?? '')) }
    } catch (err) {
      return { ok: false, error: errorOf(err) }
    }
  })

  ipcMain.handle('theme:import-vscode', async (event): Promise<ThemeImportResult> => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.OpenDialogOptions = {
      title: 'Import VS Code theme',
      properties: ['openFile'],
      filters: [{ name: 'VS Code colour theme', extensions: ['json', 'jsonc'] }],
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return { canceled: true, theme: null, error: null }
    try {
      return { canceled: false, theme: readVscodeTheme(result.filePaths[0]), error: null }
    } catch (err) {
      return { canceled: false, theme: null, error: (err as Error).message }
    }
  })
}
