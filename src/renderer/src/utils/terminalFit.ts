import type { TerminalSize } from './terminalSession'

export interface PixelSize { width: number; height: number }

/**
 * How many whole character cells fit in the terminal's area. Null while the
 * area or the cell is not laid out (a hidden panel), so no size is sent then.
 */
export function fitTerminalSize(area: PixelSize, cell: PixelSize): TerminalSize | null {
  if (area.width <= 0 || area.height <= 0 || cell.width <= 0 || cell.height <= 0) return null
  return {
    cols: Math.max(1, Math.floor(area.width / cell.width)),
    rows: Math.max(1, Math.floor(area.height / cell.height))
  }
}
