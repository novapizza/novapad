import { Columns2, Eye, Plus } from 'lucide-react'
import { Icon } from '../nova/Icon'
import { OnStrip } from '../nova/OnStrip'
import { ICON_BUTTON_FRAME } from '../nova/button-classes'
// The real CHANGELOG.md as the picture's document, so it shows an actual
// project file rather than mock text.
import changelogRaw from '../../../../../CHANGELOG.md?raw'

/**
 * The picture for the 1.5.8 note "Preview buttons on the tab bar": a tab bar
 * with the two buttons, Preview to the side on (the on strip), and the file
 * as source beside its preview. Still (Nova › Motion: nothing moves unless
 * it means something); it used to cycle through the three states.
 */

// A snippet of the changelog, from the first version heading.
const SNIPPET: string[] = (() => {
  const lines = changelogRaw.split('\n')
  const start = Math.max(0, lines.findIndex((l) => l.startsWith('## [')))
  return lines.slice(start, start + 24)
})()

/** Strip inline Markdown for the preview side. */
function stripInline(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[(.+?)\]\([^)]+\)/g, '$1')
}

function SourceView() {
  return (
    <div className="h-full overflow-hidden p-2 font-mono text-[10px] leading-4 text-fg-secondary">
      {SNIPPET.map((line, i) => (
        <div key={i} className="whitespace-pre truncate">{line || ' '}</div>
      ))}
    </div>
  )
}

function RenderedView() {
  return (
    <div className="h-full overflow-hidden p-2 text-[10px] leading-4 space-y-0.5">
      {SNIPPET.map((line, i) => {
        if (line.startsWith('### ')) return <div key={i} className="font-semibold text-fg-secondary pt-0.5">{stripInline(line.slice(4))}</div>
        if (line.startsWith('## ')) return <div key={i} className="text-[11px] font-semibold text-fg">{stripInline(line.slice(3))}</div>
        if (line.startsWith('# ')) return <div key={i} className="text-xs font-semibold text-fg">{stripInline(line.slice(2))}</div>
        if (/^\s*[-*] /.test(line)) {
          return (
            <div key={i} className="flex gap-1 text-fg-secondary">
              <span>•</span>
              <span className="truncate">{stripInline(line.replace(/^\s*[-*] /, ''))}</span>
            </div>
          )
        }
        if (line.trim() === '') return <div key={i} className="h-1" />
        return <div key={i} className="truncate text-fg-secondary">{stripInline(line)}</div>
      })}
    </div>
  )
}

export function PreviewButtonsDemo() {
  return (
    <div className="mt-3 rounded-lg border border-line overflow-hidden" aria-hidden="true">
      <div className="h-[53px] pb-px px-2.5 flex items-center gap-3 bg-toolbar edge-b">
        <span className="relative h-8 px-2.5 inline-flex items-center rounded-lg bg-elevated border border-line text-xs font-medium text-fg">
          CHANGELOG.md
          <OnStrip />
        </span>
        <span className="flex-1" />
        <span className={`${ICON_BUTTON_FRAME} text-fg-secondary`}><Icon icon={Eye} size={16} /></span>
        <span className={`${ICON_BUTTON_FRAME} relative text-fg-secondary`}>
          <Icon icon={Columns2} size={16} />
          <OnStrip />
        </span>
        <span className={`${ICON_BUTTON_FRAME} text-fg-secondary`}><Icon icon={Plus} size={16} /></span>
      </div>
      <div className="h-56 flex bg-content">
        <div className="w-1/2 border-r border-line overflow-hidden"><SourceView /></div>
        <div className="w-1/2 overflow-hidden"><RenderedView /></div>
      </div>
    </div>
  )
}
