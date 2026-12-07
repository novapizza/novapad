import React, { useEffect, type ReactNode } from 'react'
import { Columns2, Eye, Maximize2 } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { PanelHeader } from '../nova/PanelHeader'
import { Segmented } from '../nova/Segmented'
import { useKeyTip } from '../editor/TopBar'

type Layout = 'side' | 'inline' | 'full'

/**
 * The shared frame of the four previews (Markdown, JSON, CSV, SQL plan;
 * design/STYLEGUIDE.md › Previews). Each pane calls this hook for:
 *   - `fullscreen` flag
 *   - `sectionClass` for its outer <section>
 *   - Escape-to-exit while full screen
 * and renders <PreviewHeader> as its first child.
 */
export function usePreviewFullscreen() {
  const fullscreen = useUIStore((s) => s.previewFullscreen)
  const setFullscreen = useUIStore((s) => s.setPreviewFullscreen)

  useEffect(() => {
    if (!fullscreen) return
    const onKey = (e: KeyboardEvent) => {
      // Inside a widget with its own keys (Table Lens), Escape is the widget's: cancel / deselect
      if (e.key === 'Escape' && !(e.target as HTMLElement | null)?.closest?.('[data-own-shortcuts]')) {
        e.preventDefault()
        setFullscreen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen, setFullscreen])

  // Previews sit on the lowest layer (content). Full screen covers the area
  // under the top bar (53px) and above the bottom bar (15px), not the whole
  // window; an in-page layer, so under 50. Docked, the resize handle beside
  // the pane is its left edge.
  const sectionClass = fullscreen
    ? 'fixed inset-x-0 top-[53px] bottom-[15px] z-40 flex flex-col overflow-hidden bg-content'
    : 'flex flex-col h-full overflow-hidden bg-content'

  return { fullscreen, sectionClass }
}

/**
 * The preview's 53px header (PanelHeader): the kind at the Section rank
 * ("Markdown", "JSON", "CSV", "SQL plan"), the pane's own controls
 * (`children`), the layout as a segmented control (Side | Inline | Full
 * screen) and a bare close button.
 */
export function PreviewHeader({ kind, meta, children, testId }: {
  kind: string
  meta?: ReactNode
  children?: ReactNode
  testId?: string
}): React.ReactElement {
  const fullscreen = useUIStore((s) => s.previewFullscreen)
  const previewLayout = useUIStore((s) => s.previewLayout)
  const closeTip = useKeyTip('Close', 'view.preview')
  const value: Layout = fullscreen ? 'full' : previewLayout

  const pick = (k: Layout): void => {
    const ui = useUIStore.getState()
    if (k === 'full') {
      ui.setPreviewFullscreen(true)
      return
    }
    ui.setPreviewFullscreen(false)
    ui.setPreviewLayout(k)
  }

  return (
    <PanelHeader
      title={kind}
      meta={meta}
      testId={testId}
      onClose={() => useUIStore.getState().setShowPreview(false)}
      closeLabel="Close preview"
      closeTip={closeTip}
    >
      {children}
      <Segmented<Layout>
        value={value}
        onChange={pick}
        options={[
          { key: 'side', icon: Columns2, title: 'Side' },
          { key: 'inline', icon: Eye, title: 'Inline' },
          { key: 'full', icon: Maximize2, title: 'Full screen' },
        ]}
      />
    </PanelHeader>
  )
}
