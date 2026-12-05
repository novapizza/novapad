import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Network, Key, Link, Plus, Minus, Scan } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { buildSchemaLayout, type SchemaLayout, type SchemaNode } from '../../utils/schemaDiagramLayout'
import { NODE_HEADER_H, PRIMITIVE_ROW_H } from '../../utils/jsonDiagramLayout'
import { Icon } from '../nova/Icon'
import { EmptyState } from '../nova/Feedback'
import { ICON_BUTTON } from '../nova/button-classes'

// Transform: an ER diagram on a page over the editor (design/STYLEGUIDE.md ›
// Pages over the editor), opened by the Transform shortcut
// (Ctrl+Alt+Shift+K). It covers everything between the top bar (53px) and
// the bottom bar (15px); its 53px header holds the title at the Section rank
// and the zoom controls at the right. No close button of its own: the top
// bar's Back arrow calls `closeTransform`, and Esc does the same.
// Distinct from JsonDiagram / preview pane: it does NOT route through
// detectPreviewKind, it's not a sticky preview kind, it has its own state in
// uiStore. Pan/zoom code is structurally similar to JsonDiagram but tailored
// to ER nodes (tables with column rows + FK edges).
//
// Nodes are cards (design/STYLEGUIDE.md › Previews › Diagrams): toolbar with
// a line edge, edges in line-strong, column types in the syntax colours.

const KIND_LABEL: Record<'prisma' | 'dbml' | 'ddl', string> = {
  prisma: 'Prisma',
  dbml: 'DBML',
  ddl: 'DDL',
}

const SchemaNodeView: React.FC<{ node: SchemaNode }> = React.memo(function SchemaNodeView({ node }) {
  return (
    <foreignObject x={node.x} y={node.y} width={node.width} height={node.height} style={{ overflow: 'visible' }}>
      <div
        className="flex flex-col rounded-lg bg-toolbar border border-line overflow-hidden"
        style={{ width: node.width, height: node.height }}
        onPointerDown={(e: React.PointerEvent) => e.stopPropagation()}
      >
        <div
          className="px-2.5 shrink-0 flex items-center justify-between gap-2 border-b border-line"
          style={{ height: NODE_HEADER_H }}
        >
          <span className="truncate text-[11px] font-semibold text-fg">{node.table}</span>
          <span className="shrink-0 text-[10px] font-medium text-fg-secondary tabular-nums">
            {node.columns.length} {node.columns.length === 1 ? 'column' : 'columns'}
          </span>
        </div>

        <div className="flex-1">
          {node.columns.map((col) => (
            <div
              key={col.name}
              className="px-2.5 flex items-center gap-1.5 border-b border-line-subtle font-mono text-[11px]"
              style={{ height: PRIMITIVE_ROW_H }}
            >
              {col.pk && (
                <span className="flex text-fg-secondary" data-tip="Primary key" aria-label="Primary key">
                  <Icon icon={Key} size={14} />
                </span>
              )}
              {col.fk && (
                <span
                  className="flex text-fg-secondary"
                  data-tip={`References ${col.fk.refTable}.${col.fk.refCol}`}
                  aria-label={`References ${col.fk.refTable}.${col.fk.refCol}`}
                >
                  <Icon icon={Link} size={14} />
                </span>
              )}
              <span className="shrink-0 font-semibold text-fg">{col.name}</span>
              <span className="ml-auto max-w-[50%] truncate text-syn-type">{col.type}</span>
            </div>
          ))}
        </div>
      </div>
    </foreignObject>
  )
})

