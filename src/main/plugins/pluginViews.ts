import * as path from 'path'

/**
 * Plugin side-panel views (NOT-020 › Smallest unavoidable app change).
 *
 * A plugin registers a view with `api.ui.registerSidebarView`. The renderer
 * shows the view's HTML (served over `novapad-plugin://`) in a sandboxed
 * iframe in the sidebar, and every mount of that iframe gets a fresh
 * MessageChannel: port1 goes to the plugin's `onConnect`, port2 to the iframe.
 * When the iframe goes away (panel switch, sidebar closed, or the panel
 * header's close button, which only hides the sidebar like every other panel)
 * port1 emits 'close'; that does not end the plugin's session. Per NOT-020's
 * contract (user decision on NOT-027) a session ends only on an explicit close
 * the view sends over its own port (e.g. `{type:'kill'}`) or on the plugin's
 * `deactivate()`; the app adds no separate close hook. Disabling the plugin
 * calls its `deactivate()` and removes its views here.
 *
 * Electron-free: the channel factory and the renderer notifications are
 * injected so this runs under vitest.
 */

export const PLUGIN_SCHEME = 'novapad-plugin'

/** NOT-020's rule for a view id: unique per plugin. */
const VIEW_ID_PATTERN = /^[a-z0-9-]{1,40}$/

/** The plugin name is the URL host, which a standard scheme lowercases and
 *  which cannot hold '/' or '@'; only names that survive that unchanged. */
const PLUGIN_HOST_PATTERN = /^[a-z0-9][a-z0-9._-]*$/

/** The part of Electron's MessagePortMain the registry uses. */
export interface ViewPort {
  close(): void
  on(event: 'close', listener: () => void): void
}

export interface SidebarViewDefinition<P> {
  id: string
  title: string
  /** HTML path relative to the plugin folder, e.g. 'view/index.html'. */
  entry: string
  /** Called on every view mount with the plugin's end of a new channel. */
  onConnect: (port: P) => void
}

export interface SidebarViewHandle {
  reveal(): void
  /** Hide the sidebar if it is showing this view; otherwise nothing. */
  hide(): void
  dispose(): void
}

export interface PluginViewInfo {
  pluginName: string
  viewId: string
  title: string
  url: string
}

export interface PluginViewHost<P> {
  createChannel(): { port1: P; port2: P }
  /** main → renderer `plugin:views-changed`. */
  viewsChanged(): void
  /** main → renderer `plugin:reveal-view`. */
  revealView(pluginName: string, viewId: string): void
  /** main → renderer `plugin:hide-view`. */
  hideView(pluginName: string, viewId: string): void
}

interface RegisteredView<P> {
  info: PluginViewInfo
  onConnect: (port: P) => void
  openPorts: Set<P>
}

const viewKey = (pluginName: string, viewId: string): string => `${pluginName}/${viewId}`

/** A relative entry path that stays inside the plugin folder, as a URL path. */
function normalizeEntry(entry: unknown): string | null {
  if (typeof entry !== 'string' || entry === '') return null
  const posix = entry.replace(/\\/g, '/')
  if (path.posix.isAbsolute(posix) || path.win32.isAbsolute(entry)) return null
  const normalized = path.posix.normalize(posix)
  if (normalized === '..' || normalized.startsWith('../') || normalized === '.') return null
  return normalized
}

function encodeUrlPath(relPath: string): string {
  return relPath.split('/').map(encodeURIComponent).join('/')
}

export class PluginViewRegistry<P extends ViewPort> {
  private views = new Map<string, RegisteredView<P>>()

  constructor(private host: PluginViewHost<P>) {}

  register(pluginName: string, view: SidebarViewDefinition<P>): SidebarViewHandle {
    const entry = this.validate(pluginName, view)
    const key = viewKey(pluginName, view.id)
    if (this.views.has(key)) {
      throw new Error(`View "${view.id}" is already registered by plugin "${pluginName}"`)
    }
    const registered: RegisteredView<P> = {
      info: {
        pluginName,
        viewId: view.id,
        title: view.title,
        url: `${PLUGIN_SCHEME}://${pluginName}/${encodeUrlPath(entry)}`
      },
      onConnect: view.onConnect,
      openPorts: new Set()
    }
    this.views.set(key, registered)
    this.host.viewsChanged()

    return {
      reveal: () => {
        if (this.views.get(key) === registered) this.host.revealView(pluginName, view.id)
      },
      hide: () => {
        if (this.views.get(key) === registered) this.host.hideView(pluginName, view.id)
      },
      dispose: () => {
        if (this.views.get(key) !== registered) return
        this.remove(key)
        this.host.viewsChanged()
      }
    }
  }

  list(): PluginViewInfo[] {
    return Array.from(this.views.values(), (v) => ({ ...v.info }))
  }

  hasViews(pluginName: string): boolean {
    return this.keysOf(pluginName).length > 0
  }

  /** `plugin:view-connect`: hand port1 to the plugin, return port2 for the iframe. */
  connect(request: unknown): { pluginName: string; viewId: string; port: P } {
    const { pluginName, viewId } = (request ?? {}) as { pluginName?: unknown; viewId?: unknown }
    const view =
      typeof pluginName === 'string' && typeof viewId === 'string'
        ? this.views.get(viewKey(pluginName, viewId))
        : undefined
    if (!view) throw new Error(`No view registered for ${JSON.stringify(request)}`)

    const { port1, port2 } = this.host.createChannel()
    try {
      view.onConnect(port1)
    } catch (err) {
      port1.close()
      port2.close()
      throw new Error(`onConnect failed for view "${view.info.viewId}" of plugin "${view.info.pluginName}": ${(err as Error)?.message ?? err}`)
    }
    view.openPorts.add(port1)
    port1.on('close', () => view.openPorts.delete(port1))
    return { pluginName: view.info.pluginName, viewId: view.info.viewId, port: port2 }
  }

  /** Disable / uninstall / reload: drop every view of the plugin. */
  removePlugin(pluginName: string): void {
    const keys = this.keysOf(pluginName)
    if (keys.length === 0) return
    for (const key of keys) this.remove(key)
    this.host.viewsChanged()
  }

  private keysOf(pluginName: string): string[] {
    return Array.from(this.views.values())
      .filter((v) => v.info.pluginName === pluginName)
      .map((v) => viewKey(pluginName, v.info.viewId))
  }

  private remove(key: string): void {
    const view = this.views.get(key)
    if (!view) return
    this.views.delete(key)
    for (const port of view.openPorts) port.close()
    view.openPorts.clear()
  }

  private validate(pluginName: string, view: SidebarViewDefinition<P>): string {
    if (!PLUGIN_HOST_PATTERN.test(pluginName)) {
      throw new Error(`Plugin name "${pluginName}" cannot host a sidebar view: use lowercase letters, digits, '.', '_' or '-'`)
    }
    if (typeof view?.id !== 'string' || !VIEW_ID_PATTERN.test(view.id)) {
      throw new Error(`Invalid view id ${JSON.stringify(view?.id)}: must match ${VIEW_ID_PATTERN}`)
    }
    if (typeof view.title !== 'string' || view.title.trim() === '') {
      throw new Error(`View "${view.id}" needs a title`)
    }
    if (typeof view.onConnect !== 'function') {
      throw new Error(`View "${view.id}" needs an onConnect function`)
    }
    const entry = normalizeEntry(view.entry)
    if (!entry) {
      throw new Error(`View "${view.id}" has an invalid entry ${JSON.stringify(view.entry)}: use a path inside the plugin folder`)
    }
    return entry
  }
}
