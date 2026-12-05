import { ipcMain } from 'electron'
import { UpdateManager } from '../update/UpdateManager'

export function registerUpdateHandlers(manager: UpdateManager): void {
  ipcMain.handle('update:check', async () => {
    await manager.checkForUpdates(true)
  })

  // Settings › About › Update: download the version the last check found.
  ipcMain.handle('update:download', async () => {
    await manager.download()
  })

  ipcMain.handle('update:install', () => {
    manager.quitAndInstall()
  })

  ipcMain.handle('update:capable', () => manager.isCapable())

  // Settings › About › Auto-update NovaPad.
  ipcMain.handle('update:set-auto', (_event, on: unknown) => {
    manager.setAutoUpdate(on === true)
  })
}
