import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, RotateCcw } from 'lucide-react'
import { Group, Row, Toggle } from '../nova/SettingsRows'
import { Icon } from '../nova/Icon'
import { BUTTON, ICON_BUTTON, TEXT_FIELD } from '../nova/button-classes'

/* Small parts the Settings sections share (Nova › Settings). */

/** A row's control area: Reset (when changed) left of the control, gap-3. */
export function Controls({ children }: { children: ReactNode }) {
  return <div className="flex items-center gap-3 flex-shrink-0">{children}</div>
}

/** The reset a row gets once it differs from its default: a framed icon
 *  button with the rotate-back icon, as Lumia's Settings have it (Lumia's
 *  `restart_alt` is Lucide's RotateCcw; Jasper, 2026-12-05). */
export function ResetButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className={ICON_BUTTON} data-tip="Reset" aria-label={`Reset ${label} to default`}>
      <Icon icon={RotateCcw} size={16} />
    </button>
  )
}

/** A toggle row with its Reset. */
export function ToggleRow({ label, description, checked, onChange, def, testId }: {
  label: string
  description?: ReactNode
  checked: boolean
  onChange: (v: boolean) => void
  /** The default, for Reset. */
  def: boolean
  testId?: string
}) {
  return (
    <Row label={label} description={description}>
      <Controls>
        {checked !== def && <ResetButton label={label} onClick={() => onChange(def)} />}
        <span className="inline-flex" data-testid={testId}>
          <Toggle label={label} checked={checked} onChange={onChange} />
        </span>
      </Controls>
    </Row>
  )
}

/** A number field: Nova's text field 64px wide, tabular-nums, the unit after
 *  it at the Meta rank. Typing is free; Enter or leaving the field commits
 *  the number, held inside min..max. */
export function NumberField({ value, onCommit, min, max, unit, label, step, integer = true }: {
  value: number
  /** Whole numbers only (default); a plugin's field may take fractions. */
  integer?: boolean
  onCommit: (v: number) => void
  min: number
  max: number
  unit?: string
  label: string
  step?: number
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = () => {
    const n = Number.parseFloat(draft)
    if (!Number.isFinite(n)) { setDraft(String(value)); return }
    const next = Math.min(max, Math.max(min, integer ? Math.round(n) : n))
    setDraft(String(next))
    if (next !== value) onCommit(next)
  }
  return (
    <div className="flex items-center gap-1.5 flex-shrink-0">
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        aria-label={label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          else if (e.key === 'Escape') { setDraft(String(value)); e.currentTarget.blur() }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const n = Math.min(max, Math.max(min, (Number.parseFloat(draft) || value) + (e.key === 'ArrowUp' ? 1 : -1) * (step ?? 1)))
            setDraft(String(n))
            onCommit(n)
          }
        }}
        className={`${TEXT_FIELD} w-16 tabular-nums`}
      />
      {unit && <span className="text-[10px] font-medium text-fg-secondary">{unit}</span>}
    </div>
  )
}

/** A fold's caption (Nova › Settings › Folds): a button at the Control rank
 *  with a 14px chevron, right closed, down open, gap-1. */
export function FoldCaption({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={`${open ? 'mb-1.5 ' : ''}px-1 flex items-center gap-1 text-xs font-medium text-fg-secondary hover:text-fg tabular-nums`}
    >
      <Icon icon={open ? ChevronDown : ChevronRight} size={14} />
      {children}
    </button>
  )
}

/** A captioned group whose caption folds it (Lumia's CollapsibleGroup).
 *  Starts folded on every visit; not remembered. */
export function FoldGroup({ title, children, defaultOpen = false }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div>
      <FoldCaption open={open} onToggle={() => setOpen((o) => !o)}>{title}</FoldCaption>
      {open && <Group>{children}</Group>}
    </div>
  )
}

/** Key caps (Nova › Keyboard and focus): min-w-8 h-8 px-2 rounded-lg,
 *  elevated with a line edge, 12px medium, tabular-nums, 4px apart. */
export const KEY_CAP =
  'min-w-8 h-8 px-2 inline-flex items-center justify-center rounded-lg bg-elevated border border-line text-xs font-medium tabular-nums'

/** The new-things dot (Nova › Buttons and controls): 6px accent. */
export function NewDot({ className = '' }: { className?: string }) {
  return <span className={`w-1.5 h-1.5 rounded-full bg-accent pointer-events-none ${className}`} />
}
