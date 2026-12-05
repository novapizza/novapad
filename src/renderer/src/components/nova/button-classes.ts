// NovaPad: copied from NovaGitX's components/nova/button-classes.ts on 2026-12-05,
// plus NovaPad's TOOL_BUTTON trial (design/STYLEGUIDE.md › Toolbar).
// Shared button looks (Nova › Buttons and controls). Copied from Lumia's
// src/components/button-classes.ts on 2026-12-05; keep them in step.
// Framed controls sit on elevated with a line edge; a grey label or icon
// turns fg under the pointer; disabled: fg-disabled, no hover, never faded.

/** A framed text button, 32px tall. */
export const BUTTON =
  'h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-elevated border border-line text-xs font-medium text-fg-secondary flex-shrink-0 whitespace-nowrap enabled:hover:bg-elevated-hover enabled:hover:text-fg disabled:text-fg-disabled'

/** BUTTON for an action that deletes or discards: grey at rest, red label
 *  under the pointer. */
export const DANGER_BUTTON =
  'h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg bg-elevated border border-line text-xs font-medium text-fg-secondary flex-shrink-0 whitespace-nowrap enabled:hover:bg-elevated-hover enabled:hover:text-danger-text disabled:text-fg-disabled'

/** The framed 32px box alone, for an icon with colours of its own. */
export const ICON_BUTTON_FRAME =
  'w-8 h-8 inline-flex items-center justify-center rounded-lg bg-elevated border border-line flex-shrink-0'

/** A framed 32px icon button with a 16px icon. */
export const ICON_BUTTON =
  `${ICON_BUTTON_FRAME} text-fg-secondary enabled:hover:bg-elevated-hover enabled:hover:text-fg disabled:text-fg-disabled`

/** ICON_BUTTON on a link: `:enabled` never matches an `<a>`. */
export const ICON_LINK =
  `${ICON_BUTTON_FRAME} text-fg-secondary hover:bg-elevated-hover hover:text-fg`

/** ICON_BUTTON for an action that deletes or discards. */
export const DANGER_ICON_BUTTON =
  `${ICON_BUTTON_FRAME} text-fg-secondary enabled:hover:bg-elevated-hover enabled:hover:text-danger-text disabled:text-fg-disabled`

/** A row's action: no fill or edge at rest; under the pointer the
 *  toolbar-hover fill, a line-subtle border (transparent at rest, so nothing
 *  moves) and an fg icon. */
export const BARE_ICON_BUTTON =
  'w-8 h-8 inline-flex items-center justify-center rounded-lg flex-shrink-0 border border-transparent text-fg-secondary enabled:hover:bg-toolbar-hover enabled:hover:border-line-subtle enabled:hover:text-fg disabled:text-fg-disabled'

/** A row's delete: BARE_ICON_BUTTON whose icon turns danger-text under the
 *  pointer (Nova › Buttons and controls, added 2026-12-05). */
export const BARE_DANGER_ICON_BUTTON =
  'w-8 h-8 inline-flex items-center justify-center rounded-lg flex-shrink-0 border border-transparent text-fg-secondary enabled:hover:bg-toolbar-hover enabled:hover:border-line-subtle enabled:hover:text-danger-text disabled:text-fg-disabled'

/** The one main action of a screen or dialog: accent fill; disabled it
 *  falls back to a plain framed button. */
export const ACCENT_BUTTON =
  'h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium flex-shrink-0 whitespace-nowrap enabled:bg-accent enabled:border-accent enabled:text-on-accent enabled:hover:bg-accent-hover disabled:bg-elevated disabled:border-line disabled:text-fg-disabled'

/** ICON_BUTTON for a main action. */
export const ACCENT_ICON_BUTTON =
  'w-8 h-8 inline-flex items-center justify-center rounded-lg border flex-shrink-0 enabled:bg-accent enabled:border-accent enabled:text-on-accent enabled:hover:bg-accent-hover disabled:bg-elevated disabled:border-line disabled:text-fg-disabled'

/** A text field: the framed box, 12px medium fg; the edge turns accent while
 *  typing instead of a focus ring (Nova › Buttons and controls › Text fields). */
export const TEXT_FIELD =
  'h-8 px-2.5 rounded-lg bg-elevated border border-line text-xs font-medium text-fg placeholder:text-fg-tertiary outline-none focus:border-accent focus-visible:outline-none disabled:text-fg-disabled'

/** A multi-line text field, the same box. */
export const TEXT_AREA =
  'px-2.5 py-2 rounded-lg bg-elevated border border-line text-xs font-medium text-fg placeholder:text-fg-tertiary outline-none focus:border-accent focus-visible:outline-none resize-none disabled:text-fg-disabled'

/** A menu row (Nova › Callouts and menus): 28px, 12px medium, a 16px icon,
 *  fg-secondary to fg plus elevated-hover under the pointer. */
export const MENU_ROW =
  'h-7 px-2.5 w-full flex items-center gap-2 rounded-md text-xs font-medium text-fg-secondary text-left outline-none cursor-default hover:bg-elevated-hover hover:text-fg data-[highlighted]:bg-elevated-hover data-[highlighted]:text-fg data-[disabled]:text-fg-disabled data-[disabled]:pointer-events-none'

/** A menu or callout box: elevated, inset line ring, rounded-lg, no shadow,
 *  4px inside padding. */
export const MENU_BOX =
  'z-[100] min-w-[160px] p-1 rounded-lg bg-elevated ring-1 ring-inset ring-line outline-none'

/** NovaPad's reduced toolbar button (design/STYLEGUIDE.md › Toolbar, a
 *  trial, Jasper 2026-12-05): 28px, no fill or edge at rest, a 14px icon.
 *  Under the pointer the toolbar-hover fill and an fg icon, like a bare row
 *  action. Needs `relative group/on` for the on strip (OnStrip). */
export const TOOL_BUTTON =
  'relative group/on w-7 h-7 inline-flex items-center justify-center rounded-md flex-shrink-0 text-fg-secondary enabled:hover:bg-toolbar-hover enabled:hover:text-fg disabled:text-fg-disabled'

/** TOOL_BUTTON with a label (the toolbar's Ask AI): 14px icon, 12px medium. */
export const TOOL_TEXT_BUTTON =
  'relative group/on h-7 px-2 inline-flex items-center gap-1.5 rounded-md flex-shrink-0 whitespace-nowrap text-xs font-medium text-fg-secondary enabled:hover:bg-toolbar-hover enabled:hover:text-fg disabled:text-fg-disabled'

/** A dense row's own action (Nova › Dense lists: 24px bare buttons): no
 *  fill or edge at rest, a 14px icon, toolbar-hover and fg under the
 *  pointer. NovaPad addition, 2026-12-05. */
export const BARE_ROW_BUTTON =
  'w-6 h-6 inline-flex items-center justify-center rounded-md flex-shrink-0 text-fg-secondary enabled:hover:bg-toolbar-hover enabled:hover:text-fg disabled:text-fg-disabled'
