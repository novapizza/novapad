// Ported from devtool/components/TableLens.tsx (b933f50). NovaPad differences: seeded from
// `initialCsvText`, CSV/TSV only, saves through the host (editor buffer) instead of the File
// System Access API, native confirms, and keys scoped to the table root (`data-own-shortcuts`).
// See .docs/features/table-lens-sync.
import React, { useState, useCallback, useRef, useMemo, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Upload, Trash2, Download, Search, ChevronDown, X, ArrowUp, ArrowDown, ArrowUpDown, Copy, MoreHorizontal, Paintbrush, WrapText, Pin, PinOff, EyeOff, Eye, Undo2, Redo2, Replace, Sigma, Plus, Pencil, ArrowLeftToLine, ArrowRightToLine, ClipboardPaste, Save, Check, FolderOpen } from 'lucide-react';
import { Icon } from '../nova/Icon';
import { OnStrip } from '../nova/OnStrip';
import { Segmented } from '../nova/Segmented';
import { Select } from '../nova/SettingsRows';
import { EmptyState, MessageBox, Wait } from '../nova/Feedback';
import { CALLOUT_GAP, CalloutArrow } from '../nova/CalloutArrow';
import {
  ACCENT_BUTTON, BARE_DANGER_ICON_BUTTON, BARE_ICON_BUTTON, BUTTON, DANGER_BUTTON, ICON_BUTTON, MENU_BOX, MENU_ROW, TEXT_FIELD,
} from '../nova/button-classes';
import { MENU_LABEL } from '../ui/menu-look';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { swatchClass, swatchFill, SWATCH_ROW } from '../../lib/swatch';
import { cn } from '../../lib/utils';
import TableLensCellEditor, { type CommitMove } from './TableLensCellEditor';
import TableLensFillOptions from './TableLensFillOptions';
import TableLensPasteDialog, { type PasteDialogResult } from './TableLensPasteDialog';
import {
  Row, CFRule, SortKey, CF_COLORS, CF_OPS, matchCFRule,
  exportData, computeSummary, findMatches, replaceAll, multiSort,
  fillColumn, setColumnValues, fillRangePositions, moveCell,
  type FindOptions, type ColumnSummary, type ExportFormat,
} from '../../utils/tableLensUtils';
import {
  buildFillValues, canFillSeries, fillValueAt, isDayFirstLocale, resolveFillMode,
  type FillDirection, type FillMode,
} from '../../utils/tableLensFill';
import {
  validateColumnName, nextColumnName, dedupeColumnName, renameColumn, renameRecordKey, insertColumn,
  removeColumn, insertNextTo, orderColumns, removeRows, duplicateRows, selectRange,
  type TableSnapshot, type InsertSide,
} from '../../utils/tableLensColumns';
import { parseClipboardGrid, planPaste, applyPaste, toClipboardCell } from '../../utils/tableLensPaste';
import { getSaveFormat, getSaveWarning, serializeTable, type SaveSource } from '../../utils/tableLensSave';
import { useHistory } from '../../utils/tableLensHistory';

/** Nova › Dense lists and tables: 28px rows */
const ROW_H = 28;
const OVERSCAN = 25;
/** Width of the sticky checkbox + row-number columns */
const ROW_GUTTER_W = 36 + 40;
const EDGE_SCROLL_ZONE = 32;
const KEY_MOVES: Record<string, [number, number]> = {
  ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
};

/** A cell addressed by its index in `data` (stable across sort/filter) and column name */
type CellRef = { row: number; col: string };

/** Ambiguous slash dates (3/4/2024) follow the browser locale, as Excel does */
const FILL_OPTS = { dayFirst: isDayFirstLocale() };

/** The fill just applied: kept so Auto Fill Options can redo it in the other mode */
interface LastFill {
  col: string;
  targets: number[];
  direction: FillDirection;
  sourceValue: string;
  mode: FillMode;
  before: Row[];
  anchor: DOMRect;
}

const fillLabel = (mode: FillMode, count: number, col: string) =>
  mode === 'series' ? `Fill series (${count} cells) in "${col}"` : `Fill ${count} cells in "${col}"`;

/** Bars inside the table (toolbar, find, batch edit, formatting): the toolbar
 *  layer with a line edge under it, p-2.5, the edge's 1px added below. */
const BAR = 'shrink-0 flex flex-wrap items-center gap-3 px-2.5 pt-2.5 pb-[11px] bg-toolbar edge-b';

/** A framed toggle button: BUTTON with the on strip (Nova › Buttons and controls › On state) */
const TOGGLE_BUTTON = `${BUTTON} relative group/on`;

/** A 24px bare button for a header's or row's own action (Nova › Dense lists) */
const SMALL_BARE_BUTTON = cn(BARE_ICON_BUTTON, 'w-6 h-6 rounded-md');

/** The row hover layer (Nova › Hover › Rows) as a child of each cell, so sticky cells keep their solid fill under it */
const RowHover = () => <span aria-hidden className="absolute inset-0 pointer-events-none hidden group-hover/row:block bg-hover-overlay" />;

/** The selection ring (Nova › Colour) on one cell of a selected row: top and bottom, plus the row's outer ends */
function rowRingStyle(first: boolean, last: boolean): React.CSSProperties {
  const w = 'var(--selection-ring)';
  const c = 'var(--color-accent)';
  const parts = [`inset 0 ${w} 0 ${c}`, `inset 0 calc(-1 * ${w}) 0 ${c}`];
  if (first) parts.push(`inset ${w} 0 0 ${c}`);
  if (last) parts.push(`inset calc(-1 * ${w}) 0 0 ${c}`);
  return { boxShadow: parts.join(', ') };
}

/** Short message shown in the table footer (save results, paste summaries, validation errors) */
type Notice = { text: string; tone: 'info' | 'error' };
const NOTICE_MS = 6000;

// ── Host contract: NovaPad saves through whoever embeds the table ──
/** Serializes the table for the host; `markSaved` clears "Unsaved" once the host has stored the text */
export interface TableWriter {
  serialize(newline?: string): Promise<{ text: string; markSaved: () => void }>;
  /** Why saving can't round-trip the opened text exactly: confirm with the user first: or null */
  saveWarning(): string | null;
}

/** Combos the table handles itself; the app-wide shortcut dispatcher skips them inside the table */
const OWN_SHORTCUTS = 'Mod+S Mod+Shift+S Mod+F Mod+Z Mod+Y Mod+Shift+Z F2';

/** Native prompt: window.confirm() would freeze the renderer's message loop in Electron */
const confirmDialog = (message: string, detail: string, confirmLabel: string): Promise<boolean> =>
  window.api.dialog.confirm(message, detail, confirmLabel);

const TABLE_FILE_RE = /\.(csv|tsv|tab)$/i;

interface ParsedTable { cols: string[]; rows: Row[]; source: SaveSource }

/** Parse delimited text (string or File) into string cells, remembering what saving needs to match it */
async function parseDelimited(input: string | File, name: string): Promise<ParsedTable> {
  const Papa = await import('papaparse');
  const isTSV = /\.(tsv|tab)$/i.test(name);
  return new Promise((resolve, reject) => {
    Papa.default.parse<Row & { __parsed_extra?: string[] }>(input as never, {
      header: true,
      skipEmptyLines: true,
      worker: false,
      delimiter: isTSV ? '\t' : undefined,
      error: (err: Error) => reject(err),
      complete: (result) => {
        const cols = result.meta.fields || [];
        let extraFieldRows = 0;
        const rows = result.data.map((r) => {
          if (r.__parsed_extra) extraFieldRows++;
          return Object.fromEntries(cols.map((c) => [c, String(r[c] ?? '')]));
        });
        const trailingNewline = typeof input === 'string' && /[\r\n]$/.test(input);
        resolve({ cols, rows, source: { delimiter: result.meta.delimiter, trailingNewline, extraFieldRows } });
      },
    });
  });
}

const isEditableTarget = (target: EventTarget | null) =>
  !!(target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');

// ── HeaderNameInput: inline column rename ───────────────────────
interface HeaderNameInputProps {
  initial: string;
  /** Returns false when the name is rejected (editing stays open) */
  onCommit: (value: string) => boolean;
  onCancel: () => void;
}

const HeaderNameInput: React.FC<HeaderNameInputProps> = ({ initial, onCommit, onCancel }) => {
  const [value, setValue] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const doneRef = useRef(false);

  const commit = () => {
    if (doneRef.current) return true;
    const ok = onCommit(value);
    doneRef.current = ok;
    setInvalid(!ok);
    return ok;
  };

  return (
    <input
      autoFocus
      value={value}
      onFocus={e => e.target.select()}
      onChange={e => { setValue(e.target.value); setInvalid(false); }}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') { doneRef.current = true; onCancel(); }
      }}
      // Leaving with an invalid name abandons the rename rather than trapping focus
      onBlur={() => { if (!commit()) { doneRef.current = true; onCancel(); } }}
      onClick={e => e.stopPropagation()}
      aria-label="Column name"
      aria-invalid={invalid}
      className={cn(TEXT_FIELD, 'flex-1 min-w-0', invalid && 'border-danger-text focus:border-danger-text')}
    />
  );
};

