// NovaPad: copied from NovaGitX (src/renderer/components/nova, lib) on 2026-12-05.
import type { ComponentType, SVGProps } from 'react'

/** A Lucide icon, or one of ours drawn on Lucide's grid (./icons.tsx). */
export type IconComponent = ComponentType<SVGProps<SVGSVGElement>>

/** 12 only for the Custom colour swatch's pencil and × (Lumia's exception). */
export type IconSize = 12 | 14 | 16 | 20 | 24

const SIZE: Record<IconSize, string> = {
  12: 'w-3 h-3',
  14: 'w-3.5 h-3.5',
  16: 'w-4 h-4',
  20: 'w-5 h-5',
  24: 'w-6 h-6 icon-24',
}

/** Every icon in the app goes through here (Nova › Icons): a Lucide icon at
 *  one of four sizes (14 tags, 16 every icon button, 20, 24), its line
 *  width fixed in screen pixels by `.icon` in index.css. Never pass
 *  strokeWidth. Colour comes from `text-*` on it or its parent.
 *  Licence: resources/licenses/Lucide-ISC.txt. */
export function Icon({ icon: Svg, size = 16, className = '', label }: {
  icon: IconComponent
  size?: IconSize
  className?: string
  /** For an icon that means something on its own; otherwise hidden from
   *  assistive tech (its button carries the name). */
  label?: string
}) {
  return (
    <Svg
      className={`icon shrink-0 ${SIZE[size]} ${className}`}
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
    />
  )
}
