// NovaPad: copied from NovaGitX (src/renderer/components/nova, lib) on 2026-12-05.
import { useSyncExternalStore, type ReactNode } from 'react'

/* One toast at a time (Nova › Toasts), ported from Lumia's src/lib/toast.ts
   on 2026-12-05. `toast()` replaces whatever is showing; <ToastHost>
   (components/nova/Toast.tsx, in App) draws it.

   Text (Nova › Words › Toast text): the outcome in the past tense, no
   closing period. Failures start "Couldn't", the raw error on the second
   line (`detail`), never in the message. A wait ends in "…". No em dashes,
   no "successfully". */

/** `info`: news, not the result of something the user did (the update).
 *  `warning`: not as asked, nothing broke. `progress`: a wait. */
export type ToastKind = 'success' | 'error' | 'progress' | 'info' | 'warning'

export interface ToastData {
  id: number
  kind: ToastKind
  message: string
  detail?: string
  /** A text button at the right (the update toast's Restart). */
  action?: ReactNode
  /** The X at the right and what it does. */
  onClose?: () => void
}

/** How long a toast offering Undo stays: long enough to reach the button,
 *  then it goes on its own (an action toast without a duration stays). */
export const UNDO_TOAST_MS = 6000

let current: ToastData | null = null
let nextId = 1
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Error text as it arrives from IPC: drop Electron's "Error invoking remote
 *  method '…': Error: " wrapper so only the reason is left. */
export function cleanError(err: unknown): string | undefined {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : undefined
  if (!raw) return undefined
  return raw.replace(/^Error invoking remote method '[^']*': /, '').replace(/^(\w*Error): /, '').trim() || undefined
}

export function toast(
  message: string,
  opts: { kind?: ToastKind; detail?: unknown; duration?: number; action?: ReactNode; onClose?: () => void } = {},
): number {
  const kind = opts.kind ?? 'success'
  const detail = cleanError(opts.detail)
  current = {
    id: nextId++,
    kind,
    message,
    detail: detail && detail !== message ? detail : undefined,
    action: opts.action,
    onClose: opts.onClose,
  }
  if (timer) clearTimeout(timer)
  timer = null
  // Nova › Toasts › Timing: a result 2.5s, an error with a reason 4s, a wait
  // until its result replaces it, a toast with an action until closed.
  const ms = opts.duration ?? (kind === 'progress' || opts.action ? 0 : current.detail ? 4000 : 2500)
  if (ms > 0 && Number.isFinite(ms)) timer = setTimeout(dismissToast, ms)
  emit()
  return current.id
}

/** A failure: "Couldn't …", the reason on the second line. */
export function toastError(message: string, reason?: unknown): void {
  toast(message, { kind: 'error', detail: reason })
}

export function dismissToast(): void {
  if (timer) clearTimeout(timer)
  timer = null
  if (!current) return
  current = null
  emit()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export function useToast(): ToastData | null {
  return useSyncExternalStore(subscribe, () => current)
}
