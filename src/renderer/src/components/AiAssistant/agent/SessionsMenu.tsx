import React, { useState } from 'react'
import { Archive, History, Pencil } from 'lucide-react'
import type { AgentSessionSummary } from '../../../../../shared/claudeAgent'
import { useAgentChat, useAgentStore } from '../../../store/agentStore'
import { useUIStore } from '../../../store/uiStore'
import { Icon } from '../../nova/Icon'
import { BARE_ICON_BUTTON, BARE_ROW_BUTTON, BUTTON } from '../../nova/button-classes'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu'

const MAX_TITLE_CHARS = 200

/** Past conversations in this folder: open, rename (F2) or archive (Delete) one. */
export function SessionsMenu(): React.ReactElement {
  const sessions = useAgentStore((s) => s.sessions)
  const currentId = useAgentChat((c) => c.timeline.sessionId)
  const { loadSessions, openSession, renameSession } = useAgentStore.getState()
  const [renamingId, setRenamingId] = useState<string | null>(null)

  const onOpenChange = (isOpen: boolean): void => {
    setRenamingId(null)
    if (isOpen) void loadSessions()
  }

  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button type="button" className={BARE_ICON_BUTTON} data-tip="Past conversations" aria-label="Past conversations" data-testid="agent-history">
          <Icon icon={History} size={16} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[320px]">
        {sessions.length === 0 && <DropdownMenuItem disabled>No conversations in this folder</DropdownMenuItem>}
        {sessions.map((s) =>
          s.id === renamingId ? (
            <TitleInput
              key={s.id}
              title={s.title}
              onDone={(title) => {
                setRenamingId(null)
                if (title && title !== s.title) void renameSession(s.id, title)
              }}
            />
          ) : (
            <SessionRow key={s.id} session={s} isCurrent={s.id === currentId} onOpen={() => void openSession(s.id)} onRename={() => setRenamingId(s.id)} />
          )
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function SessionRow({ session, isCurrent, onOpen, onRename }: {
  session: AgentSessionSummary
  isCurrent: boolean
  onOpen: () => void
  onRename: () => void
}): React.ReactElement {
  const act = (run: () => void) => (e: React.SyntheticEvent): void => {
    // Not a click on the row, which would open the conversation.
    e.preventDefault()
    e.stopPropagation()
    run()
  }
  const archive = (): void => void archiveWithUndo(session)
  return (
    <DropdownMenuItem
      onSelect={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'F2') act(onRename)(e)
        else if (e.key === 'Delete' || e.key === 'Backspace') act(archive)(e)
      }}
    >
      <span className={`min-w-0 flex-1 truncate ${isCurrent ? 'text-accent-text' : ''}`}>{session.title}</span>
      <span className="shrink-0 text-[10px] text-fg-tertiary">{new Date(session.lastModified).toLocaleDateString()}</span>
      <button type="button" tabIndex={-1} className={BARE_ROW_BUTTON} onPointerUp={(e) => e.stopPropagation()} onClick={act(onRename)} data-tip="Rename (F2)" aria-label={`Rename ${session.title}`} data-testid="agent-rename">
        <Icon icon={Pencil} size={14} />
      </button>
      <button type="button" tabIndex={-1} className={BARE_ROW_BUTTON} onPointerUp={(e) => e.stopPropagation()} onClick={act(archive)} data-tip="Archive (Delete)" aria-label={`Archive ${session.title}`} data-testid="agent-archive">
        <Icon icon={Archive} size={14} />
      </button>
    </DropdownMenuItem>
  )
}

function TitleInput({ title, onDone }: { title: string; onDone: (title: string | null) => void }): React.ReactElement {
  const [value, setValue] = useState(title)
  return (
    <input
      autoFocus
      value={value}
      maxLength={MAX_TITLE_CHARS}
      aria-label="Conversation name"
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => onDone(null)}
      onKeyDown={(e) => {
        // The menu would take letters as a search and Escape as "close".
        e.stopPropagation()
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter') onDone(value.trim() || null)
        else if (e.key === 'Escape') {
          e.preventDefault()
          onDone(null)
        }
      }}
      className="w-full h-8 px-2.5 rounded-lg bg-elevated border border-line text-xs text-fg"
      data-testid="agent-rename-input"
    />
  )
}

async function archiveWithUndo({ id, title }: AgentSessionSummary): Promise<void> {
  const { archiveSession } = useAgentStore.getState()
  if (!(await archiveSession(id, true))) return
  useUIStore.getState().addToast('Conversation archived', 'success', {
    detail: title,
    action: (
      <button type="button" className={BUTTON} onClick={() => void archiveSession(id, false)}>
        Undo
      </button>
    )
  })
}
