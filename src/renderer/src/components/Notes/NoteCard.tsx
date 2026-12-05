import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import { MoreHorizontal, Pin, PinOff, Trash2, TextCursorInput, SquarePlus } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '../ui/dropdown-menu'
import { cn } from '../../lib/utils'
import { editorRegistry } from '../../utils/editorRegistry'
import { useEditorStore } from '../../store/editorStore'
import { useConfigStore } from '../../store/configStore'
import { displayTitle, useNotesStore, type Note } from '../../store/notesStore'
import { Icon } from '../nova/Icon'
import { BUTTON, ICON_BUTTON } from '../nova/button-classes'
import { SWATCH_ROW, swatchClass, swatchFill } from '../../lib/swatch'
import { NOTE_BG, NOTE_SWATCHES } from './noteColors'

/** A card's hover button on a tinted card: 24px, bare, shown while the card
 *  is under the pointer, while its menu is open, or with keyboard focus.
 *  Its hover fill is the see-through hover-overlay, so it works on every
 *  tint (Nova › Cards, a card's hover buttons, adapted to content fills). */
const CARD_MENU_BUTTON =
  'invisible group-hover:visible focus-visible:visible data-[state=open]:visible shrink-0 w-6 h-6 inline-flex items-center justify-center rounded-md border border-transparent text-fg-secondary hover:text-fg hover:border-line-subtle hover:bg-hover-overlay data-[state=open]:text-fg'

/** Expanded textarea grows with its content up to this share of the viewport,
 *  then scrolls internally rather than pushing the list off-screen. */
const MAX_TEXTAREA_VH = 40

/** Body text past the first non-empty line: what the collapsed card previews
 *  under the derived title. Empty when the note is a single line. */
function bodyAfterFirstLine(body: string): string {
  const lines = body.split('\n')
  const firstContent = lines.findIndex((l) => l.trim().length > 0)
  if (firstContent === -1) return ''
  return lines.slice(firstContent + 1).join('\n').trim()
}

interface NoteCardProps {
  note: Note
  expanded: boolean
  onExpand: () => void
  onCollapse: () => void
  /** Called on blur when the note is still completely untouched (BR-010). */
  onDiscardIfEmpty: () => void
}