export const TransformOverlay: React.FC = () => {
  const model = useUIStore((s) => s.transformModel)
  const kind = useUIStore((s) => s.transformKind)
  const title = useUIStore((s) => s.transformTitle)
  const closeTransform = useUIStore((s) => s.closeTransform)

  const [pan, setPan] = useState({ x: 40, y: 40 })
  const [zoom, setZoom] = useState(1.0)
  const [isPanning, setIsPanning] = useState(false)
  const isPanningRef = useRef(false)
  const panStartRef = useRef({ mx: 0, my: 0, px: 0, py: 0 })
  const containerRef = useRef<HTMLDivElement>(null)
  const pendingFitRef = useRef(true)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeTransform()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeTransform])

  // Compute layout once per model. Memo guards against pan/zoom re-runs.
  const layout: SchemaLayout | null = useMemo(
    () => (model ? buildSchemaLayout(model) : null),
    [model]
  )

  // Reset view + queue a fit-to-view whenever the model changes.
  useEffect(() => {
    setPan({ x: 40, y: 40 })
    setZoom(1.0)
    pendingFitRef.current = true
  }, [model])

  useEffect(() => {
    if (!pendingFitRef.current || !layout) return
    pendingFitRef.current = false
    const raf = requestAnimationFrame(() => {
      if (!containerRef.current) return
      const { width, height } = containerRef.current.getBoundingClientRect()
      const scaleX = (width - 80) / (layout.totalWidth || 1)
      const scaleY = (height - 80) / (layout.totalHeight || 1)
      const newZoom = Math.min(scaleX, scaleY, 1.0)
      setZoom(Math.max(0.15, newZoom))
      setPan({ x: 40, y: 40 })
    })
    return () => cancelAnimationFrame(raf)
  }, [layout])

  // Non-passive wheel handler: gives us preventDefault so the browser
  // doesn't zoom the whole window while the user spins the wheel.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setZoom((z) => Math.min(2.5, Math.max(0.15, z + (e.deltaY > 0 ? -0.08 : 0.08))))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if ((e.target as Element).closest('foreignObject')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    isPanningRef.current = true
    setIsPanning(true)
    panStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y }
  }, [pan.x, pan.y])

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!isPanningRef.current) return
    setPan({
      x: panStartRef.current.px + (e.clientX - panStartRef.current.mx),
      y: panStartRef.current.py + (e.clientY - panStartRef.current.my),
    })
  }, [])

  const handlePointerUp = useCallback(() => {
    isPanningRef.current = false
    setIsPanning(false)
  }, [])

  const handleFit = () => {
    if (!containerRef.current || !layout) return
    const { width, height } = containerRef.current.getBoundingClientRect()
    const scaleX = (width - 80) / (layout.totalWidth || 1)
    const scaleY = (height - 80) / (layout.totalHeight || 1)
    setZoom(Math.max(0.15, Math.min(scaleX, scaleY, 1.0)))
    setPan({ x: 40, y: 40 })
  }

  if (!model || !kind || !layout) return null

  const tables = layout.nodes.length
  const refs = layout.edges.length

  return (
    <div
      className="fixed inset-x-0 top-[53px] bottom-[15px] z-40 flex flex-col overflow-hidden bg-content"
      data-testid="transform-overlay"
    >
      <header className="h-[53px] pb-px pl-3 pr-2.5 shrink-0 flex items-center gap-10 bg-toolbar edge-b app-drag">
        <div className="flex-1 min-w-0 flex items-center gap-3">
          <h2 className="shrink-0 text-sm font-semibold text-fg">Transform</h2>
          {title && <span className="min-w-0 truncate text-xs font-medium text-fg-secondary" data-tip={title}>{title}</span>}
          <span className="shrink-0 text-[10px] font-medium text-fg-secondary">{KIND_LABEL[kind]}</span>
          <span className="shrink-0 text-[10px] font-medium text-fg-secondary tabular-nums" data-testid="transform-summary">
            {tables} {tables === 1 ? 'table' : 'tables'}, {refs} {refs === 1 ? 'ref' : 'refs'}
          </span>
        </div>

        <div className="shrink-0 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.15, z - 0.1))}
            className={ICON_BUTTON}
            data-tip="Zoom out"
            aria-label="Zoom out"
          >
            <Icon icon={Minus} size={16} />
          </button>
          <span className="min-w-8 text-center text-[11px] font-medium text-fg-secondary tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, z + 0.1))}
            className={ICON_BUTTON}
            data-tip="Zoom in"
            aria-label="Zoom in"
          >
            <Icon icon={Plus} size={16} />
          </button>
          <button type="button" onClick={handleFit} className={ICON_BUTTON} data-tip="Fit" aria-label="Fit to view">
            <Icon icon={Scan} size={16} />
          </button>
        </div>
      </header>

      <div
        ref={containerRef}
        className="relative flex-1 min-h-0 overflow-hidden"
        // Open hand to move the diagram, closed while moving (Nova ›
        // Tooltips and cursors).
        style={{ cursor: isPanning ? 'grabbing' : 'grab' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        {tables === 0 ? (
          <div className="h-full flex items-center justify-center">
            <EmptyState icon={Network} label="No tables found" />
          </div>
        ) : (
          <svg width="100%" height="100%" style={{ overflow: 'visible', display: 'block' }}>
            <defs>
              <marker
                id="schema-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--color-line-strong)" />
              </marker>
            </defs>
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {layout.edges.map((edge) => (
                <path
                  key={edge.id}
                  d={edge.path}
                  fill="none"
                  stroke="var(--color-line-strong)"
                  strokeWidth={1.5}
                  markerEnd="url(#schema-arrow)"
                />
              ))}
              {layout.nodes.map((node) => (
                <SchemaNodeView key={node.table} node={node} />
              ))}
            </g>
          </svg>
        )}
      </div>
    </div>
  )
}
