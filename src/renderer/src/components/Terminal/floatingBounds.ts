import type { PanelBounds } from '../../../../shared/terminal'

/** The window area the floating terminal keeps to: under the 53px top bar (a window drag area,
 *  which would swallow the panel's header) and over the 15px bottom bar. */
const TOP = 53
const BOTTOM = 15
/** Its first place: this far from the area's right and bottom edges. */
const INSET = 10
const DEFAULT_SIZE = { width: 640, height: 360 }
const MIN_SIZE = { width: 320, height: 200 }

export interface Viewport {
  width: number
  height: number
}

const between = (min: number, value: number, max: number): number => Math.max(min, Math.min(value, max))

/** Moved, and shrunk if needed, so all of it lies in the window. */
export function clampBounds({ x, y, width, height }: PanelBounds, viewport: Viewport): PanelBounds {
  const w = Math.min(Math.max(width, MIN_SIZE.width), viewport.width)
  const h = Math.min(Math.max(height, MIN_SIZE.height), viewport.height - TOP - BOTTOM)
  return {
    x: between(0, x, viewport.width - w),
    y: between(TOP, y, viewport.height - BOTTOM - h),
    width: w,
    height: h
  }
}

export function defaultBounds(viewport: Viewport): PanelBounds {
  const { width, height } = DEFAULT_SIZE
  return clampBounds(
    { x: viewport.width - width - INSET, y: viewport.height - BOTTOM - height - INSET, width, height },
    viewport
  )
}

/** `start` after its right and bottom edges moved by dx, dy; its top left corner stays put. */
export function resizeBounds(start: PanelBounds, dx: number, dy: number, viewport: Viewport): PanelBounds {
  return clampBounds(
    {
      ...start,
      width: Math.min(start.width + dx, viewport.width - start.x),
      height: Math.min(start.height + dy, viewport.height - BOTTOM - start.y)
    },
    viewport
  )
}
