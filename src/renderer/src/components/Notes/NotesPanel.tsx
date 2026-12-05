import { useCallback, useMemo, useRef } from 'react'
import { Plus, Search, SearchX, StickyNote, X } from 'lucide-react'
import {
  displayTitle,
  sortNotes,
  useNotesStore,
  MAX_NOTE_CHARS,
  SOFT_MAX_NOTES,
  type Note
} from '../../store/notesStore'
import { useUIStore } from '../../store/uiStore'
import { cn } from '../../lib/utils'
import { Icon } from '../nova/Icon'
import { PanelHeader } from '../nova/PanelHeader'
import { EmptyState } from '../nova/Feedback'
import { BARE_ICON_BUTTON, TEXT_FIELD } from '../nova/button-classes'
import { NoteCard } from './NoteCard'

function matches(note: Note, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return displayTitle(note).toLowerCase().includes(q) || note.body.toLowerCase().includes(q)
}

/** A note the user created but never typed into (BR-010): dropped on blur. */
function isUntouched(note: Note | undefined): boolean {
  return !!note && note.body.trim() === '' && note.title.trim() === ''
}

/** Nova's search field: the framed text field, its 16px icon 7px in, a bare
 *  20px × that clears it. Copied from NovaGitX's BranchBar SearchField. */
function SearchField({ value, onChange, placeholder, label, testId }: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  label: string
  testId?: string
}) {
  return (
    <div className="relative">
      <Icon icon={Search} size={16} className="absolute left-[7px] top-1/2 -translate-y-1/2 text-fg-tertiary pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && value) { e.preventDefault(); e.stopPropagation(); onChange('') } }}
        placeholder={placeholder}
        aria-label={label}
        data-testid={testId}
        className={cn(TEXT_FIELD, 'w-full pl-[30px]', value && 'pr-7')}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 inline-flex items-center justify-center rounded-md text-fg-tertiary hover:text-fg"
          data-tip="Clear"
          aria-label="Clear"
        >
          <Icon icon={X} size={14} />
        </button>
      )}
    </div>
  )
}

/** Notes (design/STYLEGUIDE.md › Sidebar › Notes): stacked under the open
 *  sidebar panel, its own header with New and close, Nova's search field,
 *  then the note cards. */
export function NotesPanel({ onClose }: { onClose: () => void }) {
  const notes = useNotesStore((s) => s.notes)
  const filter = useNotesStore((s) => s.filter)
  const editingId = useNotesStore((s) => s.editingId)
  const setFilter = useNotesStore((s) => s.setFilter)
  const setEditingId = useNotesStore((s) => s.setEditingId)

  // The panel is the only place that toasts; the store stays UI-free. The soft
  // caps fire once per session so a user past 500 notes isn't nagged every edit.
  const softCapWarnedRef = useRef(false)

  const visible = useMemo(
    () => sortNotes(notes).filter((n) => matches(n, filter)),
    [notes, filter]
  )

  const handleNew = useCallback(() => {
    const store = useNotesStore.getState()
    const id = store.createNote()
    if (!id) {
      useUIStore.getState().addToast('Note is too long', 'error', {
        detail: `Notes hold up to ${MAX_NOTE_CHARS.toLocaleString('en-US')} characters`
      })
      return
    }
    // Clear the filter, or the brand-new empty note would be filtered out of the
    // list the moment it's created and the user would type into nothing.
    if (store.filter) store.setFilter('')
    store.setEditingId(id)

    if (!softCapWarnedRef.current) {
      const cap = useNotesStore.getState().getCapWarning()
      if (cap.tooMany || cap.tooLarge) {
        softCapWarnedRef.current = true
        useUIStore.getState().addToast(
          cap.tooMany ? `Over ${SOFT_MAX_NOTES} notes` : 'Notes are over 5 MB',
          'warn',
          {
            detail: cap.tooMany
              ? 'Notes still work, but the list gets slow to scan'
              : 'Move long notes into files with Open as tab'
          }
        )
      }
    }
  }, [])

  const discardIfEmpty = useCallback((id: string) => {
    const store = useNotesStore.getState()
    const note = store.notes.find((n) => n.id === id)
    if (isUntouched(note)) store.deleteNote(id)
  }, [])

  const handleCollapse = useCallback(
    (id: string) => {
      setEditingId(null)
      discardIfEmpty(id)
    },
    [discardIfEmpty, setEditingId]
  )

  return (
    <div className="flex flex-col h-full overflow-hidden" data-testid="notes-panel">
      <PanelHeader title="Notes" onClose={onClose}>
        <button
          type="button"
          onClick={handleNew}
          data-testid="notes-new"
          className={BARE_ICON_BUTTON}
          data-tip="New"
          aria-label="New note"
        >
          <Icon icon={Plus} size={16} />
        </button>
      </PanelHeader>

      <div className="shrink-0 px-2.5 pt-2.5">
        <SearchField value={filter} onChange={setFilter} placeholder="Search notes" label="Search notes" testId="notes-filter" />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 flex flex-col gap-2">
        {notes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-6">
            <EmptyState icon={StickyNote} label="No notes yet" className="py-0" />
            {/* Notes sit unencrypted in notes.json: say so where people
                start writing them. */}
            <p className="max-w-[220px] text-center text-xs text-fg-tertiary">
              Notes are saved unencrypted in notes.json. Keep passwords and API keys out of them.
            </p>
          </div>
        ) : visible.length === 0 ? (
          <EmptyState icon={SearchX} label="No matching notes" />
        ) : (
          visible.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              expanded={editingId === note.id}
              onExpand={() => setEditingId(note.id)}
              onCollapse={() => handleCollapse(note.id)}
              onDiscardIfEmpty={() => discardIfEmpty(note.id)}
            />
          ))
        )}
      </div>
    </div>
  )
}
