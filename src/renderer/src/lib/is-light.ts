// NovaPad: copied from NovaGitX on 2026-12-05.
// Copied from Lumia's src/lib/is-light.ts on 2026-12-05 (Nova › Custom themes). Keep it in step with Lumia's.
/** A colour light enough to need a dark icon on it (relative luminance).
 *  The pencil on every Custom swatch (toolbar, Settings, Background panel)
 *  goes black on a light colour, white on a dark one. */
export function isLight(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return false
  const n = parseInt(m[1], 16)
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return L > 0.4
}
