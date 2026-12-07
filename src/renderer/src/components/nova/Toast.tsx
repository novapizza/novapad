// NovaPad: copied from NovaGitX (src/renderer/components/nova, lib) on 2026-12-05.
import { useEffect, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, LoaderCircle, X } from 'lucide-react'
import { Icon } from './Icon'
import { useToast, type ToastKind } from '../../lib/toast'

/* Ported from Lumia's src/components/Toast.tsx on 2026-12-05 (Nova › Toasts). */

const ICONS = { success: CircleCheck, error: CircleAlert, warning: CircleAlert, info: Info, progress: LoaderCircle }

/** The toast's box: 32px tall like the buttons, rounded-lg, a line edge,
 *  12px medium text, a 14px icon; a reason on a second line. With an action
 *  (the update's Restart) the box is 40px. */
export function ToastBox({ kind, message, detail, action, onClose }: {
  kind: ToastKind
  message: ReactNode
  detail?: string
  action?: ReactNode
  onClose?: () => void
}) {
  const fill = kind === 'success' ? 'bg-success-subtle' : kind === 'error' ? 'bg-danger-subtle' : kind === 'warning' ? 'bg-warning-subtle' : 'bg-elevated'
  const iconColor = kind === 'success' ? 'text-success-text' : kind === 'error' ? 'text-danger-text' : kind === 'info' ? 'text-accent-text' : kind === 'warning' ? 'text-warning-text' : 'text-fg-secondary'
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={`${action ? 'min-h-10 pl-3 pr-2' : onClose ? 'min-h-8 pl-3 pr-[7px]' : 'min-h-8 px-3'} max-w-[420px] py-1.5 flex items-center gap-2 rounded-lg border border-line ${fill}`}
    >
      <Icon icon={ICONS[kind]} size={14} className={`${iconColor} ${kind === 'progress' ? 'animate-spin' : ''}`} />
      <div className="min-w-0">
        <p className="text-xs font-medium text-fg leading-4">{message}</p>
        {detail && <p className="mt-0.5 text-[11px] font-medium text-fg-secondary leading-4 break-words">{detail}</p>}
      </div>
      {(action || onClose) && (
        <div className={`flex items-center gap-1.5 ${action ? 'ml-1' : '-my-1'}`}>
          {action}
          {onClose && (
            <button type="button" onClick={onClose} className={TOAST_CLOSE} data-tip="Close" aria-label="Close">
              <Icon icon={X} size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** A toast's text button (the update's Restart): 24px, accent. */
export const TOAST_ACTION =
  'h-6 px-3 rounded-md bg-accent text-on-accent text-xs font-medium hover:bg-accent-hover'
/** A toast's X: bare, 24px, 14px icon. */
const TOAST_CLOSE =
  'w-6 h-6 inline-flex items-center justify-center rounded-md text-fg-secondary hover:text-fg'

/** Toasts, centred 8px under the top bar (53px). It clips at the bar's
 *  bottom edge, so a toast slides out from under it. `children` (the update
 *  toast) stack above the current one. */
export function ToastHost({ children }: { children?: ReactNode }) {
  const { shown: t, leaving } = useLeaving(useToast(), (t) => t.id)
  return (
    <div className="fixed top-[53px] inset-x-0 z-[80] pt-2 pb-3 overflow-hidden flex flex-col items-center gap-2 pointer-events-none">
      {children}
      {t && (
        <ToastSlot key={t.id} leaving={leaving}>
          <ToastBox kind={t.kind} message={t.message} detail={t.detail} action={t.action} onClose={t.onClose} />
        </ToastSlot>
      )}
    </div>
  )
}

export function ToastSlot({ children, leaving }: { children: ReactNode; leaving?: boolean }) {
  return <div className={leaving ? 'toast-out pointer-events-none' : 'toast-in pointer-events-auto'}>{children}</div>
}

/** `.toast-out` in index.css, none under reduced motion. */
const exitMs = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300)

/** Keeps the last toast on screen while it fades out; a new one replaces
 *  the shown one at once, without an exit. */
export function useLeaving<T>(value: T | null, keyOf: (v: T) => string | number): { shown: T | null; leaving: boolean } {
  const [state, setState] = useState<{ shown: T | null; leaving: boolean }>({ shown: value, leaving: false })
  const key = value ? keyOf(value) : null
  useEffect(() => {
    if (value) { setState({ shown: value, leaving: false }); return }
    setState((s) => (s.shown ? { shown: s.shown, leaving: true } : s))
    const t = setTimeout(() => setState({ shown: null, leaving: false }), exitMs())
    return () => clearTimeout(t)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return value ? { shown: value, leaving: false } : state
}
