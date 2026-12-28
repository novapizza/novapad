import React, { useState } from 'react'
import { Check, ChevronDown, FolderX, Pencil, Save, Trash2 } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { useWorkspaces } from '../../hooks/useWorkspaces'
import { Icon } from '../nova/Icon'
import { TEXT_FIELD } from '../nova/button-classes'
import { cn } from '../../lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '../ui/dropdown-menu'

const MAX_NAME_CHARS = 120

/** The trigger: BARE_ICON_BUTTON's look, widened to carry a label. */
const TRIGGER =
  'h-8 max-w-[160px] px-2 inline-flex items-center gap-1 rounded-lg flex-shrink min-w-0 border border-transparent text-xs font-medium text-fg-secondary hover:bg-toolbar-hover hover:border-line-subtle hover:text-fg'

/** The File browser header's workspace switcher: load a saved workspace, or
 *  save, rename, delete or close the current one. */
export function WorkspaceMenu(): React.ReactElement {
  const { saved, active, dirty, save, saveAs, rename, remove, load, close } = useWorkspaces()
  const hasFolders = useUIStore((s) => s.workspaceFolders.length > 0)
  const [open, setOpen] = useState(false)
  const [naming, setNaming] = useState<'saveAs' | 'rename' | null>(null)

  const onOpenChange = (next: boolean): void => {
    setOpen(next)
    if (!next) setNaming(null)
  }

  const keepOpen = (mode: 'saveAs' | 'rename') => (e: Event): void => {
    e.preventDefault()
    setNaming(mode)
  }

  const onLoad = async (id: string): Promise<void> => {
    if (id === active?.id && !dirty) return
    if (active && dirty) {
      const ok = await window.api.dialog.confirm(
        'Discard unsaved workspace changes?',
        `The folders added to or removed from ${active.name} since it was saved will be lost.`,
        'Discard'
      )
      if (!ok) return
    }
    load(id)
  }

  const label = active?.name ?? 'Workspace'

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={TRIGGER}
          data-tip={dirty && hasFolders ? 'Workspace has unsaved changes' : 'Workspaces'}
          aria-label={`Workspace: ${label}${dirty ? ' (unsaved)' : ''}`}
          data-testid="workspace-menu"
        >
          <span className="truncate" data-testid="workspace-name">{label}</span>
          {dirty && <span data-testid="workspace-dirty" aria-hidden>•</span>}
          <Icon icon={ChevronDown} size={14} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[260px]" align="start">
        {saved.length === 0 && <DropdownMenuItem disabled>No saved workspaces</DropdownMenuItem>}
        {saved.map((w) => (
          <DropdownMenuItem key={w.id} icon={w.id === active?.id ? Check : undefined} onSelect={() => void onLoad(w.id)} data-testid="workspace-item">
            <span className="min-w-0 flex-1 truncate">{w.name}</span>
            <span className="shrink-0 text-[10px] text-fg-tertiary">{w.folders.length === 1 ? '1 folder' : `${w.folders.length} folders`}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {naming ? (
          <NameInput
            label={naming === 'saveAs' ? 'Workspace name' : 'New name'}
            initial={naming === 'rename' ? active?.name ?? '' : ''}
            onCancel={() => setNaming(null)}
            onCommit={async (name) => {
              const err = naming === 'rename' && active ? await rename(active.id, name) : await saveAs(name)
              if (!err) onOpenChange(false)
              return err
            }}
          />
        ) : (
          <>
            <DropdownMenuItem
              icon={Save}
              disabled={!hasFolders || !dirty}
              onSelect={active ? () => void save() : keepOpen('saveAs')}
            >
              Save
            </DropdownMenuItem>
            <DropdownMenuItem icon={Save} disabled={!hasFolders} onSelect={keepOpen('saveAs')}>Save as…</DropdownMenuItem>
            <DropdownMenuItem icon={Pencil} disabled={!active} onSelect={keepOpen('rename')}>Rename…</DropdownMenuItem>
            <DropdownMenuItem icon={Trash2} danger disabled={!active} onSelect={() => active && void remove(active.id)}>Delete</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem icon={FolderX} disabled={!hasFolders} onSelect={close}>Close workspace</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Inline name field (Electron has no working window.prompt()). Enter commits,
 *  Escape cancels; a rejected name keeps the field with the reason under it. */
function NameInput({ label, initial, onCommit, onCancel }: {
  label: string
  initial: string
  onCommit: (name: string) => Promise<string | null>
  onCancel: () => void
}): React.ReactElement {
  const [value, setValue] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="px-1.5 py-1">
      <input
        autoFocus
        value={value}
        maxLength={MAX_NAME_CHARS}
        aria-label={label}
        placeholder={label}
        spellCheck={false}
        autoComplete="off"
        onFocus={(e) => e.target.select()}
        onChange={(e) => { setValue(e.target.value); setError(null) }}
        onKeyDown={(e) => {
          // The menu would take letters as a search and Escape as "close".
          e.stopPropagation()
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') {
            e.preventDefault()
            void onCommit(value).then(setError)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
        }}
        className={cn(TEXT_FIELD, 'w-full', error && 'border-danger-text')}
        data-testid="workspace-name-input"
      />
      {error && <p className="mt-1 text-[10px] text-danger-text" role="alert" data-testid="workspace-name-error">{error}</p>}
    </div>
  )
}
