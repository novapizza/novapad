import { describe, it, expect } from 'vitest'
import { fitTerminalSize } from '../../src/renderer/src/utils/terminalFit'

describe('fitTerminalSize', () => {
  it('fits whole character cells into the panel area', () => {
    expect(fitTerminalSize({ width: 805, height: 410 }, { width: 8, height: 17 })).toEqual({ cols: 100, rows: 24 })
  })

  it('never goes below one column and one row', () => {
    expect(fitTerminalSize({ width: 3, height: 2 }, { width: 8, height: 17 })).toEqual({ cols: 1, rows: 1 })
  })

  it('gives no size while the panel or the cell has no size, so a hidden panel sends no resize', () => {
    expect(fitTerminalSize({ width: 0, height: 0 }, { width: 8, height: 17 })).toBeNull()
    expect(fitTerminalSize({ width: 800, height: 400 }, { width: 0, height: 0 })).toBeNull()
  })
})
