import type { IpcMain, IpcMainEvent, IpcMainInvokeEvent, MessagePortMain, WebContents } from 'electron'
import type { PluginViewInfo } from '../plugins/pluginViews'

/**
 * IPC for plugin sidebar views (NOT-020 › IPC). ipcMain is passed in so the
 * routing is testable without Electron.
 *
 *   plugin:views              invoke  renderer → main  the registered views
 *   plugin:view-connect       invoke  renderer → main  {pluginName, viewId}; the
 *                                                     view's port comes back on
 *                                                     'plugin:view-port'
 *   workspace:folder-changed  send    renderer → main  string | null, main window only
 */

export interface PluginViewIpcDeps {
  views: {
    list(): PluginViewInfo[]
    connect(request: unknown): { pluginName: string; viewId: string; port: MessagePortMain }
  }
  workspace: { set(folder: unknown): void }
  isMainWindow(sender: WebContents): boolean
}

type Ipc = Pick<IpcMain, 'handle' | 'on'>

export function registerPluginViewHandlers(ipc: Ipc, deps: PluginViewIpcDeps): void {
  ipc.handle('plugin:views', () => deps.views.list())

  ipc.handle('plugin:view-connect', (event: IpcMainInvokeEvent, request: unknown) => {
    const { pluginName, viewId, port } = deps.views.connect(request)
    event.sender.postMessage('plugin:view-port', { pluginName, viewId }, [port])
  })

  ipc.on('workspace:folder-changed', (event: IpcMainEvent, folder: unknown) => {
    if (!deps.isMainWindow(event.sender)) return
    deps.workspace.set(folder)
  })
}
