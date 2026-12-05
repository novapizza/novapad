import type { SynRole } from '../../utils/themes'

/** A few lines of code in an editor-colour preset's text styles, on the
 *  editor's fill (`content`): the picture on a preset card in Settings ›
 *  Editor colours. The colours are content (design/STYLEGUIDE.md ›
 *  Differs), so they come in as values. */
export function EditorMock({ syn }: { syn: Record<SynRole, string> }) {
  const c = (role: SynRole) => ({ color: syn[role] })
  return (
    <div className="h-full px-2.5 py-2 bg-content font-mono text-[10px] leading-4 text-fg overflow-hidden whitespace-pre">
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
