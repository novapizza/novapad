import React from 'react'
import { Bot, ChevronRight, FileText, Globe, ListTodo, LoaderCircle, Pencil, Search, SquareTerminal, Wrench, X } from 'lucide-react'
import type { TimelineItem } from '../../../utils/agentTimeline'
import { patchCount } from '../../../utils/agentTimeline'
import { Icon, type IconComponent } from '../../nova/Icon'

type ToolItem = Extract<TimelineItem, { kind: 'tool' }>

/** Longer than this is cut off in the row, so it's repeated in the fold. */
const MAX_ROW_CHARS = 50

const TOOL_ICONS: Record<string, IconComponent> = {
  Read: FileText,
  Edit: Pencil,
  MultiEdit: Pencil,
  Write: Pencil,
  NotebookEdit: Pencil,
  Bash: SquareTerminal,
  PowerShell: SquareTerminal,
  Grep: Search,
  Glob: Search,
  ToolSearch: Search,
  WebFetch: Globe,
  WebSearch: Globe,
  Agent: Bot,
  Task: Bot,
  TodoWrite: ListTodo
}

/** What the tool is while all is well; a spinner or a red cross when it isn't done or failed. */
function StatusIcon({ item }: { item: ToolItem }): React.ReactElement {
  if (item.status === 'running') return <Icon icon={LoaderCircle} size={14} className="animate-spin text-fg-secondary" label="Running" />
  if (item.status === 'failed') return <Icon icon={X} size={14} className="text-danger-text" label="Failed" />
  return <Icon icon={TOOL_ICONS[item.tool] ?? Wrench} size={14} className="text-fg-tertiary" label="Done" />
}

/** One step Claude took: a 24px line that unfolds to its input and output. */
export function AgentToolRow({ item, onOpenFile }: { item: ToolItem; onOpenFile: (path: string) => void }): React.ReactElement {
  const { path } = item
  const firstLine = item.detail.split('\n')[0]
  const isLong = item.detail !== firstLine || firstLine.length > MAX_ROW_CHARS
  const hasPatch = item.patch.length > 0
  const hasBody = isLong || hasPatch || item.result.length > 0
  const count = patchCount(item.patch)
  return (
    <div className={`min-w-0 ${item.nested ? 'ml-1.5 pl-3 border-l border-line-subtle' : ''}`} data-testid="agent-tool" data-status={item.status}>
      {/* An edit shows what it changed; anything else stays folded. */}
      <details open={hasPatch} className="group/tool">
        <summary className={`flex items-center gap-2 h-6 -mx-1.5 px-1.5 rounded-md text-[11px] font-medium text-fg-secondary list-none ${hasBody ? 'hover:bg-hover-overlay hover:text-fg' : ''}`}>
          <StatusIcon item={item} />
          <span className="shrink-0 max-w-[60%] truncate">{item.title}</span>
          {path ? (
            <button
              type="button"
              className="min-w-0 truncate font-mono text-fg underline decoration-line-strong underline-offset-2 hover:decoration-fg"
              onClick={(e) => {
                e.preventDefault()
                onOpenFile(path)
              }}
            >
              {item.detail}
            </button>
          ) : (
            <span className="min-w-0 truncate font-mono text-fg-tertiary">{firstLine}</span>
          )}
          {hasPatch && (
            <span className="shrink-0 text-[10px] tabular-nums">
              <span className="text-diff-add-text">+{count.added}</span> <span className="text-diff-del-text">−{count.removed}</span>
            </span>
          )}
          {hasBody && (
            <Icon icon={ChevronRight} size={12} className="ml-auto text-fg-tertiary opacity-0 group-hover/tool:opacity-100 group-focus-within/tool:opacity-100 group-open/tool:rotate-90" />
          )}
        </summary>
        {hasBody && (
          <div className="mt-1 mb-2 max-h-[260px] overflow-auto rounded-md bg-toolbar border border-line-subtle font-mono text-[11px] leading-[18px] select-text">
            {isLong && <pre className="px-2.5 py-1.5 whitespace-pre-wrap break-all text-fg-secondary">{item.detail}</pre>}
            {hasPatch ? (
              <Patch lines={item.patch} />
            ) : (
              item.result && (
                <pre className={`px-2.5 py-1.5 whitespace-pre-wrap break-words text-fg-tertiary ${isLong ? 'border-t border-line-subtle' : ''}`}>{item.result}</pre>
              )
            )}
          </div>
        )}
      </details>
    </div>
  )
}

const lineLook = (line: string): string => {
  if (line.startsWith('+')) return 'bg-diff-add text-diff-add-text'
  if (line.startsWith('-')) return 'bg-diff-del text-diff-del-text'
  return 'text-fg-tertiary'
}

/** The changed lines. A hunk's `@@` line only says where, so it becomes a rule between hunks. */
function Patch({ lines }: { lines: string[] }): React.ReactElement {
  return (
    <pre className="py-1 w-max min-w-full" data-testid="agent-patch">
      {lines.map((line, i) =>
        line.startsWith('@@') ? (
          i > 0 && <div key={i} className="my-1 h-px bg-line-subtle" />
        ) : (
          <div key={i} className={`px-2.5 ${lineLook(line)}`}>
            {line || ' '}
          </div>
        )
      )}
    </pre>
  )
}
