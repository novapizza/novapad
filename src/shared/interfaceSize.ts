/** Settings › Appearance › Choose interface size: the whole-window zoom
 *  factors (Nova STYLEGUIDE › Settings › Interface size). */
export const INTERFACE_SIZES = [1, 1.1, 1.25, 1.5] as const
export type InterfaceSize = (typeof INTERFACE_SIZES)[number]
export type InterfaceSizeStep = 'in' | 'out' | 'reset'

export const isInterfaceSize = (z: unknown): z is InterfaceSize =>
  typeof z === 'number' && (INTERFACE_SIZES as readonly number[]).includes(z)

/** The nearest step; anything under 100% is 100%. */
export function snapInterfaceSize(z: number): InterfaceSize {
  if (!Number.isFinite(z) || z <= 1) return 1
  let best: InterfaceSize = 1
  for (const s of INTERFACE_SIZES) if (Math.abs(s - z) < Math.abs(best - z)) best = s
  return best
}

/** The old Electron zoom level (factor 1.2^level) as a step. */
export const migrateZoomLevel = (level: number): InterfaceSize => snapInterfaceSize(Math.pow(1.2, level))

/** One step in or out, stopping at the ends; reset is 100%. */
export function stepInterfaceSize(z: number, step: InterfaceSizeStep): InterfaceSize {
  if (step === 'reset') return 1
  const i = INTERFACE_SIZES.indexOf(snapInterfaceSize(z))
  const next = step === 'in' ? Math.min(i + 1, INTERFACE_SIZES.length - 1) : Math.max(i - 1, 0)
  return INTERFACE_SIZES[next]
}

/** View › Zoom In / Zoom Out / Reset Zoom: an item that would change nothing
 *  is greyed out (Zoom In at 150%, Zoom Out and Reset Zoom at 100%). */
export function zoomItemsEnabled(z: number): { zoomIn: boolean; zoomOut: boolean; zoomReset: boolean } {
  const s = snapInterfaceSize(z)
  const max = INTERFACE_SIZES[INTERFACE_SIZES.length - 1]
  return { zoomIn: s < max, zoomOut: s > 1, zoomReset: s > 1 }
}

/** Native menu ids of the three zoom items. */
export const ZOOM_MENU_IDS = { zoomIn: 'zoom-in', zoomOut: 'zoom-out', zoomReset: 'zoom-reset' } as const
