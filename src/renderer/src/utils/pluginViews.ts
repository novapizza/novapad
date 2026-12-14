import { modeOf, type ThemeMode } from './themes'

/**
 * Renderer side of plugin sidebar views (NOT-020 › Renderer host), kept free
 * of React and window.api so it runs under vitest. PluginViewHost.tsx wires
 * these to the iframe, the page window and the preload bridge.
 */

export interface PluginViewInfo {
  pluginName: string
  viewId: string
  title: string
  url: string
}

/** A sidebar panel that shows a plugin view. */
export type PluginPanelId = `plugin:${string}/${string}`

/** The window message the preload posts with the view's port (see preload/index.ts). */
export const VIEW_PORT_MESSAGE = 'novapad:view-port'

/** Where the sidebar goes when the plugin view it shows is removed. */
const FALLBACK_PANEL = 'files'

export function pluginPanelId(pluginName: string, viewId: string): PluginPanelId {
  return `plugin:${pluginName}/${viewId}`
}

export function findPluginView(panel: string, views: PluginViewInfo[]): PluginViewInfo | undefined {
  return views.find((v) => pluginPanelId(v.pluginName, v.viewId) === panel)
}

export function isPluginPanel(panel: string): panel is PluginPanelId {
  return panel.startsWith('plugin:')
}

/** The sidebar panel to keep after the view list changed (plugin disabled, view disposed). */
export function panelAfterViewsChange<T extends string>(panel: T, views: PluginViewInfo[]): T | typeof FALLBACK_PANEL {
  if (isPluginPanel(panel) && !findPluginView(panel, views)) return FALLBACK_PANEL
  return panel
}

interface MessageWindow {
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void
}

interface ConnectDeps {
  /** invoke `plugin:view-connect`; the port then arrives as a window message. */
  requestPort(): Promise<unknown>
  window: MessageWindow
  /** The iframe's contentWindow. */
  frame: { postMessage(message: unknown, targetOrigin: string, transfer: Transferable[]): void }
  pluginName: string
  viewId: string
}

/**
 * One view mount: ask main for a channel and pass the view's port into the
 * iframe as `novapad:connect`. Only a message the preload posted on this
 * window (event.source === window) is trusted; the sandboxed iframe can post
 * to its parent too. Returns a cancel for an unmount before the port arrives.
 */
export function connectPluginView({ requestPort, window: win, frame, pluginName, viewId }: ConnectDeps): () => void {
  const onMessage = (event: MessageEvent): void => {
    const data = event.data as { type?: unknown; pluginName?: unknown; viewId?: unknown } | null
    if (event.source !== (win as unknown) || data?.type !== VIEW_PORT_MESSAGE) return
    if (data.pluginName !== pluginName || data.viewId !== viewId) return
    const port = event.ports?.[0]
    if (!port) return
    stop()
    frame.postMessage({ type: 'novapad:connect' }, '*', [port])
  }
  const stop = (): void => win.removeEventListener('message', onMessage)

  win.addEventListener('message', onMessage)
  requestPort().catch((err) => {
    stop()
    console.error(`[PluginViewHost] cannot connect view "${viewId}" of plugin "${pluginName}":`, err)
  })
  return stop
}

export function themeMessage(theme: string): { type: 'novapad:theme'; theme: ThemeMode } {
  return { type: 'novapad:theme', theme: modeOf(theme) }
}

interface FolderStore {
  getState(): { workspaceFolder: string | null }
  subscribe(listener: (state: { workspaceFolder: string | null }, prev: { workspaceFolder: string | null }) => void): () => void
}

/** Push the file browser's folder to main now and on every change (`workspace:folder-changed`). */
export function startFolderPush(store: FolderStore, send: (channel: string, folder: string | null) => void): () => void {
  send('workspace:folder-changed', store.getState().workspaceFolder)
  return store.subscribe((state, prev) => {
    if (state.workspaceFolder !== prev.workspaceFolder) send('workspace:folder-changed', state.workspaceFolder)
  })
}
