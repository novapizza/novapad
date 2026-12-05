import { useRef, useEffect, useState, useCallback } from 'react'
import * as monaco from 'monaco-editor'
import { Map as MapIcon } from 'lucide-react'
import { useEditorStore } from '../../store/editorStore'
import { editorRegistry } from '../../utils/editorRegistry'
import { PanelHeader } from '../nova/PanelHeader'
import { EmptyState } from '../nova/Feedback'

/** The map's line height in px (Monaco option below). */
const MAP_LINE_HEIGHT = 3

/**
 * The Document map (design/STYLEGUIDE.md › Sidebar): a read-only Monaco view
 * of the current file at 2px type, like Monaco's minimap. It sits on a
 * `content` well with an inset `line` ring (the editor's own fill, framed),
 * and the part the editor shows is a box drawn over it: `hover-overlay`
 * with a `line` edge top and bottom, no accent tint. A click scrolls the
 * editor there.
 */
export function DocumentMapPanel({ onClose }: { onClose: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapEditorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  /** The editor's visible lines, kept so a map scroll can re-place the box. */
  const visibleRef = useRef<{ start: number; end: number } | null>(null)
  const [viewport, setViewport] = useState<{ top: number; height: number } | null>(null)
  const { activeId, getBuffer } = useEditorStore()

  /** Place the viewport box from the editor's visible lines and the map's
   *  own scroll position. */
  const placeViewport = useCallback(() => {
    const mapEditor = mapEditorRef.current
    const lines = visibleRef.current
    if (!mapEditor || !lines || !mapEditor.getModel()) { setViewport(null); return }
    const scrollTop = mapEditor.getScrollTop()
    const top = mapEditor.getTopForLineNumber(lines.start) - scrollTop
    const bottom = mapEditor.getTopForLineNumber(lines.end) + MAP_LINE_HEIGHT - scrollTop
    setViewport({ top, height: Math.max(MAP_LINE_HEIGHT, bottom - top) })
  }, [])

  // Initialize map editor once
  useEffect(() => {
    if (!containerRef.current) return

    const mapEditor = monaco.editor.create(containerRef.current, {
      readOnly: true,
      minimap: { enabled: false },
      lineNumbers: 'off',
      glyphMargin: false,
      folding: false,
      fontSize: 2,
      lineHeight: MAP_LINE_HEIGHT,
      scrollBeyondLastLine: false,
      scrollbar: { vertical: 'hidden', horizontal: 'hidden', handleMouseWheel: false },
      overviewRulerLanes: 0,
      hideCursorInOverviewRuler: true,
      renderLineHighlight: 'none',
      contextmenu: false,
      wordWrap: 'off',
      guides: { indentation: false },
      renderWhitespace: 'none',
      links: false,
      padding: { top: 0 }
    })
    mapEditorRef.current = mapEditor

    const ro = new ResizeObserver(() => mapEditor.layout())
    ro.observe(containerRef.current!)

    // Click on map → scroll main editor to that position
    mapEditor.onMouseDown((e) => {
      const lineNumber = e.target.position?.lineNumber
      if (lineNumber == null) return
      const mainEditor = editorRegistry.get()
      if (mainEditor) {
        mainEditor.revealLineInCenter(lineNumber)
        mainEditor.setPosition({ lineNumber, column: 1 })
        mainEditor.focus()
      }
    })

    // The map scrolls to keep the viewport centred: the box follows.
    const scrollSub = mapEditor.onDidScrollChange(() => placeViewport())

    return () => {
      scrollSub.dispose()
      ro.disconnect()
      mapEditor.dispose()
    }
  }, [placeViewport])

  // Swap model when active buffer changes; both share the same ITextModel
  useEffect(() => {
    const mapEditor = mapEditorRef.current
    if (!mapEditor) return
    if (!activeId) {
      mapEditor.setModel(null)
      visibleRef.current = null
      setViewport(null)
      return
    }
    const buf = getBuffer(activeId)
    if (buf?.model) {
      mapEditor.setModel(buf.model)
    }
    placeViewport()
  }, [activeId, getBuffer, placeViewport])

  // Sync scroll via CustomEvent dispatched from EditorPane
  useEffect(() => {
    const handleScroll = () => {
      const mapEditor = mapEditorRef.current
      const mainEditor = editorRegistry.get()
      if (!mapEditor || !mainEditor) return

      const visibleRanges = mainEditor.getVisibleRanges()
      if (!visibleRanges.length) return

      const startLine = visibleRanges[0].startLineNumber
      const endLine = visibleRanges[visibleRanges.length - 1].endLineNumber
      visibleRef.current = { start: startLine, end: endLine }

      // Keep visible range centered in map
      mapEditor.revealLine(Math.floor((startLine + endLine) / 2))
      placeViewport()
    }

    window.addEventListener('editor:scroll', handleScroll)
    return () => window.removeEventListener('editor:scroll', handleScroll)
  }, [placeViewport])

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PanelHeader title="Document map" onClose={onClose} />
      <div className="flex-1 min-h-0 p-2.5 flex flex-col">
        <div className="relative flex-1 min-h-0 rounded-lg overflow-hidden bg-content">
          <div ref={containerRef} className="absolute inset-0" />
          {viewport && (
            <div
              aria-hidden
              className="absolute inset-x-0 z-[1] bg-hover-overlay border-y border-line pointer-events-none"
              style={{ top: viewport.top, height: viewport.height }}
            />
          )}
          {!activeId && (
            <div className="absolute inset-0 z-[1] flex items-center justify-center">
              <EmptyState icon={MapIcon} label="No file open" />
            </div>
          )}
          {/* The frame: an inset line ring over the map, so the edge stays
              on top (Nova › Lines and depth). */}
          <div aria-hidden className="absolute inset-0 z-[2] rounded-lg ring-1 ring-inset ring-line pointer-events-none" />
        </div>
      </div>
    </div>
  )
}
