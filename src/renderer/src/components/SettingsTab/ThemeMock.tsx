import type { CSSProperties } from 'react'
import type { SynRole } from '../../utils/themes'

/** A few lines of code in an editor-colour preset's text styles, on the
 *  editor's fill (`content`): the picture on a preset card in Settings ›
 *  Editor colours. The colours are content (design/STYLEGUIDE.md ›
 *  Differs), so they come in as values. */
export function EditorMock({ syn, styles, background, foreground }: {
  syn: Record<SynRole, string>
  /** A VS Code theme's font styles per text style (italic, bold,
   *  underline); absent for NovaPad colours. */
  styles?: Partial<Record<SynRole, string>> | null
  /** A theme's own editor fill and plain-text colour, when the card shows
   *  a theme of the other mode than the one on screen. */
  background?: string
  foreground?: string
}) {
  const c = (role: SynRole): CSSProperties => {
    const st = styles?.[role] ?? ''
    return {
      color: syn[role],
      ...(st.includes('italic') ? { fontStyle: 'italic' } : {}),
      ...(st.includes('bold') ? { fontWeight: 700 } : {}),
      ...(st.includes('underline') || st.includes('strikethrough')
        ? { textDecoration: [st.includes('underline') && 'underline', st.includes('strikethrough') && 'line-through'].filter(Boolean).join(' ') }
        : {}),
    }
  }
  return (
    <div className="h-full px-2.5 py-2 bg-content font-mono text-[10px] leading-4 text-fg overflow-hidden whitespace-pre" style={{ ...(background ? { background } : {}), ...(foreground ? { color: foreground } : {}) }}>
      <div style={c('comment')}>{'// Nova'}</div>
      <div>
        <span style={c('keyword')}>const</span> n <span style={c('punctuation')}>=</span> <span style={c('string')}>&quot;pad&quot;</span>
      </div>
      <div>
        <span style={c('keyword')}>function</span> <span style={c('function')}>run</span>
        <span style={c('punctuation')}>(</span>x<span style={c('punctuation')}>:</span> <span style={c('type')}>Size</span>
        <span style={c('punctuation')}>)</span>
      </div>
      <div>
        {'  '}<span style={c('keyword')}>return</span> <span style={c('number')}>42</span> <span style={c('punctuation')}>||</span> <span style={c('literal')}>null</span>
      </div>
    </div>
  )
}

/** A preset as a framed option card (Nova › Cards): the picture on the
 *  editor's fill, the name under a line edge at the Item rank; the pick
 *  wears the selection ring. */
export function PresetCard({ name, selected, syn, styles, background, foreground, onPick }: {
  name: string
  selected: boolean
  syn: Record<SynRole, string>
  /** The theme's font styles (a VS Code theme). */
  styles?: Partial<Record<SynRole, string>> | null
  /** The preset's own editor background (a bundled VS Code theme). */
  background?: string
  /** Plain text on it: the text colour of the preset's mode. */
  foreground?: string
  onPick: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      className="group/card relative rounded-lg bg-toolbar overflow-hidden text-left"
    >
      <div className="h-[76px]"><EditorMock syn={syn} styles={styles} background={background} foreground={foreground} /></div>
      <div className="border-t border-line px-2.5 py-2 text-[11px] font-semibold text-fg truncate">{name}</div>
      {/* The edge over the picture, inside the card (Nova › Lines and depth). */}
      <span
        aria-hidden
        className={`absolute inset-0 rounded-lg pointer-events-none ${
          selected ? 'selection-ring' : 'ring-1 ring-inset ring-line group-hover/card:ring-line-strong'
        }`}
      />
    </button>
  )
}
