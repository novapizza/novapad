/**
 * How much of the Windows and Linux top bar fits (design/STYLEGUIDE.md › Top
 * bar). Once the search field has folded to its icon button, the bar gives
 * up room in this order: the NovaPad name, then the logo, then the menus and
 * buttons fold into one More button.
 *
 * - `full`: logo and name
 * - `mark`: the logo alone
 * - `none`: no logo
 * - `folded`: no logo, the menus and buttons behind More
 */
export type TopBarFit = 'full' | 'mark' | 'none' | 'folded'

/** Space between unrelated groups (gap-10). */
export const GROUP_GAP = 40

export interface TopBarWidths {
  /** The bar's content box: its width less its padding. */
  available: number
  /** The left group's three parts unfolded: the menus, Back/Forward,
   *  theme/Settings. */
  menus: number
  page: number
  app: number
  /** The search field at its smallest (the icon button). */
  searchMin: number
  /** The logo mark. */
  logoMark: number
  /** The name plus its gap to the mark. */
  logoName: number
}

export function topBarFit(w: TopBarWidths): TopBarFit {
  const need = (gap: number, logo: number): number =>
    w.menus + w.page + w.app + 2 * gap + gap + w.searchMin + (logo ? gap + logo : 0)
  if (need(GROUP_GAP, w.logoMark + w.logoName) <= w.available) return 'full'
  if (need(GROUP_GAP, w.logoMark) <= w.available) return 'mark'
  if (need(GROUP_GAP, 0) <= w.available) return 'none'
  return 'folded'
}
