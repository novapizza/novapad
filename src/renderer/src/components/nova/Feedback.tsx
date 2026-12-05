// NovaPad: copied from NovaGitX on 2026-12-05.
import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, LoaderCircle } from 'lucide-react'
import { Icon, type IconComponent } from './Icon'

/** A message inside a dialog or panel, drawn like a toast of its kind
 *  (Nova › Dialogs › Messages inside): rounded-lg, line edge, px-3 py-2, the
 *  kind's pale fill, a 14px icon centred however many lines, the reason on a
 *  second line. */
export function MessageBox({ kind, title, detail, className = '' }: {
  kind: 'error' | 'warning' | 'success' | 'info'
  title: ReactNode
  detail?: ReactNode
  className?: string
}) {
  const fill = kind === 'error' ? 'bg-danger-subtle' : kind === 'warning' ? 'bg-warning-subtle' : kind === 'success' ? 'bg-success-subtle' : 'bg-elevated'
  const icon = kind === 'error' ? 'text-danger-text' : kind === 'warning' ? 'text-warning-text' : kind === 'success' ? 'text-success-text' : 'text-accent-text'
  const Svg = kind === 'success' ? CircleCheck : kind === 'info' ? Info : CircleAlert
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`flex items-center gap-2 rounded-lg border border-line px-3 py-2 ${fill} ${className}`}>
      <Icon icon={Svg} size={14} className={icon} />
      <div className="min-w-0">
        <p className="text-xs font-medium text-fg leading-4 break-words">{title}</p>
        {detail && <p className="mt-0.5 text-[11px] font-medium text-fg-secondary leading-4 break-words select-text">{detail}</p>}
      </div>
    </div>
  )
}

/** A wait: the grey 16px spinner with a label ("Loading remotes…"),
 *  centred in the area it will fill (Nova › Dialogs › Waits). */
export function Wait({ label, className = '' }: { label: string; className?: string }) {
  return (
    <div className={`flex items-center justify-center gap-2 py-6 text-xs font-medium text-fg-secondary ${className}`}>
      <Icon icon={LoaderCircle} size={16} className="animate-spin" />
      {label}
    </div>
  )
}

/** An empty state (Nova › Cards, lists and empty states): a bare 24px icon
 *  in fg-tertiary, 8px above the message at the Caption rank. */
export function EmptyState({ icon, label, className = '' }: { icon: IconComponent; label: string; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-2 py-6 text-xs font-medium text-fg-secondary ${className}`}>
      <Icon icon={icon} size={24} className="text-fg-tertiary" />
      {label}
    </div>
  )
}
