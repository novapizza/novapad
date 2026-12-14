import { useEffect, useRef } from 'react'
import { useUIStore } from '../../store/uiStore'
import { PanelHeader } from '../nova/PanelHeader'
import { connectPluginView, themeMessage, type PluginViewInfo } from '../../utils/pluginViews'

/**
 * A plugin's sidebar view (NOT-020 › Renderer host): the plugin's own page in
 * a sandboxed iframe on novapad-plugin://, under the panel header. The iframe
 * has no window.api and no Node; its only link to the plugin is the
 * MessagePort it gets as `novapad:connect` on every load. It also gets
 * `novapad:theme` on load and on every theme change.
 *
 * Switching panels or closing the sidebar unmounts the iframe, so the
 * plugin's port closes; the plugin decides what that means for its session.
 */
export function PluginViewHost({ view, onClose }: { view: PluginViewInfo; onClose: () => void }) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const cancelConnectRef = useRef<(() => void) | null>(null)
  const theme = useUIStore((s) => s.theme)

  const handleLoad = (): void => {
    const frame = frameRef.current?.contentWindow
    if (!frame) return
    frame.postMessage(themeMessage(useUIStore.getState().theme), '*')
    cancelConnectRef.current?.()
    cancelConnectRef.current = connectPluginView({
      requestPort: () => window.api.plugin.connectView(view.pluginName, view.viewId),
      window,
      frame,
      pluginName: view.pluginName,
      viewId: view.viewId
    })
  }

  useEffect(() => () => cancelConnectRef.current?.(), [])

  useEffect(() => {
    frameRef.current?.contentWindow?.postMessage(themeMessage(theme), '*')
  }, [theme])

  return (
    <div className="flex flex-col h-full min-h-0" data-testid="plugin-view">
      <PanelHeader title={view.title} onClose={onClose} />
      <iframe
        ref={frameRef}
        src={view.url}
        sandbox="allow-scripts"
        title={view.title}
        onLoad={handleLoad}
        className="flex-1 min-h-0 w-full border-0"
        data-testid="plugin-view-frame"
      />
    </div>
  )
}
