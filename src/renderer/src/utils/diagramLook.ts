import type { DiagramLook } from 'merslim'

/* The styles merslim draws Mermaid diagrams in, for Settings › Editor ›
   Markdown. Types only from merslim: the config store loads at startup, and
   merslim itself should load with the Markdown preview. */

/** In menu order. merslim's `default` is called Classic, Mermaid's own name
 *  for it, because NovaPad's default is Modern. */
export const DIAGRAM_LOOK_OPTIONS: { value: DiagramLook; label: string }[] = [
  { value: 'modern', label: 'Modern' },
  { value: 'default', label: 'Classic' },
  { value: 'sketch', label: 'Sketch' },
  { value: 'technical', label: 'Technical' },
  { value: 'presentation', label: 'Presentation' },
]

export const isDiagramLook = (v: unknown): v is DiagramLook => DIAGRAM_LOOK_OPTIONS.some((o) => o.value === v)
