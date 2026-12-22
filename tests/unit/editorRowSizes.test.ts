import { describe, it, expect } from 'vitest'
import { editorRowSizes } from '../../src/renderer/src/utils/editorRowSizes'

describe('editorRowSizes', () => {
  it('keeps the AI panel at 450px or just over however wide the window is', () => {
    for (const width of [1000, 1300, 2000]) {
      const { ai } = editorRowSizes(0, true, width)
      const px = (ai / 100) * width
      expect(px).toBeGreaterThanOrEqual(450)
      expect(px - 450).toBeLessThan(width / 100)
    }
  })

  it('never lets it take more than 45% of a small window', () => {
    expect(editorRowSizes(0, true, 600).ai).toBe(45)
  })

  it('always adds up to 100', () => {
    for (const sidePanes of [0, 1, 2]) {
      for (const hasAi of [true, false]) {
        const { editor, side, ai } = editorRowSizes(sidePanes, hasAi, 1300)
        expect(editor + side * sidePanes + ai).toBe(100)
      }
    }
  })
})
