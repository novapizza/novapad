import { getDiagramTheme, parseToIR, svgFromIR } from 'merslim'
import { isDiagramLook } from '../../utils/diagramLook'

/** On a drawn diagram's wrapper: its Mermaid source and the look it has. */
export const DIAGRAM_SOURCE_ATTR = 'data-diagram-source'
export const DIAGRAM_LOOK_ATTR = 'data-diagram-look'

/**
 * The preview's HTML for export. Exported pages are white, so diagrams drawn
 * for dark mode are drawn again in light colours, on a copy: the preview
 * itself doesn't change. The diagram attributes stay out of the export.
 */
export async function htmlWithLightDiagrams(root: HTMLElement, dark: boolean): Promise<string> {
  const copy = root.cloneNode(true) as HTMLElement
  const diagrams = [...copy.querySelectorAll<HTMLElement>(`[${DIAGRAM_SOURCE_ATTR}]`)]
  await Promise.all(diagrams.map(async (el) => {
    const source = el.getAttribute(DIAGRAM_SOURCE_ATTR) ?? ''
    const look = el.getAttribute(DIAGRAM_LOOK_ATTR)
    el.removeAttribute(DIAGRAM_SOURCE_ATTR)
    el.removeAttribute(DIAGRAM_LOOK_ATTR)
    const card = el.querySelector('svg')?.parentElement
    if (!dark || !card) return
    const parsed = await parseToIR(source)
    if (!parsed.ok) return
    card.innerHTML = svgFromIR(parsed.ir, {
      dark: false,
      look: isDiagramLook(look) ? look : undefined,
      accent: parsed.accent,
      highlight: parsed.highlight,
    })
    card.style.background = getDiagramTheme(false).canvasBg
  }))
  return copy.innerHTML
}
