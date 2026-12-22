import { useLayoutEffect, useRef, useState } from 'react'
import {
  FilePlus, FolderOpen, Save, SaveAll, FileX,
  Scissors, Copy, Clipboard,
  Undo2, Redo2,
  Search, Replace,
  ZoomIn, ZoomOut, RotateCcw,
  IndentIncrease, IndentDecrease, MessageSquare,
  ArrowUpDown, Eraser,
  Files, ListTree, Map as MapIcon, StickyNote, Sparkles, Ellipsis,
} from 'lucide-react'
import { editorRegistry } from '../../utils/editorRegistry'
import { useUIStore } from '../../store/uiStore'
import { useConfigStore } from '../../store/configStore'
import { useAiStore } from '../../store/aiStore'
import { useAiPanelUsable } from '../../hooks/useAiPanelUsable'
import { PROJECT_PROVIDER } from '../../utils/aiProjectContext'
import { runCommand } from '../../commands/registry'
import { bindingDisplay } from '../../utils/shortcutCatalog'
import { Icon, type IconComponent } from '../nova/Icon'
import { ClaudeLogo } from '../nova/icons'
import { OnStrip } from '../nova/OnStrip'
import { TOOL_BUTTON, TOOL_TEXT_BUTTON } from '../nova/button-classes'
import { zoomItemsEnabled } from '../../../../shared/interfaceSize'
import { useInterfaceSizeStore } from '../../store/interfaceSizeStore'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuShortcut, DropdownMenuTrigger,
} from '../ui/dropdown-menu'

interface ToolbarProps {
  onNew: () => void
  onOpen: () => void
  onSave: () => void
  onSaveAll: () => void
  onFind: () => void
  onReplace: () => void
  onClose: () => void
}

interface ToolbarItem {
  icon: IconComponent
  /** The tooltip: one word, two where one can't name it. */
  tip: string
  /** The More menu's row and the aria-label. */
  label: string
  /** Command whose current key the tooltip and menu show. */
  command?: string
  action: () => void
  on?: boolean
  /** Greyed out: clicking would change nothing (zoom at the ends). */
  disabled?: boolean
}

/** Open the sidebar to a specific panel, or close it if that panel is already showing. */
function toggleSidebarPanel(panel: 'files' | 'functions' | 'docmap') {
  const ui = useUIStore.getState()
  if (ui.showSidebar && ui.sidebarPanel === panel) {
    ui.setShowSidebar(false)
  } else {
    ui.setSidebarPanel(panel)
    ui.setShowSidebar(true)
  }
}

function editorCommand(command: string) {
  // Whole-window zoom is handled globally in App.tsx and must work even with no
  // active editor — route it through the shared editor:command event and bail
  // before the editor guard below.
  if (command === 'zoomIn' || command === 'zoomOut' || command === 'zoomReset') {
    window.dispatchEvent(new CustomEvent('editor:command', { detail: command }))
    return
  }
  const editor = editorRegistry.get()
  if (!editor) return
  switch (command) {
    case 'indentLines': editor.trigger('keyboard', 'editor.action.indentLines', {}); break
    case 'outdentLines': editor.trigger('keyboard', 'editor.action.outdentLines', {}); break
    case 'toggleComment': editor.getAction('editor.action.commentLine')?.run(); break
    case 'sortLinesAsc': editor.getAction('editor.action.sortLinesAscending')?.run(); break
    case 'trimTrailingWhitespace': editor.getAction('editor.action.trimTrailingWhitespace')?.run(); break
  }
}

// Sizes from TOOL_BUTTON and the bar's classes, for the fold.
const BUTTON_W = 28
const BUTTON_GAP = 0 // buttons touch, so their hover fills meet
const GROUP_GAP = 12 // gap-3
const PAD_X = 10 // px-2.5
const groupWidth = (n: number) => n * BUTTON_W + (n - 1) * BUTTON_GAP

/**
 * The toolbar under the top bar (design/STYLEGUIDE.md › Toolbar): NovaPad's
 * reduced TOOL_BUTTONs, 33px, groups gap-3. Every button stays reachable:
 * when the bar runs short of room, groups fold into More from the right,
 * measured at every width.
 */
