/**
 * Starting widths, in percent, of the panes beside each other in the editor
 * row. The AI panel aims for a fixed width, so a big screen gives the extra
 * room to the editor; the other panes share the rest as they always did.
 */

/** Fits the prompt box's controls on one line. */
const AI_PANEL_PX = 450
const MIN_AI_PERCENT = 18
const MAX_AI_PERCENT = 45

export interface EditorRowSizes {
  editor: number
  /** Split editor and preview, each. */
  side: number
  ai: number
}

export function editorRowSizes(sidePanes: number, hasAi: boolean, rowWidthPx: number): EditorRowSizes {
  const ai = hasAi ? Math.min(MAX_AI_PERCENT, Math.max(MIN_AI_PERCENT, Math.ceil((AI_PANEL_PX / rowWidthPx) * 100))) : 0
  const rest = 100 - ai
  const editorShare = sidePanes === 0 ? 1 : sidePanes === 1 ? 0.55 : 0.4
  const side = sidePanes === 0 ? 0 : Math.round((rest * (1 - editorShare)) / sidePanes)
  return { editor: rest - side * sidePanes, side, ai }
}
