import { useRef, useState } from 'react'
import * as monaco from 'monaco-editor'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '../ui/context-menu'
import { bindingDisplay } from '../../utils/shortcutCatalog'
import { editorRegistry } from '../../utils/editorRegistry'
import { useConfigStore } from '../../store/configStore'
import { PROJECT_PROVIDER } from '../../utils/aiProjectContext'
import { useAgentStore } from '../../store/agentStore'
import { useAiStore } from '../../store/aiStore'
import { useEditorStore } from '../../store/editorStore'
import { useUIStore } from '../../store/uiStore'
import { useNotesStore } from '../../store/notesStore'

const editorCmd = (cmd: string) =>
  window.dispatchEvent(new CustomEvent('editor:command', { detail: cmd }))

// document.execCommand('paste') is blocked in Chromium for security; cut/copy
// also stopped being reliable from non-keyboard events. Drive the active
// Monaco editor directly via navigator.clipboard + executeEdits so the menu
// items actually do what their label says.
function getActiveSelection() {
  const ed = editorRegistry.get()
  if (!ed) return null
  const sel = ed.getSelection()
  const model = ed.getModel()
  if (!sel || !model) return null
  return { ed, sel, model }
}

async function doCut() {
  const ctx = getActiveSelection()
  if (!ctx || ctx.sel.isEmpty()) return
  const text = ctx.model.getValueInRange(ctx.sel)
  try { await navigator.clipboard.writeText(text) } catch { return }
  ctx.ed.executeEdits('contextmenu-cut', [
    { range: ctx.sel, text: '', forceMoveMarkers: true },
  ])
  ctx.ed.focus()
}

async function doCopy() {
  const ctx = getActiveSelection()
  if (!ctx || ctx.sel.isEmpty()) return
  const text = ctx.model.getValueInRange(ctx.sel)
  try { await navigator.clipboard.writeText(text) } catch { /* swallow */ }
  ctx.ed.focus()
}

async function doPaste() {
  const ed = editorRegistry.get()
  if (!ed) return
  let text = ''
  try { text = await navigator.clipboard.readText() } catch { return }
  if (!text) return
  const sel = ed.getSelection() ?? new monaco.Range(1, 1, 1, 1)
  ed.executeEdits('contextmenu-paste', [
    { range: sel, text, forceMoveMarkers: true },
  ])
  ed.focus()
}

function doSelectAll() {
  const ed = editorRegistry.get()
  const model = ed?.getModel()
  if (!ed || !model) return
  ed.setSelection(model.getFullModelRange())
  ed.focus()
}

/**
 * Open the assistant with the selection as its context. The panel's context
 * chip resolves 'selection' against the live editor, so nothing needs to be
 * copied across here: pin the mode and show the panel.
 */
function openAiForSelection() {
  const ctx = getActiveSelection()
  const ai = useAiStore.getState()
  ai.setContextOverride(ctx && !ctx.sel.isEmpty() ? 'selection' : 'auto')
  // Claude reads the selection itself, unless that was turned off in its box.
  useAgentStore.getState().setContextShared(true)
  ai.openPanel()
}

/**
 * Park the current selection in a sticky note. The document is never modified:
 * this is a copy out, not a cut. The note carries the buffer's language so
 * "Open as Tab" later graduates it with the right highlighting.
 */
function sendSelectionToNote() {
  const ctx = getActiveSelection()
  if (!ctx || ctx.sel.isEmpty()) return
  const text = ctx.model.getValueInRange(ctx.sel)
  if (!text) return
  const editorState = useEditorStore.getState()
  const language = editorState.buffers.find((b) => b.id === editorState.activeId)?.language ?? 'plaintext'
  const id = useNotesStore.getState().createNote({ body: text, language })
  if (!id) {
    useUIStore.getState().addToast('Selection too long for a note', 'warn')
    return
  }
  // Reveal Notes without disturbing whichever panel is above it.
  useUIStore.getState().revealNotes()
  useNotesStore.getState().setEditingId(id)
}

interface EditorContextMenuProps {
  children: React.ReactNode
}

export function EditorContextMenu({ children }: EditorContextMenuProps) {
  const shortcuts = useConfigStore((s) => s.shortcuts)
  // Keys as the menus write them (Nova › Keyboard and focus): ⌘X on macOS,
  // Ctrl+X elsewhere, following the user's own bindings.
  const key = (id: string) => bindingDisplay(id, shortcuts)
  const aiEnabled = useConfigStore((s) => s.aiEnabled)
  const isClaude = useConfigStore((s) => s.aiProvider === PROJECT_PROVIDER)
  // Sampled when the menu opens: Monaco's selection can't be read reactively,
  // and by open time the right-click has already settled the selection.
  const [hasSelection, setHasSelection] = useState(false)
  // A command that opens Monaco's own input box (Go to line) runs once the
  // menu has closed: the menu hands focus back on close, which would shut
  // the box again.
  const afterClose = useRef<string | null>(null)
  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (!open) return
        const ctx = getActiveSelection()
        setHasSelection(!!ctx && !ctx.sel.isEmpty())
      }}
    >
      <ContextMenuTrigger asChild>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent
        className="min-w-[200px]"
        onCloseAutoFocus={(e) => {
          const cmd = afterClose.current
          if (!cmd) return
          afterClose.current = null
          e.preventDefault()
          editorRegistry.get()?.focus()
          editorCmd(cmd)
        }}
      >
        <ContextMenuItem onSelect={() => void doCut()}>
          Cut
          <ContextMenuShortcut>{key('edit.cut')}</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void doCopy()}>
          Copy
          <ContextMenuShortcut>{key('edit.copy')}</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void doPaste()}>
          Paste
          <ContextMenuShortcut>{key('edit.paste')}</ContextMenuShortcut>
        </ContextMenuItem>

        <ContextMenuSeparator />

        <ContextMenuItem onSelect={doSelectAll}>
          Select all
          <ContextMenuShortcut>{key('edit.selectAll')}</ContextMenuShortcut>
        </ContextMenuItem>

        <ContextMenuSeparator />

        <ContextMenuItem onSelect={sendSelectionToNote} disabled={!hasSelection}>
          Send selection to note
        </ContextMenuItem>

        {aiEnabled && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={openAiForSelection}>
              {isClaude ? 'Ask Claude about selection' : 'Ask AI about selection'}
              <ContextMenuShortcut>{key('view.aiAssistant')}</ContextMenuShortcut>
            </ContextMenuItem>
          </>
        )}

        <ContextMenuSeparator />

        <ContextMenuItem onSelect={() => { afterClose.current = 'goToLine' }}>
          Go to line…
          <ContextMenuShortcut>{key('search.goToLine')}</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => editorCmd('toggleComment')}>
          Toggle comment
          <ContextMenuShortcut>{key('edit.toggleComment')}</ContextMenuShortcut>
        </ContextMenuItem>

        <ContextMenuSub>
          <ContextMenuSubTrigger>Convert case</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuItem onSelect={() => editorCmd('toUpperCase')}>
              UPPERCASE
              <ContextMenuShortcut>{key('edit.toUpperCase')}</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => editorCmd('toLowerCase')}>
              lowercase
              <ContextMenuShortcut>{key('edit.toLowerCase')}</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => editorCmd('toTitleCase')}>
              Title Case
            </ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>
      </ContextMenuContent>
    </ContextMenu>
  )
}
