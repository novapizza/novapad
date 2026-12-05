import { useEffect } from 'react'
import { useUpdateStore } from '../store/updateStore'
import { useUIStore } from '../store/uiStore'
import { ToastBox, ToastSlot, TOAST_ACTION, useLeaving } from '../components/nova/Toast'

/**
 * Feeds store/updateStore from main's update:* events (Nova › Updates and
 * release notes). Settings › About shows the state; the toasts are few:
 *  - no "checking" and no "latest version" toasts (About says so);
 *  - a check the user asked for that fails: "Couldn't check for updates"
 *    with the reason;
 *  - an Update that fails: "Couldn't download update" with the reason;
 *  - a finished download: <UpdateToast />, "New update downloaded" with
 *    Restart, until closed.
 */
export function useUpdateEvents(): void {
  useEffect(() => {
    const store = useUpdateStore
    void window.api.update.capable().then((c) => store.getState().setCapable(c)).catch(() => {})

    const unsubs = [
      window.api.on('update:checking', () => {
        const s = store.getState()
        if (s.status === 'downloading' || s.status === 'downloaded') return
        s.setStatus('checking')
        s.setError(null)
      }),

      window.api.on('update:available', (...args) => {
        const { version, downloading } = (args[0] ?? {}) as { version?: string; downloading?: boolean }
        const s = store.getState()
        if (s.status === 'downloaded') return
        s.setVersion(version ?? null)
        // With Auto-update NovaPad on, main downloads it at once.
        s.setStatus(downloading ? 'downloading' : 'available')
      }),

      window.api.on('update:not-available', () => {
        const s = store.getState()
        if (s.status === 'downloading' || s.status === 'downloaded') return
        s.setStatus('latest')
      }),

      window.api.on('update:downloading', (...args) => {
        const { percent } = (args[0] ?? {}) as { percent?: number }
        const s = store.getState()
        if (s.status !== 'downloading') s.setStatus('downloading')
        if (typeof percent === 'number') s.setProgress(percent)
      }),

      window.api.on('update:downloaded', (...args) => {
        const { version } = (args[0] ?? {}) as { version?: string }
        const s = store.getState()
        s.setVersion(version ?? s.version)
        s.setStatus('downloaded')
      }),

      window.api.on('update:error', (...args) => {
        const { message, manual, download } = (args[0] ?? {}) as { message?: string; manual?: boolean; download?: boolean }
        console.warn('[update] error', { message, manual, download })
        const s = store.getState()
        s.setError(message ?? null)
        if (download || s.status === 'downloading') {
          // The found version stays offered, so Update can try again.
          s.setStatus(s.version ? 'available' : 'error')
          useUIStore.getState().addToast("Couldn't download update", 'error', { detail: message })
          return
        }
        s.setStatus('error')
        if (manual) useUIStore.getState().addToast("Couldn't check for updates", 'error', { detail: message })
      }),

      // A check the user asked for while this copy can't update itself (a
      // dev build, a portable copy in a read-only folder, a Linux package):
      // say why instead of doing nothing.
      window.api.on('update:disabled', (...args) => {
        const { reason } = (args[0] ?? {}) as { reason?: string | null }
        const s = store.getState()
        if (s.status === 'checking') s.setStatus('idle')
        useUIStore.getState().addToast("Couldn't check for updates", 'warn', { detail: reason ?? undefined })
      }),
    ]

    return () => unsubs.forEach((unsub) => unsub())
  }, [])
}

/** "New update downloaded" with Restart (Nova › Toasts, › Updates): an info
 *  toast that stays until closed, stacked above the other toasts. Render it
 *  inside <ToastHost>. */
export function UpdateToast() {
  const show = useUpdateStore((s) => s.status === 'downloaded' && !s.toastClosed)
  const { shown, leaving } = useLeaving(show ? 'update' : null, (k) => k)
  if (!shown) return null
  return (
    <ToastSlot leaving={leaving}>
      <ToastBox
        kind="info"
        message="New update downloaded"
        action={
          <button type="button" className={TOAST_ACTION} onClick={() => useUpdateStore.getState().install()}>
            Restart
          </button>
        }
        onClose={() => useUpdateStore.getState().closeToast()}
      />
    </ToastSlot>
  )
}
