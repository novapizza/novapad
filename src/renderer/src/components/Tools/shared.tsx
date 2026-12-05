import React, { useCallback } from 'react'
import { Copy } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { Icon } from '../nova/Icon'
import { Segmented } from '../nova/Segmented'
import { ICON_BUTTON, TEXT_AREA, TEXT_FIELD } from '../nova/button-classes'

/* The Tools dialog's parts (design/STYLEGUIDE.md › Dialogs › Tools): fields
   are Nova's text fields, options a segmented control, results read-only
   fields with a Copy ICON_BUTTON. Values the user types or a tool computes
   (hashes, tokens, code) use the editor font; labels stay Manrope. */

/** Copy a value and say so in a toast ("Hash copied", Nova › Words). */
export function useCopy(): { copy: (text: string, toastLabel?: string) => void } {
  const copy = useCallback((text: string, toastLabel?: string) => {
    if (!text) return
    void navigator.clipboard.writeText(text).then(
      () => useUIStore.getState().addToast(toastLabel ? `${toastLabel} copied` : 'Copied', 'success'),
      (err: unknown) =>
        useUIStore.getState().addToast("Couldn't copy", 'error', { detail: err instanceof Error ? err.message : String(err) })
    )
  }, [])
  return { copy }
}

/** The Copy ICON_BUTTON beside a result. */
export function CopyButton({
  value,
  copy,
  label = 'Copy',
  toastLabel
}: {
  value: string
  copy: (text: string, toastLabel?: string) => void
  /** What it copies, for assistive tech ("Copy hash"). */
  label?: string
  toastLabel?: string
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={() => copy(value, toastLabel)}
      disabled={!value}
      className={ICON_BUTTON}
      data-tip="Copy"
      aria-label={label}
    >
      <Icon icon={Copy} size={16} />
    </button>
  )
}

/** A block in a tool: its caption (Caption rank) with optional controls at
 *  the right, then its fields. */
export function ToolSection({ caption, children, right }: { caption: string; children: React.ReactNode; right?: React.ReactNode }): React.ReactElement {
  return (
    <section className="space-y-2">
      <div className="min-h-8 flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-fg-secondary">{caption}</span>
        {right && <div className="flex items-center gap-3">{right}</div>}
      </div>
      {children}
    </section>
  )
}

/** A labelled read-only result field with its Copy button. */
export function OutputField({
  label,
  value,
  mono = true,
  copy
}: {
  label: string
  value: string
  mono?: boolean
  copy: (text: string, toastLabel?: string) => void
}): React.ReactElement {
  return (
    <div className="flex items-center gap-3">
      <span className="w-16 shrink-0 text-xs font-medium text-fg-secondary">{label}</span>
      <input
        readOnly
        value={value}
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        className={`${TEXT_FIELD} flex-1 min-w-0 ${mono ? 'font-mono' : ''}`}
      />
      <CopyButton value={value} copy={copy} label={`Copy ${label}`} toastLabel={label} />
    </div>
  )
}

/** One choice of a few: Nova's segmented control. `desc` becomes the
 *  option's tooltip. */
export function SegGroup<T extends string>({
  options,
  value,
  onChange
}: {
  options: { id: T; label: string; desc?: string }[]
  value: T
  onChange: (v: T) => void
}): React.ReactElement {
  return (
    <div className="flex">
      <Segmented
        value={value}
        onChange={onChange}
        options={options.map((o) => ({ key: o.id, label: o.label, tip: o.desc }))}
      />
    </div>
  )
}

/** A multi-line field for the tool's input (the user's text: editor font). */
export function ToolTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>): React.ReactElement {
  const { className, ...rest } = props
  return <textarea spellCheck={false} {...rest} className={`${TEXT_AREA} w-full font-mono ${className ?? ''}`} />
}

/** A read-only multi-line result, copied with the Copy button in its
 *  section's header. */
export function OutputBlock({ value, placeholder, rows = 6, label = 'Output' }: { value: string; placeholder?: string; rows?: number; label?: string }): React.ReactElement {
  return (
    <textarea
      readOnly
      value={value}
      rows={rows}
      aria-label={label}
      placeholder={placeholder ?? 'Output shows here'}
      spellCheck={false}
      className={`${TEXT_AREA} w-full font-mono`}
    />
  )
}

/** A number field: Nova's text field, 64px wide. */
export function NumberField({
  value,
  onChange,
  min,
  max,
  label,
  className = ''
}: {
  value: number
  onChange: (n: number) => void
  min?: number
  max?: number
  label: string
  className?: string
}): React.ReactElement {
  return (
    <input
      type="number"
      min={min}
      max={max}
      value={value}
      aria-label={label}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`${TEXT_FIELD} w-16 tabular-nums ${className}`}
    />
  )
}
