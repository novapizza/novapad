import { describe, it, expect } from 'vitest'
import { DIAGRAM_LOOKS } from 'merslim/headless'
import { DIAGRAM_LOOK_OPTIONS, isDiagramLook } from '../../src/renderer/src/utils/diagramLook'

describe('diagram looks', () => {
  it('offers every look merslim draws, and no other', () => {
    expect(DIAGRAM_LOOK_OPTIONS.map((o) => o.value).sort()).toEqual([...DIAGRAM_LOOKS].sort())
  })

  it('rejects a value merslim cannot draw', () => {
    expect(isDiagramLook('modern')).toBe(true)
    expect(isDiagramLook('fancy')).toBe(false)
    expect(isDiagramLook(undefined)).toBe(false)
  })
})
