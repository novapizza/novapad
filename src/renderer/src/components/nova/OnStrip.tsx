// NovaPad: copied from NovaGitX (src/renderer/components/nova, lib) on 2026-12-05.
// Copied from Lumia's src/components/OnStrip.tsx on 2026-12-05.
/** The on state of a framed button (STYLEGUIDE › Buttons and controls): a
 *  straight 3px accent strip along its bottom edge, inside the frame and
 *  masked to its inner shape (8px corners minus the 1px border), so it never
 *  covers the border at the corners. The icon keeps its colour; no fill.
 *
 *  The button needs `relative`, and `group/on` so the strip steps to
 *  accent-text-hover with it under the pointer. */
export function OnStrip({ rounded = 'rounded-[7px]' }: {
  /** The mask's corner: 7px inside a framed button; NovaPad's TOOL_BUTTON
   *  (no border, rounded-md) passes 'rounded-md'. */
  rounded?: string
} = {}) {
  return (
    <span className={`absolute inset-0 overflow-hidden ${rounded} pointer-events-none`}>
      <span className="absolute inset-x-0 bottom-0 h-[3px] bg-accent group-hover/on:bg-accent-text-hover" />
    </span>
  )
}
