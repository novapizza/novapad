import React, { useState, useRef, useLayoutEffect, useEffect } from 'react';
import ReactDOM from 'react-dom';
import {
  Table, Key, Search, ScanLine, Hash, RefreshCcw, GitMerge,
  ArrowUpDown, Filter, BarChart3, GitFork, Calculator, ChevronsUp, Box, TriangleAlert,
} from 'lucide-react';
import type { PlanNode, RedFlag } from '../../lib/plan/types';
import { Icon, type IconComponent } from '../nova/Icon';

// ── Operator metadata ───────────────────────────────────────────────────────

/** The operator's icon and its colour from the syntax set
 *  (design/STYLEGUIDE.md › Previews › Diagrams: type colours from the
 *  syntax set): scans number, lookups keyword, seeks string, joins function,
 *  sorts type, everything else fg-tertiary. */
interface OperatorMeta {
  icon: IconComponent;
  iconClass: string;
}

function getOperatorMeta(op: string): OperatorMeta {
  switch (op) {
    case 'Table Scan':
    case 'Clustered Index Scan':
      return { icon: Table,       iconClass: 'text-syn-number' };
    case 'Key Lookup':
      return { icon: Key,         iconClass: 'text-syn-keyword' };
    case 'Index Scan':
    case 'Bitmap Heap Scan':
    case 'Bitmap Index Scan':
      return { icon: ScanLine,    iconClass: 'text-syn-number' };
    case 'Index Seek':
    case 'Clustered Index Seek':
    case 'Constant Lookup':   // MySQL const/system access type
      return { icon: Search,      iconClass: 'text-syn-string' };
    case 'Hash Match':
    case 'Hash':          // PostgreSQL build-side hash node
      return { icon: Hash,        iconClass: 'text-syn-function' };
    case 'Nested Loops':
    case 'Nested Loop':   // PostgreSQL singular form
      return { icon: RefreshCcw,  iconClass: 'text-syn-function' };
    case 'Merge Join':
      return { icon: GitMerge,    iconClass: 'text-syn-function' };
    case 'Sort':
    case 'Top Sort':
      return { icon: ArrowUpDown, iconClass: 'text-syn-type' };
    case 'Filter':
      return { icon: Filter,      iconClass: 'text-fg-tertiary' };
    case 'Stream Aggregate':
    case 'Hash Aggregate':
      return { icon: BarChart3,   iconClass: 'text-fg-tertiary' };
    case 'Parallelism':
    case 'Gather Streams':
    case 'Repartition Streams':
    case 'Distribute Streams':
    case 'Concatenation':     // PostgreSQL Append node (UNION ALL)
      return { icon: GitFork,     iconClass: 'text-fg-tertiary' };
    case 'Compute Scalar':
      return { icon: Calculator,  iconClass: 'text-fg-tertiary' };
    case 'Top':
      return { icon: ChevronsUp,  iconClass: 'text-fg-tertiary' };
    case 'Spool':
    case 'Materialize':       // PostgreSQL Materialize node
      return { icon: Box,         iconClass: 'text-fg-tertiary' };
    default:
      return { icon: Box,         iconClass: 'text-fg-tertiary' };
  }
}

// ── Arrow drawing: exact port of html-query-plan's arrowPath() ─────────────

/** Logarithmic thickness from row count (same formula as original library). */
function rowsToThickness(rows: number): number {
  return Math.max(2, Math.min(Math.floor(Math.log(rows > 0 ? rows : 1)), 12));
}

/**
 * Generates SVG polygon points for a variable-width arrow.
 * Direct port of html-query-plan's arrowPath() from src/lines.ts.
 *
 * @param x1 / y1  Arrow TIP (parent's right center); the arrowhead points here
 * @param x2 / y2  Arrow TAIL (child's left center)
 * @param thickness  Stroke width in px (2–12)
 */
