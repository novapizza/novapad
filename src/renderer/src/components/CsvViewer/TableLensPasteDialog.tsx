import React, { useMemo, useState } from 'react';

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { ACCENT_BUTTON, BUTTON, TEXT_AREA, TEXT_FIELD } from '../nova/button-classes';
import { Group, Row, Select, Toggle } from '../nova/SettingsRows';
import { Segmented } from '../nova/Segmented';

import { nextColumnName, validateColumnName } from '../../utils/tableLensColumns';
import { parseClipboardGrid } from '../../utils/tableLensPaste';

const NEW_COLUMN = '\0__new__';

export interface PasteDialogResult {
  text: string;
  /** Target column, or null to create `newColumnName` */
  column: string | null;
  newColumnName: string;
  start: 'top' | 'selected';
  addRows: boolean;
}

interface TableLensPasteDialogProps {
  /** Visible columns in display order */
  columns: string[];
  /** Every column name, for validating a new column's name */
  allColumns: string[];
  initialColumn: string;
  /** 1-based on-screen row of the selected cell, if a cell is selected */
  selectedRowNumber: number | null;
  /** Rows currently on screen (after filters) */
  rowCount: number;
  onApply: (result: PasteDialogResult) => void;
  onClose: () => void;
}

function describePlan(lines: number, available: number, addRows: boolean) {
  const update = Math.min(lines, Math.max(0, available));
  const add = addRows ? lines - update : 0;
  return { update, add, skipped: lines - update - add };
}

/** Paste a list (one value per line, or tab-separated columns) into a column, optionally adding rows */
export default function TableLensPasteDialog({
  columns,
  allColumns,
  initialColumn,
  selectedRowNumber,
  rowCount,
  onApply,
  onClose,
}: TableLensPasteDialogProps) {
  const [text, setText] = useState('');
  const [column, setColumn] = useState(initialColumn || columns[0] || NEW_COLUMN);
  const [newName, setNewName] = useState(() => nextColumnName(allColumns));
  const [start, setStart] = useState<'top' | 'selected'>(selectedRowNumber ? 'selected' : 'top');
  const [addRows, setAddRows] = useState(true);

  const grid = useMemo(() => parseClipboardGrid(text), [text]);
  const width = grid.reduce((max, line) => Math.max(max, line.length), 0);
  const isNew = column === NEW_COLUMN;
  const nameError = isNew ? validateColumnName(newName, allColumns) : null;
  const startPos = start === 'selected' && selectedRowNumber ? selectedRowNumber - 1 : 0;
  const plan = describePlan(grid.length, rowCount - startPos, addRows);
  const canApply = grid.length > 0 && !nameError;

  const apply = () => {
    if (!canApply) return;
    onApply({ text, column: isNew ? null : column, newColumnName: newName.trim(), start, addRows });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Keep table shortcuts (undo, grid navigation) out of the dialog
    e.stopPropagation();
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) apply();
  };

  // Nova's dialog (components/ui/dialog.tsx): title, body, the options as
  // rows, then Cancel and the main action at the bottom right. Esc cancels.
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent onKeyDown={handleKeyDown} className="max-w-[min(36rem,calc(100vw-32px))]">
        <DialogHeader>
          <DialogTitle>Paste values</DialogTitle>
          <DialogDescription>
            One value per line. Tab-separated values fill the columns to the right, in the current sort and filter.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 min-h-0 overflow-y-auto">
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Values to paste"
            placeholder="Paste or type values"
            spellCheck={false}
            className={`${TEXT_AREA} w-full h-48 font-mono`}
          />

          <Group>
            <Row label="Paste into">
              <Select<string>
                label="Column"
                value={column}
                onChange={setColumn}
                options={[...columns.map((c) => ({ value: c, label: c })), { value: NEW_COLUMN, label: 'New column' }]}
                className="max-w-[200px]"
              />
            </Row>
            {isNew && (
              <Row label="Name the new column">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  aria-label="New column name"
                  aria-invalid={!!nameError}
                  spellCheck={false}
                  className={`${TEXT_FIELD} w-[200px]`}
                />
              </Row>
            )}
            <Row label="Start at">
              <Segmented<'top' | 'selected'>
                value={start}
                onChange={setStart}
                options={[
                  { key: 'top', label: 'First row' },
                  {
                    key: 'selected',
                    label: selectedRowNumber ? `Row ${selectedRowNumber}` : 'Selected row',
                    tip: selectedRowNumber ? undefined : 'Select a cell first',
                    disabled: !selectedRowNumber,
                  },
                ]}
              />
            </Row>
            <Row label="Add rows" description="Adds rows when the list is longer than the table.">
              <Toggle checked={addRows} onChange={setAddRows} label="Add rows" />
            </Row>
          </Group>

          <p aria-live="polite" className="text-xs text-fg-secondary">
            {nameError ? (
              <span className="text-danger-text">{nameError}</span>
            ) : grid.length === 0 ? (
              'Nothing to paste yet.'
            ) : (
              <>
                {grid.length.toLocaleString()} line{grid.length > 1 ? 's' : ''}
                {width > 1 && ` in ${width} columns`}: updates{' '}
                <span className="font-medium text-fg">{plan.update.toLocaleString()}</span> row
                {plan.update === 1 ? '' : 's'}
                {plan.add > 0 && (
                  <>
                    , adds <span className="font-medium text-fg">{plan.add.toLocaleString()}</span>
                  </>
                )}
                {plan.skipped > 0 && (
                  <span className="text-warning-text">
                    , {plan.skipped.toLocaleString()} won't fit
                  </span>
                )}
              </>
            )}
          </p>
        </div>

        <DialogFooter>
          <button type="button" onClick={onClose} className={BUTTON}>
            Cancel
          </button>
          <button type="button" onClick={apply} disabled={!canApply} className={ACCENT_BUTTON}>
            {grid.length > 0 ? `Paste ${grid.length.toLocaleString()} line${grid.length > 1 ? 's' : ''}` : 'Paste'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
