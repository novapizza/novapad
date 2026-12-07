import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { Check, Copy, ListOrdered } from 'lucide-react';

import { Icon } from '../nova/Icon';
import { MENU_BOX, MENU_ROW } from '../nova/button-classes';
import { CALLOUT_GAP, CalloutArrow } from '../nova/CalloutArrow';

import type { FillMode } from '../../utils/tableLensFill';

interface TableLensFillOptionsProps {
  /** Viewport rect of the last filled cell: the menu opens just below it */
  anchor: DOMRect;
  mode: FillMode;
  onChange: (mode: FillMode) => void;
  onClose: () => void;
}

const MENU_W = 180;
/** Two 28px rows plus the box's 4px padding */
const MENU_H = 2 * 28 + 8;
const MARGIN = 8;

const OPTIONS: { mode: FillMode; label: string; icon: typeof Copy }[] = [
  { mode: 'copy', label: 'Copy cells', icon: Copy },
  { mode: 'series', label: 'Fill series', icon: ListOrdered },
];

/** Excel-style "Auto Fill Options": switch a just-applied fill between copying and continuing a series */
export default function TableLensFillOptions({ anchor, mode, onChange, onClose }: TableLensFillOptionsProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  // A menu callout (Nova › Callouts and menus): 12px from the cell, its
  // triangle pointing at the cell, flipped above when there's no room below.
  const left = Math.max(MARGIN, Math.min(anchor.left + anchor.width / 2 - MENU_W / 2, window.innerWidth - MENU_W - MARGIN));
  const fitsBelow = anchor.bottom + CALLOUT_GAP + MENU_H + MARGIN < window.innerHeight;
  const top = fitsBelow ? anchor.bottom + CALLOUT_GAP : anchor.top - CALLOUT_GAP - MENU_H;
  const centre = Math.max(16, Math.min(MENU_W - 16, anchor.left + anchor.width / 2 - left));

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label="Auto fill options"
      style={{ position: 'fixed', left, top, width: MENU_W }}
      className={MENU_BOX}
    >
      {OPTIONS.map(({ mode: m, label, icon }) => (
        <button
          key={m}
          type="button"
          role="menuitemradio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          className={MENU_ROW}
        >
          <Icon icon={icon} size={16} />
          {label}
          {mode === m && <Icon icon={Check} size={16} className="ml-auto" />}
        </button>
      ))}
      <CalloutArrow side={fitsBelow ? 'top' : 'bottom'} centre={centre} />
    </div>,
    document.body
  );
}
