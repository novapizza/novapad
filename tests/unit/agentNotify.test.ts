import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { WebContents } from 'electron'

const state = vi.hoisted(() => ({
  shown: [] as { title: string; body: string; handlers: Record<string, () => void>; isClosed: boolean }[],
  win: { id: 1, isFocused: vi.fn(), isDestroyed: () => false, isMinimized: () => true, restore: vi.fn(), show: vi.fn(), focus: vi.fn(), once: vi.fn() }
}))

vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: () => state.win },
  Notification: class {
    static isSupported = (): boolean => true
    handlers: Record<string, () => void> = {}
    isClosed = false
    title: string
    body: string
    constructor(o: { title: string; body: string }) {
      this.title = o.title
      this.body = o.body
    }
    on(name: string, run: () => void): void {
      this.handlers[name] = run
    }
    show(): void {
      state.shown.push(this)
    }
    close(): void {
      this.isClosed = true
      this.handlers.close?.()
    }
  }
}))
const { isAgentNotice, notifyAgent } = await import('../../src/main/ai/agentNotify')
const sender = {} as WebContents

describe('notifyAgent', () => {
  beforeEach(() => {
    state.shown.length = 0
    state.win.isFocused.mockReturnValue(false)
    vi.stubEnv('NOVAPAD_TEST_QUIET', '')
  })

  test('says what happened and where, and a click brings the window back', () => {
    notifyAgent('ask', '/work/shop', sender)
    expect(state.shown[0]).toMatchObject({ title: 'Claude needs your answer', body: 'shop' })
    state.shown[0].handlers.click()
    expect(state.win.restore).toHaveBeenCalled()
    expect(state.win.focus).toHaveBeenCalled()
  })
  test('stays quiet while the window is in front, and in test runs', () => {
    state.win.isFocused.mockReturnValue(true)
    notifyAgent('done', '/work/shop', sender)
    state.win.isFocused.mockReturnValue(false)
    vi.stubEnv('NOVAPAD_TEST_QUIET', '1')
    notifyAgent('done', '/work/shop', sender)
    expect(state.shown).toHaveLength(0)
  })
  test('a new one replaces the last', () => {
    notifyAgent('ask', '/work/shop', sender)
    notifyAgent('done', '/work/shop', sender)
    expect(state.shown.map((n) => n.isClosed)).toEqual([true, false])
  })
  test('only known notices pass', () => {
    expect(isAgentNotice('done')).toBe(true)
    expect(isAgentNotice('toString')).toBe(false)
  })
})
