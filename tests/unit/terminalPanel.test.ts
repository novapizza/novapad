import { describe, it, expect } from 'vitest'
import { clampBounds, defaultBounds, resizeBounds } from '../../src/renderer/src/components/Terminal/floatingBounds'
import { parseTerminalPanel } from '../../src/shared/terminal'

describe('saved terminal panel', () => {
  const bounds = { x: 10, y: 60, width: 400, height: 300 }

  it('takes a valid state, and leaves other keys out', () => {
    expect(parseTerminalPanel({ open: true, placement: 'floating', bounds: { ...bounds, z: 1 }, extra: 1 })).toEqual({
      open: true,
      placement: 'floating',
      bounds
    })
  })

  it.each([undefined, null, 'bottom', {}, { open: 'yes', placement: 'right' }, { open: true, placement: 'left' }])(
    'refuses %j',
    (raw) => {
      expect(parseTerminalPanel(raw)).toBeUndefined()
    }
  )

  it.each([undefined, null, 'x', { ...bounds, x: '10' }, { ...bounds, width: null }])(
    'keeps the placement and drops the bounds %j',
    (bad) => {
      expect(parseTerminalPanel({ open: false, placement: 'right', bounds: bad })).toEqual({
        open: false,
        placement: 'right',
        bounds: null
      })
    }
  )
})

describe('floating terminal bounds', () => {
  const viewport = { width: 1000, height: 800 }

  it('opens inside the window, at its bottom right', () => {
    expect(defaultBounds(viewport)).toEqual({ x: 350, y: 415, width: 640, height: 360 })
  })

  it('keeps a panel dragged past any edge in the window, under the top bar and over the bottom bar', () => {
    const size = { width: 400, height: 300 }
    expect(clampBounds({ x: -50, y: -50, ...size }, viewport)).toEqual({ x: 0, y: 53, ...size })
    expect(clampBounds({ x: 5000, y: 5000, ...size }, viewport)).toEqual({ x: 600, y: 485, ...size })
  })

  it('moves, then shrinks, a panel the window became too small for', () => {
    expect(clampBounds({ x: 500, y: 400, width: 400, height: 300 }, { width: 700, height: 500 })).toEqual({
      x: 300,
      y: 185,
      width: 400,
      height: 300
    })
    expect(clampBounds({ x: 500, y: 400, width: 900, height: 900 }, { width: 700, height: 500 })).toEqual({
      x: 0,
      y: 53,
      width: 700,
      height: 432
    })
  })

  it('resizes from the bottom right corner, which stops at the window edge and at the smallest size', () => {
    const start = { x: 100, y: 100, width: 400, height: 300 }
    expect(resizeBounds(start, 50, -20, viewport)).toEqual({ x: 100, y: 100, width: 450, height: 280 })
    expect(resizeBounds(start, 9000, 9000, viewport)).toEqual({ x: 100, y: 100, width: 900, height: 685 })
    expect(resizeBounds(start, -9000, -9000, viewport)).toEqual({ x: 100, y: 100, width: 320, height: 200 })
  })
})
