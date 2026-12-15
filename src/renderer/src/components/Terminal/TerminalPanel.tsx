import { useEffect, useState } from 'react'
import type { PanelBounds } from '../../../../shared/terminal'
import { useUIStore } from '../../store/uiStore'
import { PanelHeader } from '../nova/PanelHeader'
import { clampBounds, defaultBounds, resizeBounds } from './floatingBounds'
import { TerminalPlacementControl } from './TerminalPlacementControl'
import { TerminalView } from './TerminalView'

/** The terminal with its own header: docked right of the editors, or `floating` over them. (Docked
 *  at the bottom it shares BottomPanelContainer's header with Find results.) */
export function TerminalPanel({ floating = false }: { floating?: boolean }) {
  const closeTerminal = useUIStore((s) => s.closeTerminal)
  const header = (
    <PanelHeader title="Terminal" onClose={closeTerminal}>
      <TerminalPlacementControl />
    </PanelHeader>
  )
  if (floating) return <FloatingPanel header={header} />
  return (
    <div className="flex flex-col h-full overflow-hidden bg-toolbar" data-testid="terminal-right">
      {header}
      <TerminalView />
    </div>
  )
}

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight })

/** The edges that resize the floating panel: how far each takes the pointer's move. */
const RESIZE_HANDLES = [
  { name: 'right', x: 1, y: 0, cursor: 'ew-resize', className: 'top-0 bottom-0 right-0 w-1.5' },
  { name: 'bottom', x: 0, y: 1, cursor: 'ns-resize', className: 'left-0 right-0 bottom-0 h-1.5' },
  { name: 'corner', x: 1, y: 1, cursor: 'nwse-resize', className: 'right-0 bottom-0 w-3.5 h-3.5' }
]

/** Dragged by its header like the Find panel. Kept within the window: a smaller window moves and
 *  shrinks it on screen, and a bigger one brings back where the user left it. */
function FloatingPanel({ header }: { header: React.ReactNode }) {
  const saved = useUIStore((s) => s.terminalBounds)
  const setBounds = useUIStore((s) => s.setTerminalBounds)
  const [viewport, setViewport] = useState(windowSize)
  // The box while it is dragged. The store gets it on release: App re-renders on every store change.
  const [dragged, setDragged] = useState<PanelBounds | null>(null)
  const bounds = dragged ?? (saved ? clampBounds(saved, viewport) : defaultBounds(viewport))

  useEffect(() => {
    const onResize = () => setViewport(windowSize())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const drag = (e: React.MouseEvent, cursor: string, next: (dx: number, dy: number) => PanelBounds) => {
    if (e.button !== 0) return
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY }
    document.body.style.cursor = cursor
    let moved: PanelBounds | null = null
    const onMove = (ev: MouseEvent) => {
      moved = next(ev.clientX - start.x, ev.clientY - start.y)
      setDragged(moved)
    }
    const onUp = () => {
      if (moved) setBounds(moved)
      setDragged(null)
      document.body.style.cursor = ''
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <div
      role="dialog"
      aria-label="Terminal"
      data-testid="terminal-floating"
      className="fixed z-30 flex flex-col overflow-hidden rounded-lg bg-toolbar border border-line"
      style={{ left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height }}
    >
      <div
        className="cursor-grab"
        onMouseDown={(e) => {
          // Controls in the header (placement, close) keep working.
          if ((e.target as HTMLElement).closest('button')) return
          drag(e, 'grabbing', (dx, dy) => clampBounds({ ...bounds, x: bounds.x + dx, y: bounds.y + dy }, windowSize()))
        }}
      >
        {header}
      </div>
      <TerminalView />
      {RESIZE_HANDLES.map(({ name, x, y, cursor, className }) => (
        <div
          key={name}
          data-testid={`terminal-resize-${name}`}
          className={`absolute ${className}`}
          style={{ cursor }}
          onMouseDown={(e) => drag(e, cursor, (dx, dy) => resizeBounds(bounds, dx * x, dy * y, windowSize()))}
        />
      ))}
    </div>
  )
}
