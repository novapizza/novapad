import React, { useState, useRef, useMemo, useEffect, useTransition, memo, useCallback } from 'react'
import { ChevronDown, ChevronRight, Maximize, ZoomIn, ZoomOut } from 'lucide-react'
import { Icon } from '../nova/Icon'
import { MessageBox, Wait } from '../nova/Feedback'
import { ICON_BUTTON } from '../nova/button-classes'
import {
  buildDiagramTree, applyLayout,
  NODE_WIDTH, NODE_HEADER_H, PRIMITIVE_ROW_H, MAX_VISIBLE_ENTRIES,
  type DiagramNode, type DiagramTree,
} from '../../utils/jsonDiagramLayout'

// Ported from exifmaster-pro/components/JsonDiagram.tsx: pan/zoom SVG graph
// with viewport culling and ResizeObserver-driven fit-to-view. Nodes are
// Nova cards (design/STYLEGUIDE.md › Previews › Diagrams): bg-toolbar with an
// inset line edge, text in fg / fg-secondary, keys and values in the syntax
// roles, edges in line-strong. The HTML inside <foreignObject> lives in the
// document, so role classes and var(--color-…) apply in both themes.

function primitiveValueClass(value: unknown): string {
  if (typeof value === 'string') return 'text-syn-string'
  if (typeof value === 'number') return 'text-syn-number'
  if (typeof value === 'boolean' || value === null) return 'text-syn-literal'
  return 'text-fg-secondary'
}

const COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const RGB_RE = /^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+/i
const HSL_RE = /^hsla?\(\s*\d+/i

/** A colour the user's JSON holds (content), shown as a swatch. */
function extractColorValue(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const s = value.trim()
  if (COLOR_RE.test(s) || RGB_RE.test(s) || HSL_RE.test(s)) return s
  return null
}

interface TooltipInfo {
  text: string
  vx: number
  vy: number
}

interface NodeProps {
  node: DiagramNode
  collapsed: boolean
  onToggle: (id: string) => void
  onValueHover: (text: string, screenX: number, screenY: number) => void
  onValueLeave: () => void
}

const JsonDiagramNode = memo(function JsonDiagramNode({
  node, collapsed, onToggle, onValueHover, onValueLeave,
}: NodeProps) {
  const displayedEntries = node.primitiveEntries.slice(0, 8)
  const overflow = node.primitiveEntries.length - 8
  const hasChildren = node.children.length > 0
  const count = node.primitiveEntries.length + node.children.length

  const kindLabel =
    node.kind === 'array'
      ? `${count} ${count === 1 ? 'item' : 'items'}`
      : node.kind === 'object'
        ? `${count} ${count === 1 ? 'key' : 'keys'}`
        : ''

  const header = (
    <>
      <span className="min-w-0 truncate text-[11px] font-semibold text-fg">{node.label}</span>
      <span className="ml-auto flex items-center gap-1.5 shrink-0">
        {kindLabel && <span className="text-[10px] font-medium text-fg-secondary tabular-nums">{kindLabel}</span>}
        {hasChildren && (
          <Icon icon={collapsed ? ChevronRight : ChevronDown} size={14} className="text-fg-secondary group-hover:text-fg" />
        )}
      </span>
    </>
  )

  return (
    <foreignObject x={node.x} y={node.y} width={node.width} height={node.height} style={{ overflow: 'visible' }}>
      <div
        className="flex flex-col overflow-hidden rounded-lg bg-toolbar ring-1 ring-inset ring-line"
        style={{ width: node.width, height: node.height, pointerEvents: 'all' }}
        onPointerDown={(e: React.PointerEvent) => e.stopPropagation()}
      >
        {hasChildren ? (
          <button
            type="button"
            aria-expanded={!collapsed}
            onClick={() => onToggle(node.id)}
            className="group h-9 px-2.5 shrink-0 flex items-center gap-2 text-left border-b border-line-subtle"
          >
            {header}
          </button>
        ) : (
          <div className="h-9 px-2.5 shrink-0 flex items-center gap-2 border-b border-line-subtle">{header}</div>
        )}

        <div className="flex-1 overflow-hidden">
          {displayedEntries.map(({ key, value }) => {
            const colorVal = extractColorValue(value)
            const displayText = JSON.stringify(value)
            return (
              <div
                key={key}
                className="flex items-center gap-1 px-2.5 border-b border-line-subtle font-mono text-[10px]"
                style={{ height: PRIMITIVE_ROW_H }}
                onMouseEnter={(e) => {
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                  onValueHover(displayText, rect.left, rect.bottom + 4)
                }}
                onMouseLeave={onValueLeave}
              >
                {key && <span className="text-syn-keyword shrink-0">{key}:</span>}
                {colorVal && (
                  <span
                    className="inline-block w-3 h-3 rounded-sm ring-1 ring-inset ring-line shrink-0"
                    style={{ background: colorVal }}
                  />
                )}
                <span className={`min-w-0 flex-1 truncate ${primitiveValueClass(value)}`}>{displayText}</span>
              </div>
            )
          })}
          {overflow > 0 && (
            <div className="px-2.5 py-1 text-[10px] font-medium text-fg-tertiary">{overflow} more</div>
          )}
        </div>
      </div>
    </foreignObject>
  )
})

const TOOLTIP_MAX_W = 320

interface TooltipProps {
  tooltip: TooltipInfo
  containerWidth: number
  containerHeight: number
}

/** The full value of a row under the pointer, in the tooltip's look
 *  (Nova › Tooltips): bg-tooltip, an inset tooltip-ring edge, px-2 py-1. */
function DiagramTooltip({ tooltip, containerWidth, containerHeight }: TooltipProps) {
  const x = Math.min(tooltip.vx, containerWidth - TOOLTIP_MAX_W - 8)
  const fitsBelow = tooltip.vy + 80 < containerHeight
  const y = fitsBelow ? tooltip.vy : tooltip.vy - 90

  return (
    <foreignObject x={x} y={y} width={TOOLTIP_MAX_W} height={200} style={{ overflow: 'visible', pointerEvents: 'none' }}>
      <div
        className="inline-block px-2 py-1 rounded-md bg-tooltip ring-1 ring-inset ring-tooltip-ring text-on-tooltip font-mono text-[11px] leading-4 break-all whitespace-pre-wrap pointer-events-none"
        style={{ maxWidth: TOOLTIP_MAX_W }}
      >
        {tooltip.text}
      </div>
    </foreignObject>
  )
}

interface JsonDiagramProps {
  data: unknown
}

export default function JsonDiagram({ data }: JsonDiagramProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set<string>())
  const [pan, setPan] = useState({ x: 40, y: 40 })
  const [zoom, setZoom] = useState(1.0)
  const [isPanning, setIsPanning] = useState(false)
  const [tooltip, setTooltip] = useState<TooltipInfo | null>(null)
  const [containerSize, setContainerSize] = useState({ width: 800, height: 600 })
  const [isPending, startTransition] = useTransition()
  const isPanningRef = useRef(false)
  const panStartRef = useRef({ mx: 0, my: 0, px: 0, py: 0 })
  const containerRef = useRef<HTMLDivElement>(null)
  const pendingFitRef = useRef(false)

  const diagramTree = useMemo<DiagramTree>(() => buildDiagramTree(data), [data])
  const layout = useMemo(() => applyLayout(diagramTree, collapsedIds), [diagramTree, collapsedIds])

  // IDs of every node that *has* children: used to start the diagram fully
  // collapsed so big JSON only renders top-level cards on first paint. Without
  // this, a 5k-node payload mounts 5k <foreignObject>s up front and freezes
  // the renderer for seconds. User drills in by clicking the chevrons.
  const initialCollapsedIds = useMemo(() => {
    const ids = new Set<string>()
    const walk = (n: DiagramNode) => {
      if (n.children.length > 0) {
        ids.add(n.id)
        for (const c of n.children) walk(c)
      }
    }
    for (const top of diagramTree.topNodes) walk(top)
    return ids
  }, [diagramTree])

  useEffect(() => {
    startTransition(() => {
      setCollapsedIds(new Set(initialCollapsedIds))
      setPan({ x: 40, y: 40 })
      setZoom(1.0)
    })
    pendingFitRef.current = true
  }, [data, initialCollapsedIds])

  useEffect(() => {
    if (!pendingFitRef.current) return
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

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      setContainerSize({ width, height })
    })
    ro.observe(el)
    const rect = el.getBoundingClientRect()
    setContainerSize({ width: rect.width, height: rect.height })
    return () => ro.disconnect()
  }, [])

  const toggleNode = useCallback(
    (id: string) => {
      startTransition(() => {
        setCollapsedIds((prev) => {
          const next = new Set(prev)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
      })
    },
    [startTransition]
  )

  const handleValueHover = useCallback((text: string, screenX: number, screenY: number) => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    setTooltip({ text, vx: screenX - rect.left, vy: screenY - rect.top })
  }, [])

  const handleValueLeave = useCallback(() => setTooltip(null), [])

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest('foreignObject')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    isPanningRef.current = true
    setIsPanning(true)
    setTooltip(null)
    panStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isPanningRef.current) return
    setPan({
      x: panStartRef.current.px + (e.clientX - panStartRef.current.mx),
      y: panStartRef.current.py + (e.clientY - panStartRef.current.my),
    })
  }

  const handlePointerUp = () => {
    isPanningRef.current = false
    setIsPanning(false)
  }

  const handleFit = () => {
    if (!containerRef.current) return
    const { width, height } = containerRef.current.getBoundingClientRect()
    const scaleX = (width - 80) / (layout.totalWidth || 1)
    const scaleY = (height - 80) / (layout.totalHeight || 1)
    const newZoom = Math.min(scaleX, scaleY, 1.0)
    setZoom(Math.max(0.15, newZoom))
    setPan({ x: 40, y: 40 })
  }

  const MAX_NODE_HEIGHT = NODE_HEADER_H + MAX_VISIBLE_ENTRIES * PRIMITIVE_ROW_H + 12

  const cullRect = useMemo(() => {
    const vpLeft = -pan.x / zoom
    const vpTop = -pan.y / zoom
    const vpRight = (containerSize.width - pan.x) / zoom
    const vpBottom = (containerSize.height - pan.y) / zoom
    return {
      left: vpLeft - NODE_WIDTH,
      top: vpTop - MAX_NODE_HEIGHT,
      right: vpRight + NODE_WIDTH,
      bottom: vpBottom + MAX_NODE_HEIGHT,
    }
  }, [pan.x, pan.y, zoom, containerSize.width, containerSize.height, MAX_NODE_HEIGHT])

  const visibleNodes = useMemo(
    () =>
      layout.nodes.filter(
        (n) =>
          n.x + n.width > cullRect.left &&
          n.x < cullRect.right &&
          n.y + n.height > cullRect.top &&
          n.y < cullRect.bottom
      ),
    [layout.nodes, cullRect]
  )

  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes])

  const visibleEdges = useMemo(
    () => layout.edges.filter((e) => visibleNodeIds.has(e.fromId) || visibleNodeIds.has(e.toId)),
    [layout.edges, visibleNodeIds]
  )

  return (
    <div className="flex flex-col h-full">
      {layout.nodes.length > 200 && (
        <MessageBox
          kind="warning"
          title={`Large diagram (${layout.nodes.length.toLocaleString()} nodes)`}
          detail="Collapse branches to pan faster"
          className="mx-2.5 mt-2.5 shrink-0"
        />
      )}
      <div
        ref={containerRef}
        className="relative flex-1 overflow-hidden bg-content"
        style={{ cursor: isPanning ? 'grabbing' : 'grab' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        {isPending && (
          <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
            <div className="px-3 rounded-lg bg-toolbar ring-1 ring-inset ring-line">
              <Wait label="Laying out…" className="py-2" />
            </div>
          </div>
        )}

        {/* Zoom: a floating bar (Nova › Layers), 10px in from the corner. */}
        <div
          className="absolute top-2.5 right-2.5 z-10 p-2.5 flex items-center gap-3 rounded-lg bg-toolbar ring-1 ring-inset ring-line cursor-default"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button type="button" onClick={() => setZoom((z) => Math.max(0.15, z - 0.1))} aria-label="Zoom out" data-tip="Zoom out" className={ICON_BUTTON}>
            <Icon icon={ZoomOut} size={16} />
          </button>
          <span className="w-9 text-center text-[11px] font-medium text-fg-secondary tabular-nums">{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((z) => Math.min(2.5, z + 0.1))} aria-label="Zoom in" data-tip="Zoom in" className={ICON_BUTTON}>
            <Icon icon={ZoomIn} size={16} />
          </button>
          <button type="button" onClick={handleFit} aria-label="Fit to view" data-tip="Fit" className={ICON_BUTTON}>
            <Icon icon={Maximize} size={16} />
          </button>
        </div>

        <svg width="100%" height="100%" style={{ overflow: 'visible', display: 'block' }}>
          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {visibleEdges.map((edge) => (
              <path
                key={`${edge.fromId}->${edge.toId}`}
                d={edge.path}
                fill="none"
                style={{ stroke: edge.color, strokeWidth: 1 }}
              />
            ))}
            {visibleNodes.map((node) => (
              <JsonDiagramNode
                key={node.id}
                node={node}
                collapsed={collapsedIds.has(node.id)}
                onToggle={toggleNode}
                onValueHover={handleValueHover}
                onValueLeave={handleValueLeave}
              />
            ))}
          </g>
          {tooltip && (
            <DiagramTooltip
              tooltip={tooltip}
              containerWidth={containerSize.width}
              containerHeight={containerSize.height}
            />
          )}
        </svg>
      </div>
    </div>
  )
}