function arrowPolygon(x1: number, y1: number, x2: number, y2: number, thickness: number): string {
  const w2 = thickness / 2;
  const bendX = (x1 + x2) / 2;
  // Snap to straight line if very close vertically (original's 5px kink correction)
  const fy2 = Math.abs(y2 - y1) < 5 ? y1 : y2;
  // Direction flag: is the tip (parent) above or at the same level as tail (child)?
  const tipAbove = y1 <= fy2;

  const pts: [number, number][] = [
    [x1,             y1],               // arrowhead tip
    [x1 + w2 + 2,    y1 - (w2 + 2)],   // arrowhead upper corner
    [x1 + w2 + 2,    y1 - w2],         // shaft/arrowhead junction top
    [bendX + (tipAbove ?  w2 : -w2), y1  - w2], // parent-side elbow top
    [bendX + (tipAbove ?  w2 : -w2), fy2 - w2], // child-side  elbow top
    [x2,             fy2 - w2],         // child end top
    [x2,             fy2 + w2],         // child end bottom
    [bendX + (tipAbove ? -w2 :  w2), fy2 + w2], // child-side  elbow bottom
    [bendX + (tipAbove ? -w2 :  w2), y1  + w2], // parent-side elbow bottom
    [x1 + w2 + 2,    y1 + w2],         // shaft/arrowhead junction bottom
    [x1 + w2 + 2,    y1 + (w2 + 2)],   // arrowhead lower corner
    [x1,             y1],               // back to tip
  ];

  return pts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
}

function convertSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024)         return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes.toFixed(0)} B`;
}

// ── Operator descriptions (ported from html-query-plan qp.xslt ToolTipDescription templates) ──

const OPERATOR_DESCRIPTIONS: Record<string, string> = {
  'Table Insert':         'Insert input rows into the table specified in Argument field.',
  'Compute Scalar':       'Compute new values from existing values in a row.',
  'Sort':                 'Sort the input.',
  'Top Sort':             'Sort the input.',
  'Clustered Index Scan': 'Scanning a clustered index, entirely or only a range.',
  'Stream Aggregate':     'Compute summary values for groups of rows in a suitably sorted stream.',
  'Hash Match':           'Use each row from the top input to build a hash table, and each row from the bottom input to probe into the hash table, outputting all matching rows.',
  'Bitmap':               'Bitmap.',
  'Clustered Index Seek': 'Scanning a particular range of rows from a clustered index.',
  'Index Seek':           'Scan a particular range of rows from a nonclustered index.',
  'Adaptive Join':        'Chooses dynamically between hash join and nested loops.',
  'Index Spool':          'Reformats the data from the input into a temporary index, which is then used for seeking with the supplied seek predicate.',
  'Key Lookup':           'Uses a supplied clustering key to lookup on a table that has a clustered index.',
  'Table Scan':           'Scan rows from a table.',
  'Nested Loops':         'For each row in the top (outer) input, scan the bottom (inner) input, and output matching rows.',
  'Top':                  'Select the first few rows based on a sort order.',
  'Index Scan':           'Scan a nonclustered index, entirely or only a range.',
  'Hash Aggregate':       'Compute summary values for groups of rows using hashing.',
  'Filter':               'Filter rows from the input based on a predicate.',
  'Merge Join':           'Merge two sorted inputs into a single sorted output.',
  'Gather Streams':       'Combines multiple parallel streams into a single serial stream.',
  'Distribute Streams':   'Splits a serial stream into multiple parallel streams.',
  'Repartition Streams':  'Repartitions rows from multiple streams into multiple streams.',
  'Constant Lookup':      'Returns a single row by constant value.',
  'Concatenation':        'Appends multiple result sets (UNION ALL).',
  'Spool':                'Materializes intermediate results into a temporary structure.',
};

function getOperatorDescription(physicalOp: string, logicalOp: string): string | undefined {
  if (physicalOp === 'Parallelism') {
    return logicalOp === 'Repartition Streams'
      ? 'Repartition Streams.'
      : 'An operation involving parallelism.';
  }
  return OPERATOR_DESCRIPTIONS[physicalOp] ?? OPERATOR_DESCRIPTIONS[logicalOp];
}

// ── Attribute label formatting ──────────────────────────────────────────────

const ATTR_ORDER = [
  'PhysicalOp', 'LogicalOp', 'EstimatedExecutionMode', 'StorageType',
  'EstimatedTotalSubtreeCost', 'EstimateIO', 'EstimateCPU',
  'EstimateRebinds', 'EstimateRewinds',
  'TableCardinality', 'EstimateRows', 'AvgRowSize',
  'Parallel', 'EstimatedNumberOfExecutionsPerInstance', 'NodeId',
];

const ATTR_LABELS: Record<string, string> = {
  PhysicalOp: 'Physical operation',
  LogicalOp: 'Logical operation',
  EstimatedExecutionMode: 'Estimated execution mode',
  StorageType: 'Storage',
  EstimatedTotalSubtreeCost: 'Estimated subtree cost',
  EstimateIO: 'Estimated I/O cost',
  EstimateCPU: 'Estimated CPU cost',
  EstimateRebinds: 'Estimated rebinds',
  EstimateRewinds: 'Estimated rewinds',
  TableCardinality: 'Table cardinality',
  EstimateRows: 'Estimated rows',
  AvgRowSize: 'Estimated row size',
  Parallel: 'Parallel',
  EstimatedNumberOfExecutionsPerInstance: 'Executions per instance',
  NodeId: 'Node ID',
};

/** "EstimatedRowsRead" → "Estimated rows read" (sentence case). */
function camelToLabel(s: string): string {
  const words = s.replace(/([a-z])([A-Z])/g, '$1 $2').trim().split(/\s+/);
  return words.map((w, i) => (i === 0 || /^[A-Z0-9]+$/.test(w) ? w : w.toLowerCase())).join(' ');
}

function formatAttrValue(key: string, val: string): string {
  const numericKeys = new Set(['EstimateRows', 'EstimatedTotalSubtreeCost', 'EstimateIO', 'EstimateCPU', 'AvgRowSize', 'TableCardinality']);
  if (numericKeys.has(key)) {
    const n = parseFloat(val);
    if (!isNaN(n)) return n.toLocaleString(undefined, { maximumSignificantDigits: 6 });
  }
  if (val === '1' && key === 'Parallel') return 'True';
  if (val === '0' && key === 'Parallel') return 'False';
  return val;
}

// ── Operator details callout ────────────────────────────────────────────────

interface DetailsProps {
  node: PlanNode;
  anchorRect: DOMRect;
}

/** A label and value row at the Meta rank. */
function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1">
      <span className="shrink-0 text-fg-secondary">{label}</span>
      <span className="text-fg text-right break-all tabular-nums">{value}</span>
    </div>
  );
}

/** A captioned block of code (object, output list, predicate). */
function CodeBlock({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <div className="pt-2 mt-1 border-t border-line-subtle">
      <div className="mb-1 text-[10px] font-medium text-fg-secondary">{caption}</div>
      <div className="font-mono text-[11px] text-fg break-all">{children}</div>
    </div>
  );
}

/**
 * The operator's details while the pointer is on its card. A callout panel
 * (Nova › Callouts and menus): bg-elevated, inset line ring, rounded-lg,
 * p-2.5, 12px under the card, kept 8px inside the window. Shown on hover, so
 * it carries no triangle and takes no pointer events.
 */
function OperatorDetails({ node, anchorRect }: DetailsProps) {
  const op = node.physicalOp || node.logicalOp;

  // Attributes: ATTR_ORDER first, then any remaining unknown attrs, minus
  // PhysicalOp/LogicalOp (shown at the top).
  const HEADER_SKIP = new Set(['PhysicalOp', 'LogicalOp']);
  const orderedKeys = ATTR_ORDER.filter(k => k in node.attributes && !HEADER_SKIP.has(k));
  const remainingKeys = Object.keys(node.attributes)
    .filter(k => !ATTR_ORDER.includes(k) && !HEADER_SKIP.has(k))
    .sort();
  const attrKeys = [...orderedKeys, ...remainingKeys];

  const viewportW = window.innerWidth;
  const width = 340;
  let left = anchorRect.left + anchorRect.width / 2;
  if (left + width / 2 > viewportW - 8) left = viewportW - 8 - width / 2;
  if (left - width / 2 < 8) left = 8 + width / 2;

  const style: React.CSSProperties = {
    position: 'fixed',
    left,
    top: anchorRect.bottom + 12,
    transform: 'translateX(-50%)',
    width,
    pointerEvents: 'none',
  };
  const desc = getOperatorDescription(node.physicalOp, node.logicalOp);

  return ReactDOM.createPortal(
    <div style={style} className="z-[100] p-2.5 rounded-lg bg-elevated ring-1 ring-inset ring-line text-[10px] font-medium">
      <div className="pb-2 mb-1 border-b border-line-subtle">
        <div className="text-[11px] font-semibold text-fg">{op}</div>
        {node.logicalOp && node.logicalOp !== node.physicalOp && (
          <div className="mt-0.5 text-fg-secondary">{node.logicalOp}</div>
        )}
        {desc && <p className="mt-1 text-xs font-normal text-fg-secondary">{desc}</p>}
      </div>

      <div className="divide-y divide-line-subtle">
        <Row
          label="Estimated operator cost"
          value={<>{node.selfCost.toFixed(6)} <span className="text-fg-secondary">({node.selfCostPercent.toFixed(1)}%)</span></>}
        />
        <Row label="Estimated executions" value={node.estimateExecutions.toLocaleString()} />
        {/* Rows to be read: only when present (index scans with a row goal) */}
        {node.estimatedRowsRead !== undefined && (
          <Row label="Estimated rows to be read" value={node.estimatedRowsRead.toLocaleString()} />
        )}
        {node.ordered !== undefined && (
          <Row label="Ordered" value={node.ordered ? 'True' : 'False'} />
        )}
        {attrKeys.map(k => (
          <Row key={k} label={ATTR_LABELS[k] ?? camelToLabel(k)} value={formatAttrValue(k, node.attributes[k])} />
        ))}
      </div>

      {node.objectFull && <CodeBlock caption="Object">{node.objectFull}</CodeBlock>}
      {node.outputList && node.outputList.length > 0 && (
        <CodeBlock caption="Output list">
          <div className="flex flex-col gap-0.5">
            {node.outputList.map((col, i) => <div key={i}>{col}</div>)}
          </div>
        </CodeBlock>
      )}
      {node.predicate && <CodeBlock caption="Predicate">{node.predicate}</CodeBlock>}
    </div>,
    document.body,
  );
}

// ── Operator card ───────────────────────────────────────────────────────────

/** A node above this share of the plan's cost is expensive: the warning pair. */
const EXPENSIVE_PERCENT = 20;

interface OperatorBoxProps {
  node: PlanNode;
  redFlagSeverity?: 'high' | 'medium' | 'low';
  isActive: boolean;
  boxRef: (el: HTMLDivElement | null) => void;
}

/**
 * One operator as a card (Nova › Cards): bg-toolbar with a line edge that
 * steps to line-strong under the pointer, the operator at the Item rank,
 * details at the Meta rank under a line. An expensive node takes the warning
 * pair, a node with a high red flag the danger pair; the active node gets the
 * selection ring.
 */
function OperatorBox({ node, redFlagSeverity, isActive, boxRef }: OperatorBoxProps) {
  const [hoverRect, setHoverRect] = useState<DOMRect | null>(null);
  const elRef = useRef<HTMLDivElement | null>(null);

  const op = node.physicalOp || node.logicalOp;
  const { icon, iconClass } = getOperatorMeta(op);

  const expensive = node.selfCostPercent > EXPENSIVE_PERCENT;
  const fill = redFlagSeverity === 'high'
    ? 'bg-danger-subtle'
    : expensive || redFlagSeverity === 'medium'
      ? 'bg-warning-subtle'
      : 'bg-toolbar';
  const flagClass = redFlagSeverity === 'high'
    ? 'text-danger-text'
    : redFlagSeverity === 'medium'
      ? 'text-warning-text'
      : 'text-fg-tertiary';
  const barWidth = Math.min(100, node.selfCostPercent);

  const setRef = (el: HTMLDivElement | null) => {
    elRef.current = el;
    boxRef(el);
  };

  return (
    <div
      ref={setRef}
      className={`relative w-44 rounded-lg border border-line hover:border-line-strong ${fill} ${isActive ? 'selection-ring' : ''}`}
      onMouseEnter={() => elRef.current && setHoverRect(elRef.current.getBoundingClientRect())}
      onMouseLeave={() => setHoverRect(null)}
    >
      <div className="flex items-center gap-2 px-2.5 py-2">
        <Icon icon={icon} size={16} className={iconClass} />
        <span className="flex-1 min-w-0 text-[11px] font-semibold text-fg truncate">{op}</span>
        {redFlagSeverity && (
          <Icon icon={TriangleAlert} size={14} className={flagClass} label="Red flag" />
        )}
      </div>
      <div className="px-2.5 py-2 border-t border-line flex flex-col gap-1.5 text-[10px] font-medium text-fg-secondary">
        {node.objectName && (
          <span className="font-mono truncate">{node.objectName}</span>
        )}
        <div className="flex items-center gap-2">
          <div className="flex-1 h-1 rounded-full bg-line-strong overflow-hidden">
            <div
              className={`h-full rounded-full ${expensive ? 'bg-warning-text' : 'bg-fg-secondary'}`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
          <span className={`w-9 text-right tabular-nums ${expensive ? 'text-warning-text' : ''}`}>
            {node.selfCostPercent.toFixed(1)}%
          </span>
        </div>
        <span className="tabular-nums">
          {node.estimateRows.toLocaleString()} {node.estimateRows === 1 ? 'row' : 'rows'}
          {node.estimateExecutions > 1 && `, ${node.estimateExecutions.toLocaleString()} executions`}
        </span>
      </div>
      {hoverRect && <OperatorDetails node={node} anchorRect={hoverRect} />}
    </div>
  );
}

// ── Recursive node view: horizontal left→right (SSMS style) ────────────────

interface PlanNodeViewProps {
  node: PlanNode;
  redFlagMap: Map<string, 'high' | 'medium' | 'low'>;
  activeNodeId: string | null;
  nodeBoxRefs: React.MutableRefObject<Map<string, HTMLDivElement>>;
}

function PlanNodeView({ node, redFlagMap, activeNodeId, nodeBoxRefs }: PlanNodeViewProps) {
  const boxRef = (el: HTMLDivElement | null) => {
    if (el) nodeBoxRefs.current.set(node.nodeId, el);
    else nodeBoxRefs.current.delete(node.nodeId);
  };

  return (
    <div className="flex flex-row items-start">
      <OperatorBox
        node={node}
        redFlagSeverity={redFlagMap.get(node.nodeId)}
        isActive={activeNodeId === node.nodeId}
        boxRef={boxRef}
      />
      {node.children.length > 0 && (
        // ml-16: 64px gap for arrows (max arrow thickness 12px + arrowhead ~14px + padding)
        <div className="flex flex-col gap-6 ml-16">
          {node.children.map(child => (
            <PlanNodeView
              key={child.nodeId || `${child.physicalOp}-${child.depth}`}
              node={child}
              redFlagMap={redFlagMap}
              activeNodeId={activeNodeId}
              nodeBoxRefs={nodeBoxRefs}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main renderer ───────────────────────────────────────────────────────────

interface SvgLine {
  x1: number; y1: number; // arrow TIP: parent's right center
  x2: number; y2: number; // arrow TAIL: child's left center
  rows: number;           // child's estimateRows (drives thickness)
  rowSize: number;        // child's AvgRowSize in bytes
}

interface PlanTreeRendererProps {
  root: PlanNode;
  redFlags: RedFlag[];
  activeNodeId?: string | null;
}

export function PlanTreeRenderer({ root, redFlags, activeNodeId = null }: PlanTreeRendererProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const nodeBoxRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [svgLines, setSvgLines] = useState<SvgLine[]>([]);
  const [svgSize, setSvgSize] = useState({ w: 0, h: 0 });

  // Build redFlagMap: nodeId → worst severity
  const redFlagMap = new Map<string, 'high' | 'medium' | 'low'>();
  const severityOrder = { high: 0, medium: 1, low: 2 } as const;
  for (const f of redFlags) {
    if (!f.nodeId) continue;
    const existing = redFlagMap.get(f.nodeId);
    if (!existing || severityOrder[f.severity] < severityOrder[existing]) {
      redFlagMap.set(f.nodeId, f.severity);
    }
  }

  const computeLines = () => {
    if (!containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();
    const lines: SvgLine[] = [];

    function traverse(node: PlanNode) {
      const parentEl = nodeBoxRefs.current.get(node.nodeId);
      if (!parentEl) return;
      const parentRect = parentEl.getBoundingClientRect();

      for (const child of node.children) {
        const childEl = nodeBoxRefs.current.get(child.nodeId);
        if (!childEl) continue;
        const childRect = childEl.getBoundingClientRect();

        lines.push({
          // +1 / -1 tiny gap from node edges (matches original library)
          x1: parentRect.right  - containerRect.left + 1,
          y1: parentRect.top    + parentRect.height / 2 - containerRect.top,
          x2: childRect.left    - containerRect.left - 1,
          y2: childRect.top     + childRect.height  / 2 - containerRect.top,
          rows: child.estimateRows,
          rowSize: parseFloat(child.attributes['AvgRowSize'] || '0'),
        });
        traverse(child);
      }
    }

    traverse(root);
    setSvgLines(lines);
    setSvgSize({
      w: containerRef.current.scrollWidth,
      h: containerRef.current.scrollHeight,
    });
  };

  useLayoutEffect(() => { computeLines(); }, [root]);

  useEffect(() => {
    const onResize = () => computeLines();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [root]);

  useEffect(() => {
    if (!activeNodeId) return;
    nodeBoxRefs.current.get(activeNodeId)?.scrollIntoView({ block: 'center', inline: 'center' });
  }, [activeNodeId]);

  return (
    <div ref={containerRef} className="relative inline-block min-w-full p-6">
      {/* SVG arrows, rendered first so they're visually behind node boxes */}
      {svgLines.length > 0 && (
        <svg
          className="absolute top-0 left-0 pointer-events-none"
          style={{ width: svgSize.w, height: svgSize.h }}
          overflow="visible"
        >
          {svgLines.map((l, i) => {
            const thickness = rowsToThickness(l.rows);
            const estDataSize = l.rows * l.rowSize;
            // Tooltip: the row count; the label says it in full.
            const label = [
              `Estimated rows ${l.rows.toLocaleString()}`,
              l.rowSize > 0 ? `row size ${convertSize(l.rowSize)}` : null,
              l.rowSize > 0 ? `data size ${convertSize(estDataSize)}` : null,
            ].filter(Boolean).join(', ');

            // Edges in line-strong (design/STYLEGUIDE.md › Previews ›
            // Diagrams), filled, no stroke so the see-through colour
            // doesn't double along the outline.
            return (
              <polygon
                key={i}
                points={arrowPolygon(l.x1, l.y1, l.x2, l.y2, thickness)}
                style={{ pointerEvents: 'all', fill: 'var(--color-line-strong)' }}
                data-tip={`${l.rows.toLocaleString()} ${l.rows === 1 ? 'row' : 'rows'}`}
                aria-label={label}
              />
            );
          })}
        </svg>
      )}
      {/* Operator tree, rendered after SVG so boxes are on top in z-order */}
      <PlanNodeView
        node={root}
        redFlagMap={redFlagMap}
        activeNodeId={activeNodeId}
        nodeBoxRefs={nodeBoxRefs}
      />
    </div>
  );
}
