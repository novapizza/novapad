import { create } from 'zustand'

/**
 * The updater's state for Settings › About, the new-things dot and the
 * downloaded toast (Nova › Updates and release notes). hooks/useUpdateEvents
 * feeds it from main's update:* events.
 *
 * A check isn't consent: a found version waits as 'available' until the user
 * picks Update (or turned on Auto-update NovaPad), then 'downloading', then
 * 'downloaded' until Restart installs it.
 */
export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'latest'
  | 'error'

interface UpdateState {
  status: UpdateStatus
  /** The version found, downloading or ready. */
  version: string | null
  progressPercent: number
  error: string | null
  /** Installed builds that can update themselves (window.api.update.capable). */
  capable: boolean
  /** The "New update downloaded" toast was closed. */
  toastClosed: boolean

  setStatus: (status: UpdateStatus) => void
  setVersion: (version: string | null) => void
  setProgress: (percent: number) => void
  setError: (error: string | null) => void
  setCapable: (capable: boolean) => void
  closeToast: () => void
  /** Check now (About's Check, Help › Check for Updates…). */
  check: () => void
  /** Download the found version (About's Update). */
  download: () => void
  /** Quit and install the downloaded version (Restart). */
  install: () => void
  reset: () => void
}

export const useUpdateStore = create<UpdateState>((set, get) => ({
  status: 'idle',
  version: null,
  progressPercent: 0,
  error: null,
  capable: false,
  toastClosed: false,

  setStatus: (status) => set({ status }),
  setVersion: (version) => set({ version }),
  setProgress: (percent) => set({ progressPercent: percent }),
  setError: (error) => set({ error }),
  setCapable: (capable) => set({ capable }),
  closeToast: () => set({ toastClosed: true }),
  check: () => {
    const s = get().status
    // A download in progress or waiting for Restart stays as it is.
    if (s === 'downloading' || s === 'downloaded') return
    set({ status: 'checking', error: null })
    void window.api.update.check()
  },
  download: () => {
    if (get().status !== 'available') return
    set({ status: 'downloading', progressPercent: 0, error: null })
    void window.api.update.download()
  },
  install: () => {
    void window.api.update.install()
  },
  reset: () =>
    set({ status: 'idle', version: null, progressPercent: 0, error: null })
}))
