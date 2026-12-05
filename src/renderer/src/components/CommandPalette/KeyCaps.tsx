import React from 'react'
import { formatBinding, resolveBinding } from '../../utils/shortcutCatalog'
import { isMacOS } from '../../utils/platform'

/** macOS writes modifiers in the order ⌃ ⌥ ⇧ ⌘ (Nova › Keyboard and focus ›
 *  Key caps: Control before Shift). */
const MAC_ORDER: Record<string, number> = { Ctrl: 0, Alt: 1, Shift: 2, Mod: 3 }

/** A command's key, one display string per key ("⌘", "⇧", "P"). */
export function bindingKeys(commandId: string, overrides: Record<string, string> | undefined): string[] {
  const combo = resolveBinding(commandId, overrides)
  if (!combo) return []
  const parts = combo.split('+')
  if (isMacOS()) {
    const rank = (p: string): number => MAC_ORDER[p] ?? 9
    parts.sort((a, b) => rank(a) - rank(b))
  }
  return parts.map((p) => formatBinding(p))
}

/**
 * Key caps at the right of a menu row (Nova › Keyboard and focus › Key
 * caps): elevated with a line edge, 12px medium fg-secondary, tabular, 4px
 * apart. Nova's caps are 32px tall; inside a 28px menu row they shrink to
 * 20px so the row keeps its height (the top bar's search field does the
 * same with a 24px cap).
 */
export function KeyCaps({ keys }: { keys: string[] }): React.ReactElement | null {
  if (!keys.length) return null
  return (
    <span className="ml-auto pl-6 shrink-0 flex items-center gap-1">
      {keys.map((k, i) => (
        <kbd
          key={i}
          className="h-5 min-w-5 px-1 inline-flex items-center justify-center rounded-md bg-elevated border border-line text-xs font-medium text-fg-secondary tabular-nums"
        >
          {k}
        </kbd>
      ))}
    </span>
  )
}
