import { describe, it, expect } from 'vitest'
import { topBarFit, type TopBarWidths } from '../../src/renderer/src/utils/topBarFit'

// Menus 506 + Back/Forward 76 + theme/Settings 76, search icon 32, logo 30 + name 101.
const base: Omit<TopBarWidths, 'available'> = {
  menus: 506, page: 76, app: 76, searchMin: 32, logoMark: 30, logoName: 101,
}
const at = (available: number) => topBarFit({ ...base, available })

describe('topBarFit', () => {
  // Group 658 + 2×40 = 738; + 40 + 32 = 810; + 40 + 30 = 880; + 101 = 981.
  it('keeps logo and name while everything fits', () => {
    expect(at(2000)).toBe('full')
    expect(at(981)).toBe('full')
  })

  it('drops the name first', () => {
    expect(at(980)).toBe('mark')
    expect(at(880)).toBe('mark')
  })

  it('then drops the logo', () => {
    expect(at(879)).toBe('none')
    expect(at(810)).toBe('none')
  })

  it('then folds the menus and buttons into More', () => {
    expect(at(809)).toBe('folded')
    expect(at(300)).toBe('folded')
  })
})
