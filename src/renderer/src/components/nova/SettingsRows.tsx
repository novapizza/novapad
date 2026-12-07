// NovaPad: copied from NovaGitX on 2026-12-05.
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Icon } from './Icon'

/* Nova › Settings: a group of rows, a row, a framed select, the toggle.
   Ported from Lumia's src/components/SettingsRows.tsx on 2026-12-05. */

/** One block of rows on the toolbar layer: rounded-lg, line edge, rows
 *  split by line-subtle. A title is a caption above it (Caption rank). */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const rows = <div className="rounded-lg bg-toolbar border border-line divide-y divide-line-subtle">{children}</div>
  if (!title) return rows
  return (
    <div>
      <p className="mb-1.5 px-1 text-xs font-medium text-fg-secondary">{title}</p>
      {rows}
    </div>
  )
}

/** A setting: label (Item rank) and description (Meta rank) left, its
 *  control right. Labels start with a verb. */
export function Row({ label, description, children }: { label: ReactNode; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="min-h-[50px] px-3 py-2.5 flex items-center justify-between gap-6">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold text-fg">{label}</p>
        {description && <div className="mt-1 mb-0.5 text-[10px] font-medium text-fg-secondary">{description}</div>}
      </div>
      {children}
    </div>
  )
}

/** A native select drawn as a framed button with a chevron. */
export function Select<V extends string | number>({ value, onChange, options, label, placeholder, className = '' }: {
  value: V | ''
  onChange: (next: V) => void
  options: { value: V; label: string }[]
  label: string
  placeholder?: string
  className?: string
}) {
  return (
    <div className={`group/sel relative flex-shrink-0 ${className}`}>
      <select
        value={value}
        aria-label={label}
        onChange={(e) => {
          const picked = options.find((o) => String(o.value) === e.target.value)
          if (picked) onChange(picked.value)
        }}
        className="appearance-none w-full h-8 pl-2.5 pr-7 rounded-lg bg-elevated border border-line text-xs font-medium text-fg-secondary hover:bg-elevated-hover hover:text-fg"
      >
        {placeholder !== undefined && <option value="" disabled hidden>{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Icon icon={ChevronDown} size={16} className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-secondary group-hover/sel:text-fg pointer-events-none" />
    </div>
  )
}

/** On / off switch. Off: elevated track, grey knob; on: accent track, white
 *  knob. The knob slides 160ms (Nova › Motion). */
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`group/tog relative w-[30px] h-[18px] rounded-full border border-line-strong bg-clip-padding flex-shrink-0 ${
        checked ? 'bg-accent enabled:hover:bg-accent-hover' : 'bg-elevated enabled:hover:bg-elevated-hover'
      }`}
    >
      <span
        className={`absolute top-[2px] w-3 h-3 rounded-full transition-[left] duration-[160ms] ease-out motion-reduce:transition-none ${
          checked ? 'left-[14px] bg-on-accent' : 'left-[2px] bg-[var(--toggle-knob-off)] group-hover/tog:bg-[var(--toggle-knob-off-hover)]'
        }`}
      />
    </button>
  )
}
