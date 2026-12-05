// NovaPad: copied from NovaGitX (src/renderer/components/nova, lib) on 2026-12-05.
import type { SVGProps } from 'react'

/* Icons of our own on Lucide's grid (24 units, round caps and joins). Line
   width comes from `.icon` in index.css like every other icon. */

/** Lucide's moon slimmed a little: copied from Lumia's Icon.tsx (MoonSlim,
 *  Jasper's pick, 2026-11-21) for the top bar's theme button. */
export function MoonSlim(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M20.98 12.597A9 9 0 1 1 11.403 3.02A6.773 6.773 0 1 0 20.98 12.597Z" />
    </svg>
  )
}
