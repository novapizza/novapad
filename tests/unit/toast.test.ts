import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dismissToast, toast, useToast, UNDO_TOAST_MS } from '../../src/renderer/src/lib/toast'

// useToast wraps useSyncExternalStore; outside React, read the snapshot directly.
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>()
  return { ...actual, useSyncExternalStore: (_s: unknown, get: () => unknown) => get() }
})

describe('toast timing', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    dismissToast()
    vi.useRealTimers()
  })

  it('keeps a toast with an action and no duration until it is closed', () => {
    toast('Update ready', { action: 'Restart' })
    vi.advanceTimersByTime(60_000)
    expect(useToast()?.message).toBe('Update ready')
  })

  it('closes an Undo toast on its own after UNDO_TOAST_MS', () => {
    toast('Using Tokyo Night', { action: 'Undo', duration: UNDO_TOAST_MS })
    vi.advanceTimersByTime(UNDO_TOAST_MS - 1)
    expect(useToast()?.message).toBe('Using Tokyo Night')
    vi.advanceTimersByTime(1)
    expect(useToast()).toBeNull()
  })

  it('gives Undo long enough to reach: at least 5 seconds', () => {
    expect(UNDO_TOAST_MS).toBeGreaterThanOrEqual(5000)
  })
})
