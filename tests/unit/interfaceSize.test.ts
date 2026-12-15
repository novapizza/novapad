import { describe, expect, it } from 'vitest'
import { isInterfaceSize, migrateZoomLevel, snapInterfaceSize, stepInterfaceSize, zoomItemsEnabled } from '../../src/shared/interfaceSize'

describe('interface size', () => {
  it('steps one size and stops at the ends', () => {
    expect(stepInterfaceSize(1, 'in')).toBe(1.1)
    expect(stepInterfaceSize(1.1, 'in')).toBe(1.25)
    expect(stepInterfaceSize(1.25, 'in')).toBe(1.5)
    expect(stepInterfaceSize(1.5, 'in')).toBe(1.5)
    expect(stepInterfaceSize(1.5, 'out')).toBe(1.25)
    expect(stepInterfaceSize(1, 'out')).toBe(1)
    expect(stepInterfaceSize(1.5, 'reset')).toBe(1)
  })

  it('snaps to the nearest step, never under 100%', () => {
    expect(snapInterfaceSize(0.7)).toBe(1)
    expect(snapInterfaceSize(1.04)).toBe(1)
    expect(snapInterfaceSize(1.2)).toBe(1.25)
    expect(snapInterfaceSize(3)).toBe(1.5)
    expect(snapInterfaceSize(Number.NaN)).toBe(1)
  })

  it('migrates the old zoom level (factor 1.2^level)', () => {
    expect(migrateZoomLevel(0)).toBe(1)
    expect(migrateZoomLevel(-1.5)).toBe(1)
    expect(migrateZoomLevel(0.5)).toBe(1.1) // 1.095
    expect(migrateZoomLevel(1)).toBe(1.25) // 1.2
    expect(migrateZoomLevel(1.5)).toBe(1.25) // 1.315
    expect(migrateZoomLevel(2)).toBe(1.5) // 1.44
    expect(migrateZoomLevel(4)).toBe(1.5)
  })

  it('accepts only the four steps', () => {
    expect(isInterfaceSize(1.25)).toBe(true)
    expect(isInterfaceSize(1.2)).toBe(false)
    expect(isInterfaceSize('1')).toBe(false)
  })

  it('greys out the zoom items that would change nothing', () => {
    expect(zoomItemsEnabled(1)).toEqual({ zoomIn: true, zoomOut: false, zoomReset: false })
    expect(zoomItemsEnabled(1.1)).toEqual({ zoomIn: true, zoomOut: true, zoomReset: true })
    expect(zoomItemsEnabled(1.25)).toEqual({ zoomIn: true, zoomOut: true, zoomReset: true })
    expect(zoomItemsEnabled(1.5)).toEqual({ zoomIn: false, zoomOut: true, zoomReset: true })
    // Each enabled item really changes the size; each greyed one doesn't.
    for (const z of [1, 1.1, 1.25, 1.5]) {
      const e = zoomItemsEnabled(z)
      expect(stepInterfaceSize(z, 'in') !== z).toBe(e.zoomIn)
      expect(stepInterfaceSize(z, 'out') !== z).toBe(e.zoomOut)
      expect(stepInterfaceSize(z, 'reset') !== z).toBe(e.zoomReset)
    }
  })
})
