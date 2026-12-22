import React from 'react'
import { ArrowUp, ChevronDown, Square } from 'lucide-react'
import { Icon, type IconComponent } from '../nova/Icon'

/** The prompt box's pieces, shared by Agent and Chat (design/STYLEGUIDE.md › Side panels). */

/** The bare text area inside a ComposerBox: two lines, then it grows with its text. */
export const COMPOSER_INPUT =
  'block w-full px-3 pt-2.5 pb-1.5 min-h-[52px] max-h-[200px] [field-sizing:content] resize-none bg-transparent text-xs font-medium text-fg placeholder:text-fg-tertiary outline-none focus-visible:outline-none disabled:text-fg-disabled'

/** One framed box around the text and its controls; the edge turns accent while typing. */
export function ComposerBox({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <div className="relative rounded-lg bg-elevated border border-line has-[textarea:focus]:border-accent">
      {children}
    </div>
  )
}

/** The controls under the text: one line, or two when the panel is too narrow to read their labels. */
export function ComposerBar({ children }: { children: React.ReactNode }): React.ReactElement {
  return <div className="flex flex-wrap items-center gap-1 min-w-0 px-1.5 pb-1.5">{children}</div>
}

/** A small framed select, as wide as what is picked. */
export function BarSelect<V extends string>({ value, onChange, options, label, tip, icon, tone = 'plain', disabled, testId }: {
  value: V
  onChange: (next: V) => void
  options: { value: V; label: string }[]
  label: string
  tip?: string
  icon?: IconComponent
  tone?: 'plain' | 'warning'
  disabled?: boolean
  testId?: string
}): React.ReactElement {
  const color = tone === 'warning' ? 'text-warning-text border-warning-line' : 'text-fg border-line'
  return (
    <div
      className={`relative min-w-0 flex items-center rounded-md border ${disabled ? 'text-fg-disabled border-line' : `${color} hover:bg-elevated-hover`}`}
      data-tip={tip}
      data-testid={testId}
    >
      {icon && <Icon icon={icon} size={14} className="absolute left-1.5 pointer-events-none" />}
      <select
        value={value}
        aria-label={label}
        disabled={disabled}
        onChange={(e) => {
          const picked = options.find((o) => o.value === e.target.value)
          if (picked) onChange(picked.value)
        }}
        className={`appearance-none [field-sizing:content] min-w-0 max-w-full h-[26px] pr-5 rounded-md bg-transparent text-ellipsis text-[11px] font-medium text-inherit ${icon ? 'pl-6' : 'pl-1.5'}`}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Icon icon={ChevronDown} size={12} className="absolute right-1.5 pointer-events-none" />
    </div>
  )
}

/** An icon button as tall as the selects beside it. */
export function BarButton({ icon, onClick, label, tip, disabled, testId }: {
  icon: IconComponent
  onClick: () => void
  label: string
  tip: string
  disabled?: boolean
  testId: string
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="w-7 h-7 shrink-0 inline-flex items-center justify-center rounded-md border border-line text-fg enabled:hover:bg-elevated-hover disabled:text-fg-disabled"
      data-tip={tip}
      aria-label={label}
      data-testid={testId}
    >
      <Icon icon={icon} size={14} />
    </button>
  )
}

const ROUND_BUTTON = 'w-7 h-7 inline-flex items-center justify-center rounded-md border flex-shrink-0'

export function SendButton({ disabled, onClick, testId }: { disabled: boolean; onClick: () => void; testId: string }): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`${ROUND_BUTTON} enabled:bg-accent enabled:border-accent enabled:text-on-accent enabled:hover:bg-accent-hover disabled:border-line disabled:text-fg-disabled`}
      data-tip="Send (Enter)"
      aria-label="Send"
      data-testid={testId}
    >
      <Icon icon={ArrowUp} size={16} />
    </button>
  )
}

export function StopButton({ onClick, label, tip, testId }: { onClick: () => void; label: string; tip: string; testId: string }): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${ROUND_BUTTON} border-line-strong text-fg hover:bg-elevated-hover`}
      data-tip={tip}
      aria-label={label}
      data-testid={testId}
    >
      <Icon icon={Square} size={12} className="fill-current" />
    </button>
  )
}