function useDebounce<T>(value: T, ms: number): T {
  const [dv, setDv] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDv(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return dv;
}

// ── FilterCell ───────────────────────────────────────────────────
interface FilterCellProps {
  value: string;
  onChange: (v: string) => void;
  getOptions: () => string[];
  active: boolean;
}

const PAGE = 60;
const EMPTY_FILTER = '\0__EMPTY__';

const FilterCell: React.FC<FilterCellProps> = ({ value, onChange, getOptions, active }) => {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<string[]>([]);
  const [dropRect, setDropRect] = useState<DOMRect | null>(null);
  const [page, setPage] = useState(1);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    if (value === EMPTY_FILTER) return options;
    const q = value.toLowerCase();
    return q ? options.filter(o => o.toLowerCase().includes(q)) : options;
  }, [options, value]);

  const visible = filtered.slice(0, page * PAGE);
  const hasMore = filtered.length > visible.length;

  const openDrop = () => {
    if (!inputRef.current) return;
    setDropRect(inputRef.current.getBoundingClientRect());
    setOptions(getOptions());
    setPage(1);
    setOpen(true);
  };

  useEffect(() => { setPage(1); }, [value]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!inputRef.current?.contains(e.target as Node) && !dropRef.current?.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (dropRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    window.addEventListener('scroll', close, true);
    return () => window.removeEventListener('scroll', close, true);
  }, [open]);

  // The list opens as a menu callout under the field (Nova › Callouts and
  // menus): 12px below, its triangle at the field's middle.
  const dropW = dropRect ? Math.max(dropRect.width, 180) : 0;
  return (
    <div className="relative">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          value={value === EMPTY_FILTER ? '(empty)' : value}
          onChange={e => onChange(e.target.value)}
          onFocus={openDrop}
          onClick={e => { e.stopPropagation(); openDrop(); }}
          placeholder="Filter"
          aria-label="Filter"
          className={cn(TEXT_FIELD, 'w-full pr-7', active && 'border-accent')}
        />
        {value ? (
          <button
            type="button"
            onMouseDown={e => { e.preventDefault(); onChange(''); setOpen(false); }}
            aria-label="Clear filter"
            data-tip="Clear"
            className="absolute right-1.5 w-5 h-5 inline-flex items-center justify-center rounded-md text-fg-secondary hover:text-fg"
          >
            <Icon icon={X} size={14} />
          </button>
        ) : (
          <Icon icon={ChevronDown} size={14} className="absolute right-2 pointer-events-none text-fg-tertiary" />
        )}
      </div>

      {open && dropRect && filtered.length > 0 && createPortal(
        <div
          ref={dropRef}
          style={{ position: 'fixed', top: dropRect.bottom + CALLOUT_GAP, left: dropRect.left, width: dropW }}
          className="z-[100]"
        >
          <div className={cn(MENU_BOX, 'max-h-52 overflow-y-auto')}>
          {value && !options.includes(value) && (
            <div className={cn(MENU_LABEL, 'truncate')}>
              Contains "{value}"
            </div>
          )}
          {visible.map((v: string) => {
            const isEmptyOpt = v === '';
            const selected = isEmptyOpt ? value === EMPTY_FILTER : value === v;
            const next = isEmptyOpt
              ? (value === EMPTY_FILTER ? '' : EMPTY_FILTER)
              : (value === v ? '' : v);
            return (
              <button
                key={v}
                type="button"
                onMouseDown={e => { e.preventDefault(); onChange(next); setOpen(false); }}
                className={cn(MENU_ROW, selected && 'text-fg')}
              >
                <span className={cn('truncate', isEmptyOpt && 'text-fg-tertiary')}>{isEmptyOpt ? '(empty)' : v}</span>
                {selected && <Icon icon={Check} size={16} className="ml-auto" />}
              </button>
            );
          })}
          {hasMore && (
            <button
              type="button"
              onMouseDown={e => { e.preventDefault(); setPage(p => p + 1); }}
              className={MENU_ROW}
            >
              Show {Math.min(PAGE, filtered.length - visible.length)} more ({filtered.length - visible.length} left)
            </button>
          )}
          </div>
          <CalloutArrow side="top" centre={Math.min(dropRect.width, dropW) / 2} />
        </div>,
        document.body
      )}
    </div>
  );
};

// ── Grid DOM helpers (cell selection, fill handle) ──────────────
function findCellEl(container: HTMLElement, pos: number, col: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`tr[data-pos="${pos}"] > td[data-col="${CSS.escape(col)}"]`);
}

/** Viewport bounds of the scrollable body area: excludes sticky header/footer and scrollbars */
function getBodyBounds(container: HTMLElement) {
  const rect = container.getBoundingClientRect();
  const head = container.querySelector('thead')?.getBoundingClientRect();
  const foot = container.querySelector('tfoot')?.getBoundingClientRect();
  return {
    left: rect.left,
    right: rect.left + container.clientWidth,
    top: head?.bottom ?? rect.top,
    bottom: Math.min(rect.top + container.clientHeight, foot?.top ?? Infinity),
  };
}

/** Display position of the body row under the pointer, clamped into the visible body area */
function hitTestRowPos(container: HTMLElement, x: number, y: number): number | null {
  const b = getBodyBounds(container);
  const px = Math.max(b.left + 1, Math.min(b.right - 1, x));
  const py = Math.max(b.top + 1, Math.min(b.bottom - 1, y));
  const tr = document.elementFromPoint(px, py)?.closest<HTMLElement>('tr[data-pos]');
  return tr ? Number(tr.dataset.pos) : null;
}

/** Auto-scroll speed while dragging near the top/bottom edge of the body */
function edgeScrollDelta(container: HTMLElement, y: number): number {
  const b = getBodyBounds(container);
  if (y < b.top + EDGE_SCROLL_ZONE) return -Math.min(40, Math.ceil((b.top + EDGE_SCROLL_ZONE - y) / 2));
  if (y > b.bottom - EDGE_SCROLL_ZONE) return Math.min(40, Math.ceil((y - b.bottom + EDGE_SCROLL_ZONE) / 2));
  return 0;
}

function scrollCellIntoView(container: HTMLElement, cell: HTMLElement, stickyLeft: number) {
  const b = getBodyBounds(container);
  const r = cell.getBoundingClientRect();
  if (r.top < b.top) container.scrollTop -= b.top - r.top;
  else if (r.bottom > b.bottom) container.scrollTop += r.bottom - b.bottom;
  if (cell.style.position === 'sticky') return;
  const left = b.left + stickyLeft;
  if (r.left < left) container.scrollLeft -= left - r.left;
  else if (r.right > b.right) container.scrollLeft += r.right - b.right;
}

/**
 * Keys reach the grid only when focus is on a non-form element inside the table. NovaPad: the
 * focusable table root takes focus on cell click, so `document.body` (devtool's fallback) is not
 * accepted: there it would steal keys from the editor beside the preview.
 */
function isGridKeyTarget(target: EventTarget | null, root: HTMLElement | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || el.closest('input, textarea, select, button, [contenteditable="true"]')) return false;
  return !!root?.contains(el);
}

// ── useFillHandle: Excel-style drag-to-fill down a column ──────
/** `toggled`: Ctrl (Win) / Option (Mac) held: flips between copy and series, like Excel */
interface FillDrag { src: number; to: number; toggled: boolean; x: number; y: number }

const isFillToggle = (ev: { ctrlKey: boolean; altKey: boolean }) => ev.ctrlKey || ev.altKey;

function useFillHandle(
  scrollRef: React.RefObject<HTMLDivElement | null>,
  onFill: (src: number, to: number, toggled: boolean) => void,
) {
  const [fillDrag, setFillDrag] = useState<FillDrag | null>(null);
  const onFillRef = useRef(onFill);
  useLayoutEffect(() => { onFillRef.current = onFill; }, [onFill]);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => () => stopRef.current?.(), []);

  const startFill = useCallback((e: React.MouseEvent, src: number) => {
    const container = scrollRef.current;
    if (e.button !== 0 || !container) return;
    e.preventDefault();
    e.stopPropagation();
    let pointer = { x: e.clientX, y: e.clientY };
    let to = src;
    let toggled = isFillToggle(e);
    let moved = false;
    let frame = 0;
    // State only updates when the target row or toggle changes, not on every mouse move
    const publish = () => setFillDrag({ src, to, toggled, x: pointer.x, y: pointer.y });
    const track = () => {
      const pos = hitTestRowPos(container, pointer.x, pointer.y);
      if (pos === null || pos === to) return;
      to = pos;
      publish();
    };
    const setToggled = (next: boolean) => {
      if (next === toggled) return;
      toggled = next;
      publish();
    };
    const tick = () => {
      const delta = moved ? edgeScrollDelta(container, pointer.y) : 0;
      if (delta !== 0) { container.scrollTop += delta; track(); }
      frame = requestAnimationFrame(tick);
    };
    const onMove = (ev: MouseEvent) => {
      pointer = { x: ev.clientX, y: ev.clientY };
      moved = true;
      setToggled(isFillToggle(ev));
      track();
    };
    const onKey = (ev: KeyboardEvent) => setToggled(isFillToggle(ev));
    const stop = () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      stopRef.current = null;
      setFillDrag(null);
    };
    const onUp = (ev: MouseEvent) => {
      stop();
      if (to !== src) onFillRef.current(src, to, isFillToggle(ev));
    };
    stopRef.current = stop;
    publish();
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    frame = requestAnimationFrame(tick);
  }, [scrollRef]);

  return { fillDrag, startFill };
}

// ── Props ────────────────────────────────────────────────────────
export interface TableLensProps {
  /** Delimited text to load once on mount (the editor buffer, or a plugin's data) */
  initialCsvText?: string;
  initialFileName?: string;
  /** Save / Ctrl+S. The host decides where the text goes; `table` serializes it. */
  onSave?: (saveAs: boolean, table: TableWriter) => void | Promise<void>;
  /** Called with a writer while the table has edits the host hasn't stored, and null once clean */
  onUnsavedChange?: (table: TableWriter | null) => void;
}

