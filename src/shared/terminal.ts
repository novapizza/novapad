/**
 * What the terminal's two sides share: the messages between its panel (renderer) and its shells
 * (main), and the panel's saved placement.
 *
 *   panel → main   terminal:attach    tell me every open session, opening the first if there is none
 *                  terminal:message   TerminalRequest
 *   main → panel   terminal:event     TerminalEvent
 */

/** The panel's "+" stops here too. */
export const MAX_TERMINALS = 8

/** cols and rows accepted for a shell. */
export const MIN_CELLS = 1
export const MAX_CELLS = 1000

export type TerminalRequest =
  | { type: 'new' }
  | { type: 'start'; sessionId: string; cols: number; rows: number }
  | { type: 'input'; sessionId: string; data: string }
  | { type: 'resize'; sessionId: string; cols: number; rows: number }
  /** End session: the shell ends, then the tab closes. */
  | { type: 'kill'; sessionId: string }

export interface TerminalError {
  code: 'SHELL_NOT_FOUND' | 'SPAWN_FAILED'
  message: string
}

export type SessionStatus = 'idle' | 'running' | 'exited' | 'error'

/** What one session tells its tab. A live exit or start error arrives twice: the new state, then
 *  the event itself. Every attach sends `replay`, then `state`. */
export type SessionEvent =
  | { type: 'state'; status: SessionStatus; exitCode: number | null; error: TerminalError | null }
  | { type: 'replay'; data: string }
  | { type: 'data'; data: string }
  | { type: 'exit'; exitCode: number; signal: string | null }
  | { type: 'error'; error: TerminalError }

export type TerminalEvent =
  | ({ sessionId: string } & SessionEvent)
  | { type: 'added'; sessionId: string; title: string }
  | { type: 'closed'; sessionId: string }

// ── Panel placement ─────────────────────────────────────────────────────────

export type TerminalPlacement = 'bottom' | 'right' | 'floating'
const PLACEMENTS: readonly TerminalPlacement[] = ['bottom', 'right', 'floating']

/** The floating panel's box, CSS px from the window's top left corner. */
export interface PanelBounds {
  x: number
  y: number
  width: number
  height: number
}

/** The terminal panel as session.json keeps it. */
export interface TerminalPanelState {
  open: boolean
  placement: TerminalPlacement
  /** null: never floated, so it opens at its default place. */
  bounds: PanelBounds | null
}

function parseBounds(raw: unknown): PanelBounds | null {
  if (!raw || typeof raw !== 'object') return null
  const { x, y, width, height } = raw as PanelBounds
  return [x, y, width, height].every(Number.isFinite) ? { x, y, width, height } : null
}

/** A saved panel state, or undefined when it isn't one. Bounds may still lie outside the window:
 *  the panel clamps them to the window it opens in. */
export function parseTerminalPanel(raw: unknown): TerminalPanelState | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const { open, placement, bounds } = raw as Record<string, unknown>
  if (typeof open !== 'boolean' || !PLACEMENTS.includes(placement as TerminalPlacement)) return undefined
  return { open, placement: placement as TerminalPlacement, bounds: parseBounds(bounds) }
}