export function NoteCard({ note, expanded, onExpand, onCollapse, onDiscardIfEmpty }: NoteCardProps) {
  const { updateNote, deleteNote, togglePin } = useNotesStore()
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  // While the overflow menu is open, a click anywhere on the card is the user
  // dismissing the menu, never a request to expand the note.
  const [menuOpen, setMenuOpen] = useState(false)

  // Insert at Cursor needs a real, writable file buffer behind the editor.
  const activeId = useEditorStore((s) => s.activeId)
  const buffers = useEditorStore((s) => s.buffers)
  const activeBuffer = buffers.find((b) => b.id === activeId)
  const canInsert = !!activeBuffer && activeBuffer.kind === 'file' && !activeBuffer.isReadOnly

  const title = displayTitle(note)

  // Grow to fit, capped. Runs before paint so there's no visible jump.
  useLayoutEffect(() => {
    const el = textareaRef.current
    if (!expanded || !el) return
    el.style.height = 'auto'
    const cap = window.innerHeight * (MAX_TEXTAREA_VH / 100)
    el.style.height = `${Math.min(el.scrollHeight, cap)}px`
  }, [expanded, note.body])

  // Focus the body as soon as the card expands, so `+ New` and
  // "Send Selection to Note" both land the caret in the text (US-006).
  useEffect(() => {
    if (!expanded) return
    const el = textareaRef.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [expanded])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Escape') {
        // stopPropagation so Esc collapses the note only: it must not reach the
        // app-level handlers that close Find & Replace / Quick Open / overlays.
        e.preventDefault()
        e.stopPropagation()
        onCollapse()
        return
      }
      if (e.key === 'Tab') {
        // A note body is plain text; a literal tab is more useful here than
        // moving focus out of the textarea (US-007).
        e.preventDefault()
        const el = e.currentTarget
        const start = el.selectionStart
        const end = el.selectionEnd
        const next = `${el.value.slice(0, start)}\t${el.value.slice(end)}`
        updateNote(note.id, { body: next })
        // Restore the caret after React re-renders the controlled value.
        requestAnimationFrame(() => {
          if (textareaRef.current) textareaRef.current.setSelectionRange(start + 1, start + 1)
        })
      }
    },
    [note.id, onCollapse, updateNote]
  )

  const handleDelete = useCallback(async () => {
    // Native dialog only, window.confirm() freezes the renderer's message loop
    // and leaves Monaco permanently unresponsive (BR-006).
    const ok = await window.api.dialog.confirm('Delete this note?', `${title}\n\nYou can't undo this.`, 'Delete')
    if (ok) deleteNote(note.id)
  }, [deleteNote, note.id, title])

  /** Insert the body over the current selection. An empty selection is a
   *  zero-width range, so "insert at cursor" and "replace selection" are one
   *  code path. A single executeEdits call is a single undo step (US-010).
   *
   *  pushUndoStop() first: without it Monaco appends the insert to whatever
   *  undo element is still open, so one Ctrl+Z would revert the insert AND the
   *  text the user had just been typing. */
  const handleInsertAtCursor = useCallback(() => {
    const editor = editorRegistry.get()
    if (!editor) return
    const sel = editor.getSelection()
    if (!sel) return
    editor.pushUndoStop()
    editor.executeEdits('notes-insert', [{ range: sel, text: note.body, forceMoveMarkers: true }])
    editor.pushUndoStop()
    editor.focus()
  }, [note.body])

  /** Graduate the note into an ordinary untitled buffer. The note is retained:
   *  the tab is a snapshot and the two diverge from here by design. */
  const handleOpenAsTab = useCallback(() => {
    const id = useEditorStore.getState().addBuffer({
      filePath: null,
      title,
      content: note.body,
      isDirty: true,
      encoding: 'UTF-8',
      hasBom: false,
      eol: useConfigStore.getState().defaultEol,
      language: note.language,
      mtime: 0,
      viewState: null,
      savedViewState: null,
      bookmarks: [],
      loaded: true,
      missing: false,
      isLargeFile: false
    })
    useEditorStore.getState().setActive(id)
  }, [note.body, note.language, title])

  const overflowMenu = (
    // menuOpen feeds the guard on the collapsed card's onClick. Without it,
    // the click that dismisses this menu falls through to the card and
    // re-expands the note every time the user picks Pin, a colour, or
    // cancels a Delete. stopPropagation on the trigger doesn't cover it,
    // because the fall-through click's target is the card itself.
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Note actions"
          data-tip="More"
          className={CARD_MENU_BUTTON}
          onClick={(e) => e.stopPropagation()}
        >
          <Icon icon={MoreHorizontal} size={16} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem icon={note.pinned ? PinOff : Pin} onSelect={() => togglePin(note.id)}>
          {note.pinned ? 'Unpin' : 'Pin to top'}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Colour</DropdownMenuLabel>
        {/* Nova's colour swatches: 24px circles gap-1.5, the pick an accent
            ring (lib/swatch.ts). Each is a menu item, so the arrow keys
            reach it and a pick closes the menu. */}
        <DropdownMenuPrimitive.RadioGroup
          value={note.color}
          onValueChange={(v) => updateNote(note.id, { color: v as Note['color'] })}
          className={cn(SWATCH_ROW, 'px-2.5 pt-0.5 pb-1.5')}
          aria-label="Colour"
        >
          {NOTE_SWATCHES.map((s) => (
            <DropdownMenuPrimitive.RadioItem key={s.color} value={s.color} asChild>
              <button
                type="button"
                aria-label={s.label}
                data-tip={s.label}
                className={cn(swatchClass(note.color === s.color, 'elevated'), 'outline-none data-[highlighted]:border-line-strong')}
                style={{ background: swatchFill(s.fill) }}
              />
            </DropdownMenuPrimitive.RadioItem>
          ))}
        </DropdownMenuPrimitive.RadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem icon={Trash2} danger onSelect={() => void handleDelete()}>
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  // The card (Nova › Cards): its tint as the fill (content colour), an inset
  // line edge that steps to line-strong under the pointer, px-2.5 py-2, the
  // title at the Item rank and the text at the Body rank.
  const header = (
    <div className="flex items-center gap-1.5 min-h-6">
      {note.pinned && <Icon icon={Pin} size={14} className="text-fg-tertiary" label="Pinned" />}
      <span className="flex-1 truncate text-[11px] font-semibold text-fg">{title}</span>
      {overflowMenu}
    </div>
  )

  if (!expanded) {
    // The title already shows the first non-empty body line, so the preview is
    // everything after it, repeating the title line would just be noise, and a
    // one-line note gets no preview at all.
    const preview = bodyAfterFirstLine(note.body)
    return (
      <div
        data-testid="note-card"
        className={cn(
          'group shrink-0 rounded-lg px-2.5 py-2 ring-1 ring-inset ring-line hover:ring-line-strong',
          NOTE_BG[note.color]
        )}
        onClick={() => { if (!menuOpen) onExpand() }}
      >
        {header}
        {preview && (
          <div className="mt-0.5 text-xs text-fg-secondary line-clamp-2 whitespace-pre-wrap break-words">
            {preview}
          </div>
        )}
      </div>
    )
  }

  // Open for editing: the selected card's inset accent ring.
  return (
    <div
      data-testid="note-card"
      className={cn('group shrink-0 rounded-lg px-2.5 py-2 selection-ring', NOTE_BG[note.color])}
    >
      {header}

      <textarea
        ref={textareaRef}
        data-testid="note-body"
        value={note.body}
        spellCheck={false}
        placeholder="Type a note"
        aria-label="Note text"
        // The store debounces the write; the controlled value itself is never
        // debounced or typing would feel laggy.
        onChange={(e) => updateNote(note.id, { body: e.target.value })}
        onKeyDown={handleKeyDown}
        onBlur={onDiscardIfEmpty}
        className="mt-1 w-full resize-none bg-transparent text-xs text-fg placeholder:text-fg-tertiary outline-none focus-visible:outline-none"
      />

      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          disabled={!canInsert}
          onClick={handleInsertAtCursor}
          className={ICON_BUTTON}
          data-tip="Insert"
          aria-label="Insert at cursor"
        >
          <Icon icon={TextCursorInput} size={16} />
        </button>
        <button
          type="button"
          onClick={handleOpenAsTab}
          className={ICON_BUTTON}
          data-tip="New tab"
          aria-label="Open as tab"
        >
          <Icon icon={SquarePlus} size={16} />
        </button>
        <button type="button" onClick={onCollapse} className={cn(BUTTON, 'ml-auto')}>
          Done
        </button>
      </div>
    </div>
  )
}