// ── Main component ───────────────────────────────────────────────
const TableLens: React.FC<TableLensProps> = ({ initialCsvText, initialFileName, onSave, onUnsavedChange }) => {
  const [rawData, setRawData] = useState<Row[]>([]);
  const [data, setData] = useState<Row[]>([]);
  const [columns, setColumns] = useState<string[]>([]);

  const [filterInputs, setFilterInputs] = useState<Record<string, string>>({});
  const debouncedFilters = useDebounce(filterInputs, 300);

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [activeCell, setActiveCell] = useState<CellRef | null>(null);
  const [editCell, setEditCell] = useState<CellRef | null>(null);
  const [editVal, setEditVal] = useState('');
  const [editAnchor, setEditAnchor] = useState<DOMRect | null>(null);
  const [lastFill, setLastFill] = useState<LastFill | null>(null);
  const [renamingCol, setRenamingCol] = useState<string | null>(null);
  const [pasteDialogCol, setPasteDialogCol] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Save: how the text was delimited, and the snapshot last handed to the host (for "unsaved changes")
  const [saveSource, setSaveSource] = useState<SaveSource>({});
  const [savedSnapshot, setSavedSnapshot] = useState<TableSnapshot | null>(null);
  const [saving, setSaving] = useState(false);
  const selectAnchorRef = useRef<number | null>(null);
  const sortClickTimerRef = useRef<number | null>(null);
  const [distinctCol, setDistinctCol] = useState('');
  const [distinctValues, setDistinctValues] = useState<string[]>([]);
  const [distinctLoading, setDistinctLoading] = useState(false);
  const [distinctPage, setDistinctPage] = useState(1);
  const DISTINCT_PAGE = 50;

  // Multi-column sort (P1)
  const [sortKeys, setSortKeys] = useState<SortKey[]>([]);

  // Column reorder (drag)
  const [colOrder, setColOrder] = useState<string[]>([]);
  const dragColRef = useRef<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  const [colWidths, setColWidths] = useState<Record<string, number>>({});
  const resizeRef = useRef<{ col: string; startX: number; startW: number } | null>(null);
  const [colMenuCol, setColMenuCol] = useState<string | null>(null);
  const [cfRules, setCFRules] = useState<CFRule[]>([]);
  const [showCFPanel, setShowCFPanel] = useState(false);
  const [wrapText, setWrapText] = useState(false);
  const [hiddenRows, setHiddenRows] = useState<Set<number>>(new Set());
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());
  const [frozenCols, setFrozenCols] = useState<Set<string>>(new Set());
  const [batchCol, setBatchCol] = useState('');
  const [batchVal, setBatchVal] = useState('');
  const [fileName, setFileName] = useState('');
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadMsg, setLoadMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Virtual scroll
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerH, setContainerH] = useState(500);

  // Global search (P0)
  const [globalSearch, setGlobalSearch] = useState('');
  const debouncedGlobalSearch = useDebounce(globalSearch, 300);

  // Find & Replace (P0)
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findIsRegex, setFindIsRegex] = useState(false);
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [findColumnScope, setFindColumnScope] = useState('');
  const [replaceValue, setReplaceValue] = useState('');

  // Export format
  const [exportFormat, setExportFormat] = useState<ExportFormat>('csv');

  // Summary footer (P0)
  const [showSummary, setShowSummary] = useState(false);

  // Undo/Redo (P1): each step restores rows, the as-loaded baseline and the column list together
  const history = useHistory<TableSnapshot>(50);

  const hasData = data.length > 0;

  // ── Tracked table setters (push to undo history) ───────────────
  const dataRef = useRef(data);
  dataRef.current = data;
  const rawRef = useRef(rawData);
  rawRef.current = rawData;
  const columnsRef = useRef(columns);
  columnsRef.current = columns;

  const currentSnapshot = useCallback(
    (): TableSnapshot => ({ rows: dataRef.current, raw: rawRef.current, columns: columnsRef.current }),
    [],
  );

  const applySnapshot = useCallback((s: TableSnapshot) => {
    // Refs update immediately so a second change in the same event builds on this one
    dataRef.current = s.rows;
    rawRef.current = s.raw;
    columnsRef.current = s.columns;
    setData(s.rows);
    setRawData(s.raw);
    setColumns(s.columns);
  }, []);

  const commitTable = useCallback((update: (prev: TableSnapshot) => TableSnapshot, label: string) => {
    setLastFill(null);
    const next = update(currentSnapshot());
    history.push(next, label);
    applySnapshot(next);
  }, [history, currentSnapshot, applySnapshot]);

  const setDataWithHistory = useCallback((updater: (prev: Row[]) => Row[], label: string) => {
    commitTable(s => ({ ...s, rows: updater(s.rows) }), label);
  }, [commitTable]);

  const isDirty = !!savedSnapshot && (data !== savedSnapshot.rows || columns !== savedSnapshot.columns);

  const notify = useCallback((text: string, tone: Notice['tone'] = 'info') => setNotice({ text, tone }), []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);

  // NovaPad: no beforeunload guard (in Electron it silently blocks closing the window): unsaved
  // edits are reported to the host, which marks the editor tab dirty instead.
  const colOrderRef = useRef(colOrder);
  colOrderRef.current = colOrder;
  const saveSourceRef = useRef(saveSource);
  saveSourceRef.current = saveSource;
  const fileNameRef = useRef(fileName);
  fileNameRef.current = fileName;
  /** Commits an open cell edit, so saving mid-edit includes it */
  const flushEditRef = useRef<() => void>(() => {});

  // Stable for the component's lifetime and ref-based, so the host can still serialize after unmount
  const writer = useMemo<TableWriter>(() => ({
    async serialize(newline?: string) {
      flushEditRef.current();
      const snapshot = currentSnapshot();
      const columns = orderColumns(snapshot.columns, colOrderRef.current);
      const format = getSaveFormat(fileNameRef.current);
      const text = await serializeTable(columns, snapshot.rows, format, saveSourceRef.current, newline);
      return {
        text,
        markSaved: () => {
          setSavedSnapshot(snapshot);
          // Values beyond the header are gone from the saved text, so don't warn about them again
          setSaveSource(s => (s.extraFieldRows ? { ...s, extraFieldRows: 0 } : s));
        },
      };
    },
    saveWarning: () => getSaveWarning(saveSourceRef.current),
  }), [currentSnapshot]);

  const onUnsavedChangeRef = useRef(onUnsavedChange);
  onUnsavedChangeRef.current = onUnsavedChange;
  useEffect(() => {
    onUnsavedChangeRef.current?.(isDirty ? writer : null);
  }, [isDirty, writer]);

  useEffect(() => () => {
    if (sortClickTimerRef.current) clearTimeout(sortClickTimerRef.current);
  }, []);

  // Track container height for virtual scroll
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setContainerH(e.contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasData]);

  // Reset scroll when filters or sort change
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setScrollTop(0);
  }, [debouncedFilters, sortKeys, debouncedGlobalSearch]);

  // Filtered rows: column filters + global search + hidden rows
  const filteredRows = useMemo(() => {
    const gq = debouncedGlobalSearch.toLowerCase();
    return data
      .map((row, idx) => ({ idx, row }))
      .filter(({ row, idx }: { row: Row; idx: number }) =>
        !hiddenRows.has(idx) &&
        columns.every((col: string) => {
          const raw = debouncedFilters[col] || '';
          if (!raw) return true;
          const cell = String(row[col] ?? '');
          if (raw === EMPTY_FILTER) return cell === '';
          return cell.toLowerCase().includes(raw.toLowerCase());
        }) &&
        (!gq || columns.some((col: string) => String(row[col] ?? '').toLowerCase().includes(gq)))
      );
  }, [data, debouncedFilters, columns, hiddenRows, debouncedGlobalSearch]);

  const orderedColumns = useMemo(() => orderColumns(columns, colOrder), [columns, colOrder]);

  const visibleColumns = useMemo(() => [
    ...orderedColumns.filter((c: string) => frozenCols.has(c) && !hiddenCols.has(c)),
    ...orderedColumns.filter((c: string) => !frozenCols.has(c) && !hiddenCols.has(c)),
  ], [orderedColumns, frozenCols, hiddenCols]);

  const frozenLeftOffsets = useMemo(() => {
    const offsets: Record<string, number> = {};
    let left = 36 + 40;
    for (const col of visibleColumns) {
      if (!frozenCols.has(col)) break;
      offsets[col] = left;
      left += colWidths[col] ?? 140;
    }
    return offsets;
  }, [visibleColumns, frozenCols, colWidths]);

  // Multi-column sort
  const sortedRows = useMemo(
    () => multiSort(filteredRows, sortKeys),
    [filteredRows, sortKeys],
  );

  const handleSort = useCallback((col: string, additive: boolean) => {
    setSortKeys(prev => {
      const existing = prev.findIndex(k => k.col === col);
      if (additive) {
        // Shift+click: add or toggle
        if (existing >= 0) {
          const next = [...prev];
          if (next[existing].dir === 'asc') {
            next[existing] = { col, dir: 'desc' };
          } else {
            next.splice(existing, 1); // remove on third click
          }
          return next;
        }
        if (prev.length >= 3) return prev; // max 3
        return [...prev, { col, dir: 'asc' }];
      }
      // Plain click: single sort cycle
      if (existing >= 0 && prev.length === 1) {
        if (prev[0].dir === 'asc') return [{ col, dir: 'desc' }];
        return []; // clear
      }
      return [{ col, dir: 'asc' }];
    });
  }, []);

  // Virtual scroll window
  const startIdx = wrapText ? 0 : Math.max(0, Math.floor(scrollTop / ROW_H) - OVERSCAN);
  const endIdx = wrapText ? sortedRows.length : Math.min(sortedRows.length, Math.ceil((scrollTop + containerH) / ROW_H) + OVERSCAN);
  const visibleRows = sortedRows.slice(startIdx, endIdx);
  const padTop = wrapText ? 0 : startIdx * ROW_H;
  const padBot = wrapText ? 0 : Math.max(0, (sortedRows.length - endIdx) * ROW_H);

  useEffect(() => {
    if (!distinctCol) { setDistinctValues([]); setDistinctPage(1); return; }
    setDistinctLoading(true);
    setDistinctPage(1);
    const t = setTimeout(() => {
      const vals = Array.from<string>(new Set(data.map((r: Row) => String(r[distinctCol] ?? '')))).sort();
      setDistinctValues(vals);
      setDistinctLoading(false);
    }, 30);
    return () => clearTimeout(t);
  }, [distinctCol, data]);

  const modifiedSet = useMemo(() =>
    new Set(
      data.reduce<number[]>((acc, row, i) => {
        if (columns.some(c => row[c] !== rawData[i]?.[c])) acc.push(i);
        return acc;
      }, [])
    ),
    [data, rawData, columns]
  );

  // Find & Replace: match set
  const findOpts: FindOptions = useMemo(() => ({
    isRegex: findIsRegex,
    caseSensitive: findCaseSensitive,
    columnScope: findColumnScope || undefined,
  }), [findIsRegex, findCaseSensitive, findColumnScope]);

  const findMatchSet = useMemo(
    () => showFindReplace ? findMatches(data, columns, findQuery, findOpts) : new Set<string>(),
    [showFindReplace, data, columns, findQuery, findOpts],
  );

  // Summary footer
  const summaryData = useMemo<Record<string, ColumnSummary>>(() => {
    if (!showSummary) return {};
    const rows = sortedRows.map(r => r.row);
    const result: Record<string, ColumnSummary> = {};
    for (const col of visibleColumns) {
      result[col] = computeSummary(col, rows);
    }
    return result;
  }, [showSummary, sortedRows, visibleColumns]);

  const startResize = useCallback((col: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    resizeRef.current = { col, startX: e.clientX, startW: colWidths[col] ?? 140 };
    const onMove = (ev: MouseEvent) => {
      if (!resizeRef.current) return;
      const { col: resizeCol, startW, startX } = resizeRef.current;
      const newW = Math.max(60, startW + ev.clientX - startX);
      setColWidths((prev: Record<string, number>) => ({ ...prev, [resizeCol]: newW }));
    };
    const onUp = () => {
      resizeRef.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [colWidths]);

  const loadParsed = useCallback((
    cols: string[],
    rows: Row[],
    name: string,
    file: { source?: SaveSource; unsaved?: boolean } = {},
  ) => {
    const snapshot: TableSnapshot = { rows: rows.map(r => ({ ...r })), raw: rows.map(r => ({ ...r })), columns: cols };
    applySnapshot(snapshot);
    history.init(snapshot);
    // A file dropped onto a host-backed table replaces the host's text, so it starts out unsaved
    setSavedSnapshot(file.unsaved ? { rows: [], raw: [], columns: [] } : snapshot);
    setSaveSource(file.source ?? {});
    setLastFill(null);
    setRenamingCol(null);
    setPasteDialogCol(null);
    selectAnchorRef.current = null;
    setFilterInputs({});
    setSelected(new Set());
    setEditCell(null);
    setActiveCell(null);
    setDistinctCol('');
    setBatchCol(cols[0] || '');
    setFileName(name);
    setColWidths({});
    setCFRules([]);
    setHiddenRows(new Set());
    setHiddenCols(new Set());
    setFrozenCols(new Set());
    setScrollTop(0);
    setSortKeys([]);
    setColOrder([]);
    setGlobalSearch('');
    setShowFindReplace(false);
    setShowSummary(false);
  }, [history, applySnapshot]);

  /** Parse and show delimited text; `unsaved` when it replaces what the host already has */
  const loadTable = useCallback(async (input: string | File, name: string, unsaved = false) => {
    setLoading(true);
    setLoadMsg(/\.(tsv|tab)$/i.test(name) ? 'Reading TSV…' : 'Reading CSV…');
    await new Promise(r => setTimeout(r, 16));
    try {
      const { cols, rows, source } = await parseDelimited(input, name);
      setLoadMsg(`Loading ${rows.length.toLocaleString()} rows…`);
      await new Promise(r => setTimeout(r, 16));
      loadParsed(cols, rows, name, { source, unsaved });
    } catch (e) {
      notify(`Couldn't read ${name}: ${(e as Error).message}`, 'error');
    } finally {
      setLoading(false);
      setLoadMsg('');
    }
  }, [loadParsed, notify]);

  // Auto-load the text passed in by the host (the editor buffer, or a plugin's data) once on mount
  useEffect(() => {
    if (!initialCsvText) return;
    void loadTable(initialCsvText, initialFileName || 'data.csv');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadFile = useCallback((file: File) => {
    if (!TABLE_FILE_RE.test(file.name)) {
      notify(`${file.name} isn't a CSV or TSV file`, 'error');
      return;
    }
    void loadTable(file, file.name, initialCsvText !== undefined);
  }, [loadTable, initialCsvText, notify]);

  const openFile = useCallback(() => {
    if (!loading) fileRef.current?.click();
  }, [loading]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) loadFile(file);
  }, [loadFile]);

  // ── Cell selection, editing & fill ─────────────────────────────
  const activePos = useMemo(
    () => (activeCell ? sortedRows.findIndex(r => r.idx === activeCell.row) : -1),
    [activeCell, sortedRows],
  );

  const revealCell = useCallback((pos: number, col: string) => {
    const container = scrollRef.current;
    if (!container) return;
    const cell = findCellEl(container, pos, col);
    if (!cell) {
      // Row is outside the virtualized window: jump to it
      container.scrollTop = Math.max(0, pos * ROW_H - containerH / 2);
      return;
    }
    const frozenW = visibleColumns.filter(c => frozenCols.has(c)).reduce((sum, c) => sum + (colWidths[c] ?? 140), 0);
    scrollCellIntoView(container, cell, ROW_GUTTER_W + frozenW);
  }, [containerH, visibleColumns, frozenCols, colWidths]);

  const moveActive = useCallback((dRow: number, dCol: number) => {
    if (!activeCell || activePos < 0) return;
    const colIdx = visibleColumns.indexOf(activeCell.col);
    if (colIdx < 0) return;
    const next = moveCell(activePos, colIdx, dRow, dCol, sortedRows.length, visibleColumns.length);
    const col = visibleColumns[next.colIdx];
    setActiveCell({ row: sortedRows[next.pos].idx, col });
    revealCell(next.pos, col);
  }, [activeCell, activePos, visibleColumns, sortedRows, revealCell]);

  const startEdit = useCallback((cell: CellRef, cellEl: HTMLElement, initial?: string) => {
    setActiveCell(cell);
    setEditCell(cell);
    setEditVal(initial ?? dataRef.current[cell.row]?.[cell.col] ?? '');
    setEditAnchor(cellEl.getBoundingClientRect());
  }, []);

  const openActiveEditor = useCallback((initial?: string) => {
    if (!activeCell || activePos < 0 || !scrollRef.current) return;
    const cellEl = findCellEl(scrollRef.current, activePos, activeCell.col);
    if (cellEl) startEdit(activeCell, cellEl, initial);
    else revealCell(activePos, activeCell.col);
  }, [activeCell, activePos, startEdit, revealCell]);

  const cancelEdit = useCallback(() => {
    setEditCell(null);
    setEditAnchor(null);
  }, []);

  const commitEdit = useCallback((move: CommitMove = 'none') => {
    if (!editCell) return;
    const { row, col } = editCell;
    if (editVal !== (dataRef.current[row]?.[col] ?? '')) {
      setDataWithHistory(prev => fillColumn(prev, [row], col, editVal), `Edit cell [${row},${col}]`);
    }
    cancelEdit();
    if (move === 'down') moveActive(1, 0);
    else if (move === 'right') moveActive(0, 1);
    else if (move === 'left') moveActive(0, -1);
  }, [editCell, editVal, setDataWithHistory, cancelEdit, moveActive]);
  flushEditRef.current = () => commitEdit();

  const clearActiveCell = useCallback(() => {
    if (!activeCell || !dataRef.current[activeCell.row]?.[activeCell.col]) return;
    const { row, col } = activeCell;
    setDataWithHistory(prev => fillColumn(prev, [row], col, ''), `Clear cell [${row},${col}]`);
  }, [activeCell, setDataWithHistory]);

  const handleFill = useCallback((src: number, to: number, toggled: boolean) => {
    const range = fillRangePositions(src, to);
    if (!activeCell || !range || !sortedRows[src]) return;
    const { col } = activeCell;
    const sourceValue = dataRef.current[sortedRows[src].idx]?.[col] ?? '';
    const direction: FillDirection = to > src ? 1 : -1;
    // Nearest-first, so series values line up with distance from the source
    const inRange = sortedRows.slice(range[0], range[1] + 1).map(r => r.idx);
    const targets = direction === 1 ? inRange : inRange.reverse();
    const mode = resolveFillMode(sourceValue, toggled, FILL_OPTS);
    const before = dataRef.current;
    const values = buildFillValues(sourceValue, targets.length, direction, mode, FILL_OPTS);
    setDataWithHistory(prev => setColumnValues(prev, targets, col, values), fillLabel(mode, targets.length, col));
    const endCell = scrollRef.current && findCellEl(scrollRef.current, to, col);
    if (endCell && canFillSeries(sourceValue, FILL_OPTS)) {
      setLastFill({ col, targets, direction, sourceValue, mode, before, anchor: endCell.getBoundingClientRect() });
    }
  }, [activeCell, sortedRows, setDataWithHistory]);

  // Auto Fill Options: re-apply the last fill in the other mode, replacing it in history (one undo step)
  const switchFillMode = useCallback((mode: FillMode) => {
    if (!lastFill || mode === lastFill.mode) return;
    const { before, targets, col, sourceValue, direction } = lastFill;
    const values = buildFillValues(sourceValue, targets.length, direction, mode, FILL_OPTS);
    const next: TableSnapshot = { ...currentSnapshot(), rows: setColumnValues(before, targets, col, values) };
    history.replace(next, fillLabel(mode, targets.length, col));
    applySnapshot(next);
    setLastFill({ ...lastFill, mode });
  }, [lastFill, history, currentSnapshot, applySnapshot]);

  const closeFillOptions = useCallback(() => setLastFill(null), []);

  const { fillDrag, startFill } = useFillHandle(scrollRef, handleFill);
  const fillBounds = fillDrag ? [Math.min(fillDrag.src, fillDrag.to), Math.max(fillDrag.src, fillDrag.to)] : null;

  // Value the last cell under the drag will get: shown next to the pointer like Excel
  const fillPreview = useMemo(() => {
    if (!fillDrag || !activeCell || fillDrag.to === fillDrag.src || !sortedRows[fillDrag.src]) return null;
    const value = data[sortedRows[fillDrag.src].idx]?.[activeCell.col] ?? '';
    const mode = resolveFillMode(value, fillDrag.toggled, FILL_OPTS);
    return fillValueAt(value, fillDrag.to - fillDrag.src, mode, FILL_OPTS);
  }, [fillDrag, activeCell, sortedRows, data]);

  // Keyboard on the selected cell: arrows/Tab move, Enter/F2/typing edits, Delete clears, Esc deselects
  useEffect(() => {
    if (!activeCell || editCell) return;
    const handler = (e: KeyboardEvent) => {
      if (!isGridKeyTarget(e.target, rootRef.current) || e.ctrlKey || e.metaKey || e.altKey) return;
      const delta = KEY_MOVES[e.key] ?? (e.key === 'Tab' ? [0, e.shiftKey ? -1 : 1] : null);
      if (delta) { e.preventDefault(); moveActive(delta[0], delta[1]); return; }
      if (e.key === 'Escape') { setActiveCell(null); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); clearActiveCell(); return; }
      if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); openActiveEditor(); return; }
      if (e.key.length === 1) { e.preventDefault(); openActiveEditor(e.key); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeCell, editCell, moveActive, clearActiveCell, openActiveEditor]);

  // NovaPad: closing the cell editor, rename box or paste dialog drops focus to <body>, outside the
  // table root that scopes keys: take it back. Focus that moved somewhere real (the editor) stays.
  useEffect(() => {
    if (editCell || renamingCol !== null || pasteDialogCol !== null) return;
    const t = setTimeout(() => {
      const el = document.activeElement;
      if (!el || el === document.body) rootRef.current?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(t);
  }, [editCell, renamingCol, pasteDialogCol]);

  // Deselect when clicking outside the table (the floating editor counts as inside)
  useEffect(() => {
    if (!activeCell) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (scrollRef.current?.contains(target) || target.closest('[data-cell-editor]')) return;
      setActiveCell(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [activeCell]);

  const applyBatch = useCallback(() => {
    if (!batchCol || selected.size === 0) return;
    setDataWithHistory(
      prev => prev.map((r, i) => selected.has(i) ? { ...r, [batchCol]: batchVal } : r),
      `Batch edit ${selected.size} rows`,
    );
  }, [batchCol, batchVal, selected, setDataWithHistory]);

  const toggleRow = useCallback((idx: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(idx) ? next.delete(idx) : next.add(idx);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelected(prev =>
      prev.size === filteredRows.length
        ? new Set()
        : new Set(filteredRows.map(r => r.idx))
    );
  }, [filteredRows]);

  // Checkbox / row-number click: plain click toggles one row, Shift+click sets the whole on-screen
  // range from the last plainly clicked row to the same state as that row
  const handleRowCheck = useCallback((idx: number, shift: boolean) => {
    const anchor = selectAnchorRef.current;
    const anchorPos = anchor === null ? -1 : sortedRows.findIndex(r => r.idx === anchor);
    const pos = sortedRows.findIndex(r => r.idx === idx);
    if (!shift || anchor === null || anchorPos < 0 || pos < 0) {
      toggleRow(idx);
      selectAnchorRef.current = idx;
      return;
    }
    const ids = sortedRows.slice(Math.min(anchorPos, pos), Math.max(anchorPos, pos) + 1).map(r => r.idx);
    setSelected(prev => selectRange(prev, ids, prev.has(anchor)));
  }, [sortedRows, toggleRow]);

  const deleteSelectedRows = useCallback(() => {
    commitTable(s => removeRows(s, selected), `Delete ${selected.size} rows`);
    setSelected(new Set());
    setActiveCell(null);
    selectAnchorRef.current = null;
  }, [selected, commitTable]);

  const duplicateSelectedRows = useCallback(() => {
    commitTable(s => duplicateRows(s, Array.from(selected)), `Duplicate ${selected.size} rows`);
    setSelected(new Set());
    setActiveCell(null);
    selectAnchorRef.current = null;
  }, [selected, commitTable]);

  const deleteColumn = useCallback((col: string) => {
    commitTable(s => removeColumn(s, col), `Delete column "${col}"`);
    setActiveCell(prev => (prev?.col === col ? null : prev));
    setColMenuCol(null);
  }, [commitTable]);

  const duplicateColumn = useCallback((col: string) => {
    const newCol = dedupeColumnName(columnsRef.current, `${col}_copy`);
    commitTable(s => insertColumn(s, newCol, s.columns.indexOf(col) + 1, col), `Duplicate column "${col}"`);
    setColOrder(prev => (prev.length ? insertNextTo(prev, newCol, col, 'right') : prev));
    setColMenuCol(null);
  }, [commitTable]);

  /** Insert an empty column beside `anchor` and open its name for editing */
  const addColumn = useCallback((anchor: string, side: InsertSide) => {
    const name = nextColumnName(columnsRef.current);
    commitTable(s => {
      const anchorIdx = s.columns.indexOf(anchor);
      const index = anchorIdx < 0 ? s.columns.length : anchorIdx + (side === 'right' ? 1 : 0);
      return insertColumn(s, name, index);
    }, `Insert column "${name}"`);
    setColOrder(prev => (prev.length ? insertNextTo(prev, name, anchor, side) : prev));
    setColMenuCol(null);
    setRenamingCol(name);
  }, [commitTable]);

  /** Point every column-keyed setting (width, filter, sort, freeze…) at the renamed column */
  const remapColumnState = useCallback((from: string, to: string) => {
    const ren = (c: string) => (c === from ? to : c);
    const renSet = (prev: Set<string>) => (prev.has(from) ? new Set(Array.from(prev, ren)) : prev);
    setColWidths(prev => renameRecordKey(prev, from, to));
    setFilterInputs(prev => renameRecordKey(prev, from, to));
    setSortKeys(prev => (prev.some(k => k.col === from) ? prev.map(k => ({ ...k, col: ren(k.col) })) : prev));
    setColOrder(prev => (prev.includes(from) ? prev.map(ren) : prev));
    setFrozenCols(renSet);
    setHiddenCols(renSet);
    setCFRules(prev => (prev.some(r => r.col === from) ? prev.map(r => ({ ...r, col: ren(r.col) })) : prev));
    setDistinctCol(ren);
    setBatchCol(ren);
    setFindColumnScope(ren);
    setActiveCell(prev => (prev?.col === from ? { ...prev, col: to } : prev));
  }, []);

  const commitRename = useCallback((from: string, value: string): boolean => {
    const to = value.trim();
    const error = validateColumnName(to, columnsRef.current, from);
    if (error) {
      notify(error, 'error');
      return false;
    }
    setRenamingCol(null);
    if (to === from) return true;
    commitTable(s => renameColumn(s, from, to), `Rename column "${from}" → "${to}"`);
    remapColumnState(from, to);
    return true;
  }, [commitTable, remapColumnState, notify]);

  // Header name: click sorts, double-click renames: the sort waits briefly so a double-click doesn't also sort
  const handleHeaderClick = useCallback((col: string, additive: boolean) => {
    if (sortClickTimerRef.current) clearTimeout(sortClickTimerRef.current);
    sortClickTimerRef.current = window.setTimeout(() => {
      sortClickTimerRef.current = null;
      handleSort(col, additive);
    }, 220);
  }, [handleSort]);

  const handleHeaderDoubleClick = useCallback((col: string) => {
    if (sortClickTimerRef.current) clearTimeout(sortClickTimerRef.current);
    sortClickTimerRef.current = null;
    setRenamingCol(col);
  }, []);

  const hideSelectedRows = useCallback(() => {
    setHiddenRows((prev: Set<number>) => new Set([...Array.from(prev as Set<number>), ...Array.from(selected as Set<number>)]));
    setSelected(new Set());
  }, [selected]);

  const showAllHiddenRows = useCallback(() => setHiddenRows(new Set()), []);

  const hideColumn = useCallback((col: string) => {
    setHiddenCols((prev: Set<string>) => new Set([...Array.from(prev as Set<string>), col]));
    setActiveCell(prev => (prev?.col === col ? null : prev));
    setColMenuCol(null);
  }, []);

  const showAllHiddenCols = useCallback(() => setHiddenCols(new Set()), []);

  const toggleFreezeColumn = useCallback((col: string) => {
    setFrozenCols((prev: Set<string>) => {
      const next = new Set(prev as Set<string>);
      if (next.has(col)) { next.delete(col); } else { next.add(col); }
      return next;
    });
    setColMenuCol(null);
  }, []);

  const addCFRule = useCallback(() => {
    setCFRules((prev: CFRule[]) => [
      ...prev,
      { id: String(Date.now()), col: columns[0] || '', op: 'contains', value: '', color: CF_COLORS[0].cell },
    ]);
  }, [columns]);

  const updateCFRule = useCallback((idx: number, key: keyof CFRule, val: string) => {
    setCFRules((prev: CFRule[]) => prev.map((r: CFRule, i: number) => i === idx ? { ...r, [key]: val } : r));
  }, []);

  const removeCFRule = useCallback((idx: number) => {
    setCFRules((prev: CFRule[]) => prev.filter((_: CFRule, i: number) => i !== idx));
  }, []);

  // Find & Replace actions
  const handleReplaceAll = useCallback(() => {
    if (!findQuery) return;
    setDataWithHistory(
      prev => replaceAll(prev, columns, findQuery, replaceValue, findOpts),
      `Replace all "${findQuery}" → "${replaceValue}"`,
    );
  }, [columns, findQuery, replaceValue, findOpts, setDataWithHistory]);

  // Undo/Redo
  const handleUndo = useCallback(() => {
    setLastFill(null);
    const prev = history.undo();
    if (prev) applySnapshot(prev);
  }, [history, applySnapshot]);

  const handleRedo = useCallback(() => {
    setLastFill(null);
    const next = history.redo();
    if (next) applySnapshot(next);
  }, [history, applySnapshot]);

  // ── Paste (Ctrl+V on a cell, or the Paste values dialog) ───────
  const pasteText = useCallback((text: string, opts: { startPos: number; startCol: string; addRows: boolean; newColumn?: string }) => {
    const grid = parseClipboardGrid(text);
    if (grid.length === 0) return;
    let base = currentSnapshot();
    let targetCols = visibleColumns;
    if (opts.newColumn) {
      base = insertColumn(base, opts.newColumn, base.columns.length);
      targetCols = [opts.newColumn];
    }
    const startColIdx = opts.newColumn ? 0 : targetCols.indexOf(opts.startCol);
    const plan = planPaste(grid, sortedRows.map(r => r.idx), opts.startPos, targetCols, startColIdx, base.rows.length, opts.addRows);
    const next = applyPaste(base, grid, plan);
    const cells = (plan.rowTargets.length * plan.colTargets.length).toLocaleString();
    commitTable(() => next, `Paste ${cells} cells${opts.newColumn ? ` into new column "${opts.newColumn}"` : ''}`);
    const extra = [
      plan.newRows > 0 && `added ${plan.newRows.toLocaleString()} rows`,
      plan.skippedRows > 0 && `${plan.skippedRows.toLocaleString()} lines didn't fit (Paste values… in the column menu adds rows)`,
      plan.skippedCols > 0 && `${plan.skippedCols} column${plan.skippedCols > 1 ? 's' : ''} didn't fit`,
    ].filter(Boolean).join(', ');
    notify(`Pasted ${grid.length.toLocaleString()} line${grid.length > 1 ? 's' : ''}${extra ? `, ${extra}` : ''}`);
  }, [currentSnapshot, visibleColumns, sortedRows, commitTable, notify]);

  const applyPasteDialog = useCallback((result: PasteDialogResult) => {
    const startPos = result.start === 'selected' && activePos >= 0 ? activePos : 0;
    pasteText(result.text, {
      startPos,
      startCol: result.column ?? '',
      addRows: result.addRows,
      newColumn: result.column === null ? result.newColumnName : undefined,
    });
    setPasteDialogCol(null);
  }, [activePos, pasteText]);

  // Ctrl+V pastes from the selected cell down/right; Ctrl+C copies the selected cell
  useEffect(() => {
    if (!activeCell || editCell) return;
    const onPaste = (e: ClipboardEvent) => {
      if (!isGridKeyTarget(e.target, rootRef.current) || activePos < 0) return;
      const text = e.clipboardData?.getData('text/plain');
      if (!text) return;
      e.preventDefault();
      pasteText(text, { startPos: activePos, startCol: activeCell.col, addRows: false });
    };
    const onCopy = (e: ClipboardEvent) => {
      if (!isGridKeyTarget(e.target, rootRef.current) || !window.getSelection()?.isCollapsed) return;
      e.clipboardData?.setData('text/plain', toClipboardCell(dataRef.current[activeCell.row]?.[activeCell.col] ?? ''));
      e.preventDefault();
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('copy', onCopy);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('copy', onCopy);
    };
  }, [activeCell, editCell, activePos, pasteText]);

  // ── Save ───────────────────────────────────────────────────────
  // NovaPad: the host stores the text (the editor buffer, or a Save dialog for plugin data) and
  // confirms writer.saveWarning() first: the editor's own Save reaches the table without this button
  const saveTable = useCallback(async (saveAs: boolean) => {
    if (saving || !hasData || !onSave) return;
    setSaving(true);
    try {
      await onSave(saveAs, writer);
    } catch (e) {
      notify(`Couldn't save: ${(e as Error).message}`, 'error');
    } finally {
      setSaving(false);
    }
  }, [saving, hasData, onSave, writer, notify]);

  const clearTable = useCallback(async () => {
    if (isDirty && !(await confirmDialog('Clear the table without saving?', 'Edits not saved to the file will be lost.', 'Clear table'))) return;
    applySnapshot({ rows: [], raw: [], columns: [] });
    setSavedSnapshot(null);
    setFileName('');
    setFilterInputs({});
    setSelected(new Set());
    setActiveCell(null);
  }, [isDirty, applySnapshot]);

  // Keyboard shortcuts: Ctrl+Z, Ctrl+Y, Ctrl+F, Ctrl+S (Save), Ctrl+Shift+S (Save as) :
  // NovaPad: only while focus is in the table (or its cell editor), never the editor beside it
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const target = e.target as HTMLElement | null;
      if (!rootRef.current?.contains(target) && !target?.closest?.('[data-cell-editor]')) return;
      const key = e.key.toLowerCase();
      if (key === 's') { e.preventDefault(); saveTable(e.shiftKey); return; }
      if (key === 'f') { e.preventDefault(); setGlobalSearchFocused(true); return; }
      // Text fields keep their own undo
      if (isEditableTarget(e.target)) return;
      if (key === 'z' && !e.shiftKey) { e.preventDefault(); handleUndo(); }
      if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); handleRedo(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleUndo, handleRedo, saveTable]);

  const [globalSearchFocused, setGlobalSearchFocused] = useState(false);
  const globalSearchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (globalSearchFocused && globalSearchRef.current) {
      globalSearchRef.current.focus();
      setGlobalSearchFocused(false);
    }
  }, [globalSearchFocused]);

  const baseName = fileName.replace(/\.[^.]+$/, '') || 'export';
  const activeFilters = columns.filter(c => filterInputs[c]);

  // ── Drop zone (no data loaded yet) ────────────────────────────
  if (!hasData) {
    // An empty state (Nova › Cards, lists and empty states) that takes a
    // dropped file; while a file is over it, the selection ring.
    return (
      <div
        onDrop={handleDrop}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        className={cn('h-full flex flex-col items-center justify-center gap-3 p-5', dragging && !loading && 'selection-ring')}
      >
        {loading ? (
          <Wait label={loadMsg || 'Loading…'} />
        ) : (
          <>
            <EmptyState icon={Upload} label="Drop a CSV or TSV file here" className="py-0" />
            <button type="button" onClick={openFile} className={BUTTON}>
              <Icon icon={FolderOpen} size={16} /> Open file…
            </button>
          </>
        )}
        <input ref={fileRef} type="file" accept=".csv,.tsv,.tab" className="hidden"
          onChange={e => { e.target.files?.[0] && loadFile(e.target.files[0]); e.target.value = ''; }}
        />
        {notice && (
          notice.tone === 'error'
            ? <MessageBox kind="error" title={notice.text} className="max-w-md" />
            : <p role="status" className="text-xs text-fg-secondary">{notice.text}</p>
        )}
      </div>
    );
  }

  const allFilteredSelected = filteredRows.length > 0 && filteredRows.every(r => selected.has(r.idx));

  // Sort key helper for header badges
  const getSortKeyIndex = (col: string) => sortKeys.findIndex(k => k.col === col);

  // ── Main table view ────────────────────────────────────────────
  const undoTip = history.canUndo ? `Undo ${history.undoLabel}` : 'Nothing to undo';
  const redoTip = history.canRedo ? `Redo ${history.redoLabel}` : 'Nothing to redo';
  return (
    // NovaPad: h-full so the table fits both the full-window overlay and the (shorter) preview pane;
    // focusable root so clicking a cell scopes keyboard + clipboard to the table
    <div
      ref={rootRef}
      tabIndex={-1}
      data-own-shortcuts={OWN_SHORTCUTS}
      className="flex flex-col h-full min-h-0 bg-content outline-none"
    >

      {/* Toolbar: groups gap-10 apart, buttons gap-3 (Nova › Spacing) */}
      <div className={cn(BAR, 'gap-x-10')}>
        <div className="flex items-center gap-3">
          {/* Global search: Nova's search field, the icon 7px in, a bare 20px × */}
          <div className="relative flex items-center">
            <Icon icon={Search} size={16} className="absolute left-[7px] text-fg-tertiary pointer-events-none" />
            <input
              ref={globalSearchRef}
              type="text"
              value={globalSearch}
              onChange={e => setGlobalSearch(e.target.value)}
              onKeyDown={e => e.key === 'Escape' && setGlobalSearch('')}
              placeholder="Search all…"
              aria-label="Search all columns"
              className={cn(TEXT_FIELD, 'w-48 pl-[30px] pr-7')}
            />
            {globalSearch && (
              <button
                type="button"
                onClick={() => setGlobalSearch('')}
                aria-label="Clear search"
                data-tip="Clear"
                className="absolute right-1.5 w-5 h-5 inline-flex items-center justify-center rounded-md text-fg-secondary hover:text-fg"
              >
                <Icon icon={X} size={14} />
              </button>
            )}
          </div>
          <button type="button" onClick={handleUndo} disabled={!history.canUndo} data-tip="Undo" aria-label={undoTip} className={ICON_BUTTON}>
            <Icon icon={Undo2} size={16} />
          </button>
          <button type="button" onClick={handleRedo} disabled={!history.canRedo} data-tip="Redo" aria-label={redoTip} className={ICON_BUTTON}>
            <Icon icon={Redo2} size={16} />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setShowFindReplace(p => !p)} aria-pressed={showFindReplace} className={TOGGLE_BUTTON}>
            <Icon icon={Replace} size={16} /> Find
            {showFindReplace && <OnStrip />}
          </button>
          <button type="button" onClick={() => setShowSummary(p => !p)} aria-pressed={showSummary} className={TOGGLE_BUTTON}>
            <Icon icon={Sigma} size={16} /> Summary
            {showSummary && <OnStrip />}
          </button>
          <button type="button" onClick={() => setWrapText((w: boolean) => !w)} aria-pressed={wrapText} className={TOGGLE_BUTTON}>
            <Icon icon={WrapText} size={16} /> Wrap
            {wrapText && <OnStrip />}
          </button>
          <button type="button" onClick={() => setShowCFPanel((p: boolean) => !p)} aria-pressed={showCFPanel} className={TOGGLE_BUTTON}>
            <Icon icon={Paintbrush} size={16} /> Format{cfRules.length > 0 ? ` (${cfRules.length})` : ''}
            {showCFPanel && <OnStrip />}
          </button>
        </div>

        {(activeFilters.length > 0 || hiddenRows.size > 0 || hiddenCols.size > 0 || sortKeys.length > 0) && (
          <div className="flex items-center gap-3">
            {activeFilters.length > 0 && (
              <button type="button" onClick={() => setFilterInputs({})} className={BUTTON}>
                <Icon icon={X} size={16} /> Clear {activeFilters.length} filter{activeFilters.length > 1 ? 's' : ''}
              </button>
            )}
            {sortKeys.length > 0 && (
              <button type="button" onClick={() => setSortKeys([])} className={BUTTON}>
                <Icon icon={X} size={16} /> Clear {sortKeys.length} sort{sortKeys.length > 1 ? 's' : ''}
              </button>
            )}
            {hiddenRows.size > 0 && (
              <button type="button" onClick={showAllHiddenRows} className={BUTTON}>
                <Icon icon={Eye} size={16} /> Show {hiddenRows.size} hidden row{hiddenRows.size > 1 ? 's' : ''}
              </button>
            )}
            {hiddenCols.size > 0 && (
              <button type="button" onClick={showAllHiddenCols} className={BUTTON}>
                <Icon icon={Eye} size={16} /> Show {hiddenCols.size} hidden column{hiddenCols.size > 1 ? 's' : ''}
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-3">
          {/* Save: the main action while there are edits to save */}
          <button
            type="button"
            onClick={() => saveTable(false)}
            disabled={saving}
            aria-label={`Save ${fileName}`}
            className={isDirty ? ACCENT_BUTTON : BUTTON}
          >
            <Icon icon={Save} size={16} /> Save
          </button>
          <button type="button" onClick={() => saveTable(true)} disabled={saving} className={BUTTON}>
            Save as…
          </button>
          <button type="button" onClick={clearTable} className={DANGER_BUTTON}>
            <Icon icon={Trash2} size={16} /> Clear table
          </button>
        </div>

        <div className="flex items-center gap-3">
          <Segmented<ExportFormat>
            value={exportFormat}
            onChange={setExportFormat}
            options={[
              { key: 'csv', label: 'CSV' },
              { key: 'tsv', label: 'TSV' },
              { key: 'json', label: 'JSON' },
            ]}
          />
          <button type="button" onClick={() => exportData(orderedColumns, data, baseName, '_all', exportFormat)} className={BUTTON}>
            <Icon icon={Download} size={16} /> Export all
          </button>
          <button
            type="button"
            onClick={() => exportData(orderedColumns, filteredRows.map((r: { row: Row }) => r.row), baseName, '_filtered', exportFormat)}
            className={BUTTON}
          >
            <Icon icon={Download} size={16} /> Export filtered
          </button>
          <button
            type="button"
            onClick={() => exportData(orderedColumns, data.filter((_: Row, i: number) => modifiedSet.has(i)), baseName, '_changes', exportFormat)}
            disabled={modifiedSet.size === 0}
            className={BUTTON}
          >
            <Icon icon={Download} size={16} /> Export changes{modifiedSet.size > 0 ? ` (${modifiedSet.size})` : ''}
          </button>
        </div>
      </div>

      {/* Find & Replace bar */}
      {showFindReplace && (
        <div className={BAR}>
          <input
            value={findQuery}
            onChange={e => setFindQuery(e.target.value)}
            placeholder="Find"
            aria-label="Find"
            className={cn(TEXT_FIELD, 'w-40')}
          />
          <input
            value={replaceValue}
            onChange={e => setReplaceValue(e.target.value)}
            placeholder="Replace with"
            aria-label="Replace with"
            className={cn(TEXT_FIELD, 'w-40')}
          />
          <Select<string>
            label="Columns to search"
            value={findColumnScope}
            onChange={setFindColumnScope}
            options={[{ value: '', label: 'All columns' }, ...columns.map(c => ({ value: c, label: c }))]}
            className="max-w-[180px]"
          />
          <button type="button" onClick={() => setFindIsRegex(p => !p)} aria-pressed={findIsRegex} data-tip="Regex" aria-label="Regular expression" className={`${ICON_BUTTON} relative group/on text-xs font-medium`}>
            .*
            {findIsRegex && <OnStrip />}
          </button>
          <button type="button" onClick={() => setFindCaseSensitive(p => !p)} aria-pressed={findCaseSensitive} data-tip="Case" aria-label="Match case" className={`${ICON_BUTTON} relative group/on text-xs font-medium`}>
            Aa
            {findCaseSensitive && <OnStrip />}
          </button>
          <span className="text-xs font-medium text-fg-secondary tabular-nums">
            {findMatchSet.size} match{findMatchSet.size !== 1 ? 'es' : ''}
          </span>
          <button type="button" onClick={handleReplaceAll} disabled={findMatchSet.size === 0} className={ACCENT_BUTTON}>
            Replace all
          </button>
          <button type="button" onClick={() => setShowFindReplace(false)} data-tip="Close" aria-label="Close find and replace" className={cn(BARE_ICON_BUTTON, 'ml-auto')}>
            <Icon icon={X} size={16} />
          </button>
        </div>
      )}

      {/* Batch edit bar */}
      {selected.size > 0 && (
        <div className={BAR}>
          <span className="text-xs font-semibold text-fg tabular-nums">
            {selected.size} row{selected.size > 1 ? 's' : ''} selected
          </span>
          <Select<string>
            label="Column to set"
            value={batchCol}
            onChange={setBatchCol}
            options={columns.map(c => ({ value: c, label: c }))}
            className="max-w-[180px]"
          />
          <input
            value={batchVal}
            onChange={e => setBatchVal(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && applyBatch()}
            placeholder="New value"
            aria-label="New value"
            className={cn(TEXT_FIELD, 'w-36')}
          />
          <button type="button" onClick={applyBatch} className={ACCENT_BUTTON}>
            Set value
          </button>
          <button type="button" onClick={duplicateSelectedRows} className={BUTTON}>
            <Icon icon={Copy} size={16} /> Duplicate
          </button>
          <button type="button" onClick={hideSelectedRows} className={BUTTON}>
            <Icon icon={EyeOff} size={16} /> Hide
          </button>
          <button type="button" onClick={deleteSelectedRows} className={DANGER_BUTTON}>
            <Icon icon={Trash2} size={16} /> Delete
          </button>
          <button type="button" onClick={() => setSelected(new Set())} className={BUTTON}>
            Deselect
          </button>
        </div>
      )}

      {/* Conditional formatting bar */}
      {showCFPanel && (
        <div className={cn(BAR, 'flex-col items-stretch')}>
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-fg">Conditional formatting</span>
            <button type="button" onClick={addCFRule} className={cn(BUTTON, 'ml-auto')}>
              <Icon icon={Plus} size={16} /> Add rule
            </button>
          </div>
          {cfRules.length === 0 ? (
            <p className="text-xs font-medium text-fg-secondary">No rules yet</p>
          ) : (
            <div className="flex flex-col gap-2 max-h-48 overflow-y-auto">
              {cfRules.map((rule: CFRule, i: number) => (
                <div key={rule.id} className="flex items-center gap-3 flex-wrap">
                  <Select<string>
                    label="Column"
                    value={rule.col}
                    onChange={(v) => updateCFRule(i, 'col', v)}
                    options={columns.map((c: string) => ({ value: c, label: c }))}
                    className="max-w-[160px]"
                  />
                  <Select<string>
                    label="Condition"
                    value={rule.op}
                    onChange={(v) => updateCFRule(i, 'op', v)}
                    options={CF_OPS.map(op => ({ value: op.value, label: op.label }))}
                  />
                  {!['is_empty', 'is_not_empty'].includes(rule.op) && (
                    <input
                      value={rule.value}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateCFRule(i, 'value', e.target.value)}
                      placeholder="Value"
                      aria-label="Value"
                      className={cn(TEXT_FIELD, 'w-28')}
                    />
                  )}
                  {/* The user's highlight colours: content colours, Nova's swatches */}
                  <div className={SWATCH_ROW}>
                    {CF_COLORS.map(c => (
                      <button
                        key={c.label}
                        type="button"
                        data-tip={c.label}
                        aria-label={c.label}
                        aria-pressed={rule.color === c.cell}
                        onClick={() => updateCFRule(i, 'color', c.cell)}
                        className={swatchClass(rule.color === c.cell)}
                        style={{ background: swatchFill(c.swatch) }}
                      />
                    ))}
                  </div>
                  <button type="button" onClick={() => removeCFRule(i)} data-tip="Remove" aria-label="Remove rule" className={BARE_DANGER_ICON_BUTTON}>
                    <Icon icon={Trash2} size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Body: distinct values + table */}
      <div className="flex flex-1 min-h-0">

        {/* Distinct values: a side panel on the toolbar layer (Nova › Dense lists in a sidebar) */}
        <div className="w-52 shrink-0 flex flex-col bg-toolbar border-r border-line">
          <div className="shrink-0 p-2.5 flex flex-col gap-2">
            <span className="text-xs font-semibold text-fg">Distinct values</span>
            <Select<string>
              label="Column"
              value={distinctCol}
              onChange={setDistinctCol}
              placeholder="Choose a column"
              options={columns.map(c => ({ value: c, label: c }))}
            />
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-2.5">
            {!distinctCol ? (
              <EmptyState icon={Search} label="Choose a column to list its values" className="text-center" />
            ) : distinctLoading ? (
              // A count of a few milliseconds shows nothing (Nova › Dialogs › Waits)
              data.length > 20000 ? <Wait label="Counting values…" /> : null
            ) : (
              <>
                <div className="h-7 flex items-center justify-between gap-2 text-[10px] font-medium text-fg-secondary tabular-nums">
                  <span>{distinctValues.length} unique value{distinctValues.length !== 1 ? 's' : ''}</span>
                  {filterInputs[distinctCol] && (
                    <button
                      type="button"
                      onClick={() => setFilterInputs(p => ({ ...p, [distinctCol]: '' }))}
                      data-tip="Clear"
                      aria-label="Clear filter"
                      className={SMALL_BARE_BUTTON}
                    >
                      <Icon icon={X} size={14} />
                    </button>
                  )}
                </div>
                <div className="flex flex-col">
                  {distinctValues.slice(0, distinctPage * DISTINCT_PAGE).map(v => {
                    const picked = filterInputs[distinctCol] === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setFilterInputs(prev => ({ ...prev, [distinctCol]: prev[distinctCol] === v ? '' : v }))}
                        className={cn(
                          'h-7 px-2.5 shrink-0 flex items-center rounded-md text-left text-[11px] font-medium',
                          picked ? 'bg-accent text-on-accent' : 'text-fg-secondary hover:bg-toolbar-hover hover:text-fg',
                        )}
                      >
                        <span className={cn('truncate', v === '' && !picked && 'text-fg-tertiary')}>{v === '' ? '(empty)' : v}</span>
                      </button>
                    );
                  })}
                </div>
                {distinctValues.length > distinctPage * DISTINCT_PAGE && (
                  <button type="button" onClick={() => setDistinctPage(p => p + 1)} className={cn(BUTTON, 'w-full justify-center mt-2')}>
                    Show {Math.min(DISTINCT_PAGE, distinctValues.length - distinctPage * DISTINCT_PAGE)} more ({distinctValues.length - distinctPage * DISTINCT_PAGE} left)
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 min-w-0 flex flex-col">

          {/* Single scroll container */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-auto"
            onScroll={e => {
              setScrollTop((e.target as HTMLDivElement).scrollTop);
              // The floating editor is pinned to the viewport: save it rather than let it drift off its cell
              if (editCell) commitEdit();
              if (lastFill) setLastFill(null);
            }}
          >
            <table className="text-[11px] font-medium border-collapse" style={{ minWidth: 'max-content', width: '100%' }}>
              {/* Header (Nova › Dense lists and tables): toolbar layer, Meta rank, a line edge under it, stays put */}
              <thead className="sticky top-0 z-20">
                <tr className="bg-toolbar">
                  <th className="w-9 px-2.5 border-r border-line-subtle border-b border-b-line sticky left-0 z-20 bg-toolbar">
                    <input type="checkbox" checked={allFilteredSelected} onChange={toggleAll} aria-label="Select all rows" className="accent-accent" />
                  </th>
                  <th className="w-10 px-2.5 text-right text-[10px] font-medium text-fg-secondary border-r border-line-subtle border-b border-b-line sticky left-9 z-20 bg-toolbar">#</th>
                  {visibleColumns.map((col: string) => {
                    const w = colWidths[col] ?? 140;
                    const isFrozen = frozenCols.has(col);
                    const sortIdx = getSortKeyIndex(col);
                    const sortKey = sortIdx >= 0 ? sortKeys[sortIdx] : null;
                    return (
                      <th
                        key={col}
                        draggable={renamingCol !== col}
                        onDragStart={(e: React.DragEvent) => { dragColRef.current = col; e.dataTransfer.effectAllowed = 'move'; }}
                        onDragOver={(e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dragOverCol !== col) setDragOverCol(col); }}
                        onDragLeave={() => { if (dragOverCol === col) setDragOverCol(null); }}
                        onDrop={(e: React.DragEvent) => {
                          e.preventDefault();
                          setDragOverCol(null);
                          const from = dragColRef.current;
                          if (!from || from === col) return;
                          setColOrder(prev => {
                            const base = orderColumns(columns, prev);
                            const next = base.filter((c: string) => c !== from);
                            const toIdx = next.indexOf(col);
                            next.splice(toIdx, 0, from);
                            return next;
                          });
                          dragColRef.current = null;
                        }}
                        onDragEnd={() => { dragColRef.current = null; setDragOverCol(null); }}
                        style={{ width: w, minWidth: w, maxWidth: w, ...(isFrozen ? { position: 'sticky' as const, left: frozenLeftOffsets[col], zIndex: 21 } : {}) }}
                        className={cn(
                          'relative px-2.5 pb-2 text-left font-medium bg-toolbar border-r border-b border-r-line-subtle border-b-line last:border-r-0',
                          isFrozen && 'border-r-line',
                          dragOverCol === col && 'selection-ring',
                        )}
                      >
                        <div className="h-8 flex items-center gap-1">
                          {renamingCol === col ? (
                            <HeaderNameInput
                              initial={col}
                              onCommit={(value: string) => commitRename(col, value)}
                              onCancel={() => setRenamingCol(null)}
                            />
                          ) : (
                          <button
                            type="button"
                            onClick={e => handleHeaderClick(col, e.shiftKey)}
                            onDoubleClick={() => handleHeaderDoubleClick(col)}
                            aria-label={`${col}: sort, double-click to rename`}
                            className={cn(
                              'group flex items-center gap-1 flex-1 min-w-0 h-full text-left text-[10px] font-medium',
                              sortKey ? 'text-fg' : 'text-fg-secondary hover:text-fg',
                            )}
                          >
                            <span className="truncate">{col}</span>
                            <span className={cn('shrink-0 flex items-center gap-0.5', sortKey ? 'text-fg' : 'text-fg-tertiary group-hover:text-fg')}>
                              {sortKey
                                ? <>
                                    <Icon icon={sortKey.dir === 'asc' ? ArrowUp : ArrowDown} size={14} />
                                    {sortKeys.length > 1 && <span className="tabular-nums">{sortIdx + 1}</span>}
                                  </>
                                : <Icon icon={ArrowUpDown} size={14} />}
                            </span>
                          </button>
                          )}
                          <DropdownMenu open={colMenuCol === col} onOpenChange={(o) => setColMenuCol(o ? col : null)}>
                            <DropdownMenuTrigger asChild>
                              <button type="button" data-tip="Options" aria-label="Column options" className={cn(SMALL_BARE_BUTTON, 'relative group/on')}>
                                <Icon icon={MoreHorizontal} size={16} />
                                {colMenuCol === col && <OnStrip rounded="rounded-md" />}
                              </button>
                            </DropdownMenuTrigger>
                            {/* The rename box takes focus itself, so the trigger mustn't get it back */}
                            <DropdownMenuContent onCloseAutoFocus={(e) => e.preventDefault()}>
                              <DropdownMenuItem icon={Pencil} onSelect={() => setRenamingCol(col)}>Rename column</DropdownMenuItem>
                              <DropdownMenuItem icon={ArrowLeftToLine} onSelect={() => addColumn(col, 'left')}>Insert column left</DropdownMenuItem>
                              <DropdownMenuItem icon={ArrowRightToLine} onSelect={() => addColumn(col, 'right')}>Insert column right</DropdownMenuItem>
                              <DropdownMenuItem icon={ClipboardPaste} onSelect={() => setPasteDialogCol(col)}>Paste values…</DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem icon={isFrozen ? PinOff : Pin} onSelect={() => toggleFreezeColumn(col)}>
                                {isFrozen ? 'Unfreeze column' : 'Freeze column'}
                              </DropdownMenuItem>
                              <DropdownMenuItem icon={EyeOff} onSelect={() => hideColumn(col)}>Hide column</DropdownMenuItem>
                              <DropdownMenuItem icon={Copy} onSelect={() => duplicateColumn(col)}>Duplicate column</DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem icon={Trash2} danger onSelect={() => deleteColumn(col)}>Delete column</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                        <FilterCell
                          value={filterInputs[col] || ''}
                          onChange={(v: string) => setFilterInputs((prev: Record<string, string>) => ({ ...prev, [col]: v }))}
                          getOptions={() => Array.from<string>(new Set(data.map((r: Row) => String(r[col] ?? '')))).sort()}
                          active={!!(debouncedFilters[col])}
                        />
                        {/* Resize handle: only the resize pointer, no colour (Nova › Dense lists) */}
                        <div
                          onMouseDown={(e: React.MouseEvent) => startResize(col, e)}
                          className="absolute right-0 top-0 h-full w-1 cursor-col-resize"
                        />
                      </th>
                    );
                  })}
                  <th className="w-10 px-1 pt-1 align-top bg-toolbar border-b border-line">
                    <button
                      type="button"
                      onClick={() => addColumn(visibleColumns[visibleColumns.length - 1] ?? '', 'right')}
                      aria-label="Add column"
                      data-tip="Add column"
                      className={BARE_ICON_BUTTON}
                    >
                      <Icon icon={Plus} size={16} />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {padTop > 0 && <tr style={{ height: padTop }}><td colSpan={columns.length + 3} /></tr>}

                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length + 3}>
                      <EmptyState icon={Search} label="No rows match the filters" className="py-12" />
                    </td>
                  </tr>
                ) : visibleRows.map(({ idx, row }, vi) => {
                  const displayIdx = startIdx + vi;
                  const isModified = modifiedSet.has(idx);
                  const isSelected = selected.has(idx);
                  const lastCol = visibleColumns.length - 1;
                  return (
                    // Rows touch, split by line-subtle; the hover layer sits in each cell
                    <tr
                      key={idx}
                      data-pos={displayIdx}
                      style={wrapText ? undefined : { height: ROW_H }}
                      className="group/row border-b border-line-subtle"
                    >
                      <td
                        className="relative w-9 px-2.5 border-r border-line-subtle sticky left-0 z-10 bg-content"
                        style={isSelected ? rowRingStyle(true, false) : undefined}
                      >
                        <RowHover />
                        <input
                          type="checkbox"
                          checked={isSelected}
                          // React fires onChange from the click event, so Shift is readable here
                          onChange={e => handleRowCheck(idx, (e.nativeEvent as MouseEvent).shiftKey)}
                          onMouseDown={e => { if (e.shiftKey) e.preventDefault(); }}
                          aria-label={`Select row ${displayIdx + 1}`}
                          className="relative accent-accent"
                        />
                      </td>
                      <td
                        onClick={e => handleRowCheck(idx, e.shiftKey)}
                        onMouseDown={e => { if (e.shiftKey) e.preventDefault(); }}
                        aria-label={`Row ${displayIdx + 1}: click to select, Shift-click to select a range`}
                        className="relative w-10 px-2.5 text-right text-[10px] font-medium text-fg-secondary tabular-nums border-r border-line-subtle sticky left-9 z-10 bg-content"
                        style={isSelected ? rowRingStyle(false, false) : undefined}
                      >
                        <RowHover />
                        <span className="inline-flex items-center gap-1.5">
                          {/* A changed row: the unsaved dot, as on a tab */}
                          {isModified && <span aria-label="Changed" className="w-1.5 h-1.5 rounded-full bg-fg-secondary" />}
                          {displayIdx + 1}
                        </span>
                      </td>
                      {visibleColumns.map((col: string, ci: number) => {
                        const isActive = activeCell?.row === idx && activeCell?.col === col;
                        const isInFill = !!fillBounds && activeCell?.col === col && displayIdx >= fillBounds[0] && displayIdx <= fillBounds[1];
                        const cellModified = isModified && row[col] !== rawData[idx]?.[col];
                        const cfColor = !isSelected && cfRules.length > 0
                          ? cfRules.find((r: CFRule) => r.col === col && matchCFRule(String(row[col] ?? ''), r.op, r.value))?.color
                          : undefined;
                        const isFrozen = frozenCols.has(col);
                        const isFindMatch = findMatchSet.has(`${idx}:${col}`);
                        return (
                          <td
                            key={col}
                            data-col={col}
                            onMouseDown={e => { if (e.detail > 1) e.preventDefault(); }}
                            onClick={() => setActiveCell({ row: idx, col })}
                            onDoubleClick={e => startEdit({ row: idx, col }, e.currentTarget)}
                            style={{
                              width: colWidths[col] ?? 140, minWidth: colWidths[col] ?? 140, maxWidth: colWidths[col] ?? 140,
                              // The user's highlight colour (content)
                              backgroundColor: cfColor,
                              ...(isFrozen ? { position: 'sticky' as const, left: frozenLeftOffsets[col] } : {}),
                              ...(isSelected && !isActive ? rowRingStyle(false, ci === lastCol) : {}),
                            }}
                            className={cn(
                              'relative px-2.5 border-r border-line-subtle last:border-r-0',
                              wrapText ? 'py-1.5' : 'overflow-hidden',
                              isFrozen && 'z-10 bg-content border-r-line',
                              cellModified ? 'text-fg font-semibold' : 'text-fg',
                              isFindMatch && 'bg-find-match',
                              isInFill && !isActive && 'bg-accent/15',
                              isActive && 'selection-ring',
                            )}
                          >
                            <RowHover />
                            <span className={cn('relative', wrapText ? 'block whitespace-pre-wrap break-words' : 'truncate block')}>{String(row[col] ?? '')}</span>
                            {isActive && !editCell && (
                              <div
                                onMouseDown={e => startFill(e, displayIdx)}
                                data-testid="table-fill-handle"
                                aria-hidden="true"
                                className="absolute right-0 bottom-0 w-2 h-2 bg-accent border border-content cursor-crosshair"
                              />
                            )}
                          </td>
                        );
                      })}
                      <td className="relative w-10"><RowHover /></td>
                    </tr>
                  );
                })}

                {padBot > 0 && <tr style={{ height: padBot }}><td colSpan={columns.length + 3} /></tr>}
              </tbody>
              {/* Summary footer: inside the same table so it scrolls sideways with it; toolbar layer, Meta rank */}
              {showSummary && Object.keys(summaryData).length > 0 && (
                <tfoot className="sticky bottom-0 z-10">
                  <tr className="bg-toolbar text-[10px] font-medium text-fg-secondary tabular-nums">
                    <td className="w-9 px-2.5 py-1.5 border-t border-line border-r border-r-line-subtle sticky left-0 z-10 bg-toolbar" />
                    <td className="w-10 px-2.5 py-1.5 text-right border-t border-line border-r border-r-line-subtle sticky left-9 z-10 bg-toolbar">
                      <Icon icon={Sigma} size={14} className="ml-auto" label="Summary" />
                    </td>
                    {visibleColumns.map((col: string) => {
                      const s = summaryData[col];
                      const w = colWidths[col] ?? 140;
                      if (!s) return <td key={col} className="px-2.5 py-1.5 border-t border-line border-r border-r-line-subtle bg-toolbar" style={{ width: w, minWidth: w, maxWidth: w }} />;
                      return (
                        <td key={col} className="px-2.5 py-1.5 border-t border-line border-r border-r-line-subtle bg-toolbar" style={{ width: w, minWidth: w, maxWidth: w }}>
                          {s.isNumeric ? (
                            <span className="flex gap-2 truncate">
                              <span aria-label="Count" className="text-fg">{s.count}</span>
                              {s.sum !== null && <span aria-label="Sum">Σ {s.sum.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>}
                              {s.avg !== null && <span aria-label="Average">μ {s.avg.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>}
                            </span>
                          ) : (
                            <span aria-label="Count" className="text-fg">{s.count}</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="border-t border-line bg-toolbar" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* Status line: the toolbar layer, Meta rank, like the status bar */}
          <div className="shrink-0 h-7 px-2.5 pt-px flex items-center justify-between gap-6 bg-toolbar edge-t text-[10px] font-medium text-fg-secondary tabular-nums">
            <span className="min-w-0 truncate">
              Showing {filteredRows.length.toLocaleString()} of {data.length.toLocaleString()} rows
              {selected.size > 0 && `, ${selected.size.toLocaleString()} selected`}
            </span>
            <span className="min-w-0 flex items-center gap-6">
              {notice && (
                <span
                  role={notice.tone === 'error' ? 'alert' : 'status'}
                  className={cn('min-w-0 truncate', notice.tone === 'error' ? 'text-danger-text' : 'text-fg')}
                >
                  {notice.text}
                </span>
              )}
              {modifiedSet.size > 0 && (
                <span className="shrink-0">
                  {modifiedSet.size.toLocaleString()} changed row{modifiedSet.size > 1 ? 's' : ''}
                </span>
              )}
              {isDirty && <span className="shrink-0 text-fg-tertiary">Unsaved</span>}
            </span>
          </div>
        </div>
      </div>

      {editCell && editAnchor && (
        <TableLensCellEditor
          anchor={editAnchor}
          value={editVal}
          onChange={setEditVal}
          onCommit={commitEdit}
          onCancel={cancelEdit}
        />
      )}

      {lastFill && (
        <TableLensFillOptions
          anchor={lastFill.anchor}
          mode={lastFill.mode}
          onChange={switchFillMode}
          onClose={closeFillOptions}
        />
      )}

      {/* The value the drag will fill, next to the pointer: drawn as a tooltip */}
      {fillDrag && fillPreview !== null && createPortal(
        <div
          style={{ position: 'fixed', left: fillDrag.x + 14, top: fillDrag.y + 14 }}
          className="z-[1000] pointer-events-none max-w-[240px] truncate px-2 py-1 rounded-md bg-tooltip ring-1 ring-inset ring-tooltip-ring text-on-tooltip text-xs font-medium"
        >
          {fillPreview || <span className="italic">(empty)</span>}
        </div>,
        document.body
      )}

      {pasteDialogCol !== null && (
        <TableLensPasteDialog
          columns={visibleColumns}
          allColumns={columns}
          initialColumn={pasteDialogCol}
          selectedRowNumber={activePos >= 0 ? activePos + 1 : null}
          rowCount={sortedRows.length}
          onApply={applyPasteDialog}
          onClose={() => setPasteDialogCol(null)}
        />
      )}
    </div>
  );
};

export default TableLens;
