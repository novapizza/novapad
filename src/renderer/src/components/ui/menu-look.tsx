// NovaPad: copied from NovaGitX's components/ui/menu-look.tsx on 2026-12-05.
import * as React from "react";
import type { IconComponent as LucideIcon } from "../nova/Icon";
import { Icon } from "../nova/Icon";
import { MENU_BOX, MENU_ROW } from "../nova/button-classes";
import { cn } from "../../lib/utils";

/* Nova › Callouts and menus, shared by dropdown-menu and context-menu
   (restyled 2026-12-05; Radix stays for behaviour). */

/** A menu item that deletes or drops: grey at rest like its neighbours, red
 *  under the pointer (Nova › Buttons and controls › Delete buttons). */
export const MENU_ROW_DANGER =
  "data-[highlighted]:text-danger-text hover:text-danger-text";

export const MENU_SEPARATOR = "-mx-1 my-1 h-px bg-line-subtle";

export const MENU_LABEL = "h-7 px-2.5 flex items-center text-xs font-medium text-fg-tertiary";

export { MENU_ROW, MENU_BOX };

export interface MenuItemLookProps {
  /** A 16px icon before the label. */
  icon?: LucideIcon;
  danger?: boolean;
}

export function rowClass(className: string | undefined, danger?: boolean) {
  return cn(MENU_ROW, danger && MENU_ROW_DANGER, className);
}

export function RowIcon({ icon }: { icon?: LucideIcon }) {
  return icon ? <Icon icon={icon} size={16} /> : null;
}

/** The callout's triangle (Nova › Callouts and menus › Triangle): a 16px
 *  base laid over the box's 1px edge, its outer edges drawn inside it, the
 *  tip 4px short of the control. Drawn pointing down; Radix turns it. */
export const ARROW_W = 16;
export const ARROW_H = 8;
export function CalloutTriangle() {
  const id = "menu-arrow-" + React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const H = ARROW_H + 1;
  const fill = `0,0 ${ARROW_W},0 ${ARROW_W / 2},${H}`;
  const edges = `0,0 ${ARROW_W / 2},${H} ${ARROW_W},0`;
  return (
    <svg width={ARROW_W} height={H} viewBox={`0 0 ${ARROW_W} ${H}`} style={{ display: "block", transform: "translateY(-1px)" }} aria-hidden>
      <defs>
        <clipPath id={id}><polygon points={fill} /></clipPath>
      </defs>
      <polygon points={fill} fill="var(--color-elevated)" />
      <polyline points={edges} fill="none" stroke="var(--color-line)" strokeWidth={2} clipPath={`url(#${id})`} />
    </svg>
  );
}

/** A menu row's key at its right (Nova › Callouts and menus): 12px medium,
 *  fg-tertiary, tabular. NovaPad addition. */
export const MENU_SHORTCUT = "ml-auto pl-6 text-xs font-medium text-fg-tertiary tabular-nums";
