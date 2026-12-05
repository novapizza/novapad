import type { NoteColor } from '../../store/notesStore'

/**
 * Note tints (design/STYLEGUIDE.md › Extra colours): content colours, the
 * user's pick per note, fixed whatever the theme picks. Values live once in
 * styles/tailwind.css (`--color-note-*`, light and dark), so a mode switch
 * repaints at once. 'default' is the card's own `toolbar` fill (Nova › Cards).
 */
export const NOTE_BG: Record<NoteColor, string> = {
  default: 'bg-toolbar',
  yellow: 'bg-[var(--color-note-yellow)]',
  green: 'bg-[var(--color-note-green)]',
  blue: 'bg-[var(--color-note-blue)]',
  pink: 'bg-[var(--color-note-pink)]',
  purple: 'bg-[var(--color-note-purple)]'
}

export interface NoteSwatch {
  color: NoteColor
  label: string
  /** The swatch's colour, for swatchFill() (lib/swatch.ts). */
  fill: string
}

export const NOTE_SWATCHES: NoteSwatch[] = [
  { color: 'default', label: 'Default', fill: 'var(--color-toolbar)' },
  { color: 'yellow', label: 'Yellow', fill: 'var(--color-note-yellow)' },
  { color: 'green', label: 'Green', fill: 'var(--color-note-green)' },
  { color: 'blue', label: 'Blue', fill: 'var(--color-note-blue)' },
  { color: 'pink', label: 'Pink', fill: 'var(--color-note-pink)' },
  { color: 'purple', label: 'Purple', fill: 'var(--color-note-purple)' }
]