export function Toolbar({ onNew, onOpen, onSave, onSaveAll, onFind, onReplace, onClose }: ToolbarProps) {
  const shortcuts = useConfigStore((s) => s.shortcuts)
  const showSidebar = useUIStore((s) => s.showSidebar)
  const sidebarPanel = useUIStore((s) => s.sidebarPanel)
  const showNotes = useUIStore((s) => s.showNotes)
  const zoomEnabled = zoomItemsEnabled(useInterfaceSizeStore((s) => s.size))
  const panelOn = (p: string) => showSidebar && sidebarPanel === p
  const ev = (detail: string) => () => window.dispatchEvent(new CustomEvent('editor:command', { detail }))

  const groups: ToolbarItem[][] = [
    // The File browser, first so it folds last (Jasper, 2026-12-05).
    [
      { icon: Files, tip: 'Files', label: 'File browser', command: 'view.toggleSidebar', action: () => toggleSidebarPanel('files'), on: panelOn('files') },
    ],
    [
      { icon: FilePlus, tip: 'New', label: 'New file', command: 'file.new', action: onNew },
      { icon: FolderOpen, tip: 'Open', label: 'Open…', command: 'file.open', action: onOpen },
      { icon: Save, tip: 'Save', label: 'Save', command: 'file.save', action: onSave },
      { icon: SaveAll, tip: 'Save all', label: 'Save all', command: 'file.saveAll', action: onSaveAll },
      { icon: FileX, tip: 'Close', label: 'Close', command: 'file.close', action: onClose },
    ],
    [
      { icon: Undo2, tip: 'Undo', label: 'Undo', command: 'edit.undo', action: ev('undo') },
      { icon: Redo2, tip: 'Redo', label: 'Redo', command: 'edit.redo', action: ev('redo') },
    ],
    [
      { icon: Scissors, tip: 'Cut', label: 'Cut', command: 'edit.cut', action: () => document.execCommand('cut') },
      { icon: Copy, tip: 'Copy', label: 'Copy', command: 'edit.copy', action: () => document.execCommand('copy') },
      { icon: Clipboard, tip: 'Paste', label: 'Paste', command: 'edit.paste', action: () => document.execCommand('paste') },
    ],
    [
      { icon: Search, tip: 'Find', label: 'Find…', command: 'search.find', action: onFind },
      { icon: Replace, tip: 'Replace', label: 'Replace…', command: 'search.replace', action: onReplace },
    ],
    [
      { icon: ZoomIn, tip: 'Zoom in', label: 'Zoom in', command: 'view.zoomIn', action: () => editorCommand('zoomIn'), disabled: !zoomEnabled.zoomIn },
      { icon: ZoomOut, tip: 'Zoom out', label: 'Zoom out', command: 'view.zoomOut', action: () => editorCommand('zoomOut'), disabled: !zoomEnabled.zoomOut },
      { icon: RotateCcw, tip: 'Reset zoom', label: 'Reset zoom', command: 'view.zoomReset', action: () => editorCommand('zoomReset'), disabled: !zoomEnabled.zoomReset },
    ],
    [
      { icon: IndentIncrease, tip: 'Indent', label: 'Indent', action: () => editorCommand('indentLines') },
      { icon: IndentDecrease, tip: 'Outdent', label: 'Outdent', action: () => editorCommand('outdentLines') },
      { icon: MessageSquare, tip: 'Comment', label: 'Toggle comment', command: 'edit.toggleComment', action: () => editorCommand('toggleComment') },
    ],
    [
      { icon: ArrowUpDown, tip: 'Sort', label: 'Sort lines', command: 'edit.sortLinesAsc', action: () => editorCommand('sortLinesAsc') },
      { icon: Eraser, tip: 'Trim', label: 'Trim trailing whitespace', command: 'edit.trimTrailingWhitespace', action: () => editorCommand('trimTrailingWhitespace') },
    ],
    [
      { icon: ListTree, tip: 'Symbols', label: 'Function list', action: () => toggleSidebarPanel('functions'), on: panelOn('functions') },
      { icon: MapIcon, tip: 'Map', label: 'Document map', action: () => toggleSidebarPanel('docmap'), on: panelOn('docmap') },
      // Notes stacks below the active panel rather than replacing it.
      { icon: StickyNote, tip: 'Notes', label: 'Notes', command: 'view.notes', action: () => useUIStore.getState().toggleNotesPanel(), on: showNotes },
    ],
  ]

  const keyOf = (item: ToolbarItem) => (item.command ? bindingDisplay(item.command, shortcuts) : '')
  const tipOf = (item: ToolbarItem) => {
    const key = keyOf(item)
    return key ? `${item.tip} (${key})` : item.tip
  }

  // How many groups fit, from the left; the rest fold into More.
  const barRef = useRef<HTMLDivElement>(null)
  const askRef = useRef<HTMLButtonElement>(null)
  const isAiPanelOpen = useAiStore((s) => s.panelOpen)
  const isAiEnabled = useConfigStore((s) => s.aiEnabled)
  const isAiUsable = useAiPanelUsable()
  const isClaude = useConfigStore((s) => s.aiProvider === PROJECT_PROVIDER) && isAiEnabled
  const askLabel = isClaude ? 'Ask Claude' : 'Ask AI'
  const isAskDisabled = isAiEnabled && !isAiUsable
  const isAskOn = isAiEnabled && isAiUsable && isAiPanelOpen
  const askTip = isAskDisabled
    ? isClaude ? 'Open a file or folder to ask Claude' : 'Open a file to ask AI'
    : tipOf({ icon: Sparkles, tip: 'AI assistant', label: askLabel, command: 'view.aiAssistant', action: () => {} })
  const [fit, setFit] = useState(groups.length)
  useLayoutEffect(() => {
    const bar = barRef.current
    if (!bar) return
    const measure = () => {
      const room = bar.clientWidth - 2 * PAD_X - (askRef.current?.offsetWidth ?? 0) - GROUP_GAP
      const widths = groups.map((g) => groupWidth(g.length))
      const all = widths.reduce((a, w, i) => a + w + (i ? GROUP_GAP : 0), 0)
      if (all <= room) { setFit(widths.length); return }
      // Leave room for More (one button and its gap).
      let used = BUTTON_W
      let n = 0
      while (n < widths.length && used + GROUP_GAP + widths[n] <= room) { used += GROUP_GAP + widths[n]; n++ }
      setFit(n)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(bar)
    // Its label changes with the provider.
    if (askRef.current) ro.observe(askRef.current)
    return () => ro.disconnect()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const shown = groups.slice(0, fit)
  const folded = groups.slice(fit)

  return (
    <div
      ref={barRef}
      className="h-[33px] pb-px px-2.5 shrink-0 flex items-center gap-3 bg-toolbar edge-b overflow-hidden"
      data-testid="toolbar"
    >
      {shown.map((group, gi) => (
        <div key={gi} className="flex items-center">
          {group.map((item) => (
            <button
              key={item.tip}
              type="button"
              className={TOOL_BUTTON}
              onClick={item.action}
              disabled={item.disabled}
              data-tip={tipOf(item)}
              aria-label={item.label}
              aria-pressed={item.on}
            >
              <Icon icon={item.icon} size={14} />
              {item.on && <OnStrip rounded="rounded-md" />}
            </button>
          ))}
        </div>
      ))}
      {folded.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={TOOL_BUTTON} data-tip="More" aria-label="More tools" data-testid="toolbar-more">
              <Icon icon={Ellipsis} size={14} />
              <span className="hidden group-data-[state=open]/on:contents"><OnStrip rounded="rounded-md" /></span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {folded.map((group, gi) => (
              <div key={gi}>
                {gi > 0 && <DropdownMenuSeparator />}
                {group.map((item) => (
                  <DropdownMenuItem key={item.tip} icon={item.icon} onSelect={item.action} disabled={item.disabled}>
                    {item.label}
                    {keyOf(item) && <DropdownMenuShortcut>{keyOf(item)}</DropdownMenuShortcut>}
                  </DropdownMenuItem>
                ))}
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <div className="flex-1" />
      {/* Always shown. With AI off it stays clickable: the command sends the user to
          Settings › AI assistant, so this is how they find it. With AI on but
          nothing for the panel to work on, it's disabled and the tip says why. */}
      <button
        ref={askRef}
        type="button"
        className={TOOL_TEXT_BUTTON}
        onClick={() => runCommand('view.aiAssistant')}
        disabled={isAskDisabled}
        data-tip={askTip}
        aria-pressed={isAskOn}
        data-testid="toolbar-ai"
      >
        <Icon icon={isClaude ? ClaudeLogo : Sparkles} size={14} className={isClaude && !isAskDisabled ? 'text-claude' : ''} />
        {askLabel}
        {isAskOn && <OnStrip rounded="rounded-md" />}
      </button>
    </div>
  )
}
