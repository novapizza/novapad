import { useEffect, useRef, useState } from 'react'
import { Ellipsis } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { useEditorStore } from '../../store/editorStore'
import { usePluginStore } from '../../store/pluginStore'
import { useConfigStore } from '../../store/configStore'
import { usesAltMnemonics } from '../../utils/platform'
import { MnemonicLabel, parseMnemonic } from '../../utils/mnemonic'
import { bindingDisplay, formatBinding } from '../../utils/shortcutCatalog'
import { useAltHeld } from '../../hooks/useAltHeld'
import { useAltMnemonics } from '../../hooks/useAltMnemonics'
import { HASH_ALGOS, openHashGenerator, hashFromFiles, hashSelectionToClipboard } from '../../lib/tools/hashActions'
import { ENCODINGS, EOLS } from '../../constants/registries'
import { runCommand } from '../../commands/registry'
import { OnStrip } from '../nova/OnStrip'
import { Icon } from '../nova/Icon'
import { ICON_BUTTON, ICON_BUTTON_FRAME } from '../nova/button-classes'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { zoomItemsEnabled } from '../../../../shared/interfaceSize'
import { useInterfaceSizeStore } from '../../store/interfaceSizeStore'

export interface MenuBarProps {
  onNew: () => void
  onOpen: () => void
  onOpenFolder: () => void
  onSave: () => void
  onSaveAs: () => void
  onSaveAll: () => void
  onClose: () => void
  onCloseAll: () => void
  onFind: () => void
  onReplace: () => void
  onFindInFiles: () => void
  onReload: () => void
  onOpenRecent: (paths: string[]) => void
}

/** What TopBar adds when the bar folds into one More button. */
export interface MenuBarFold {
  /** Fold every menu, and these items after them, into one More button. */
  folded: boolean
  /** The top bar's own buttons as menu items (Back, Forward, theme, Settings). */
  items: MenuItem[]
  /** Settings' new-things dot, carried onto the More button. */
  dot: boolean
}

export interface MenuItem {
  /** Sentence case, `&` before the Alt mnemonic letter. */
  label: string
  /** A tooltip (a recent file's full path). */
  tip?: string
  /** The command whose current key shows at the right. */
  keyId?: string
  /** A fixed key, as a binding ("Tab", "F12"), for actions with no command. */
  combo?: string
  action?: () => void
  separator?: boolean
  disabled?: boolean
  checked?: boolean
  submenu?: MenuItem[]
}

const SEPARATOR: MenuItem = { separator: true, label: '' }

const editorCmd = (cmd: string) => () =>
  window.dispatchEvent(new CustomEvent('editor:command', { detail: cmd }))

/** Invoke a registry command, so these menus share one implementation with
 *  the palette, the keyboard and the native menu. */
const cmd = (id: string) => () => runCommand(id)

/** The folded bar's one menu (MenuBarFold), and its path prefix. */
const MORE = 'More'

const TOP_MENUS: { key: string; label: string }[] = [
  { key: 'File', label: '&File' },
  { key: 'Edit', label: '&Edit' },
  { key: 'Search', label: '&Search' },
  { key: 'View', label: '&View' },
  { key: 'Encoding', label: 'E&ncoding' },
  { key: 'Tools', label: '&Tools' },
  { key: 'Plugins', label: '&Plugins' },
  { key: 'Window', label: '&Window' },
  { key: 'Help', label: '&Help' },
]

/** The top-bar text buttons' look (design/STYLEGUIDE.md › Top bar ›
 *  Windows and Linux): Control rank, h-8 px-2.5 rounded-lg, fg-secondary,
 *  toolbar-hover and fg under the pointer; the open one shows the on strip. */
const MENU_BUTTON =
  'relative group/on h-8 px-2.5 inline-flex items-center rounded-lg text-xs font-medium whitespace-nowrap flex-shrink-0'

/**
 * The menus of the Windows and Linux top bar: File, Edit, Search, View,
 * Encoding, Tools, Plugins, Window, Help as text buttons, each opening a
 * Nova menu (components/ui/dropdown-menu.tsx). macOS uses the native menu
 * bar instead, so TopBar renders this only off macOS.
 *
 * Alt mnemonics: Alt+letter opens a menu; inside an open menu a plain letter
 * runs its item or opens its submenu. Holding Alt underlines the letters.
 *
 * Folded (a narrow window, see TopBar): one More button whose menu holds the
 * menus as submenus, then the bar's own buttons. Alt+letter opens More and
 * the menu's submenu.
 */
export function MenuBar({
  onNew, onOpen, onOpenFolder, onSave, onSaveAs, onSaveAll,
  onClose, onCloseAll, onFind, onReplace, onFindInFiles, onReload, onOpenRecent,
  fold,
}: MenuBarProps & { fold?: MenuBarFold }) {
  const folded = fold?.folded ?? false
  const [activeMenu, setActiveMenuState] = useState<string | null>(null)
  const activeMenuRef = useRef<string | null>(null)
  const setActiveMenu = (next: string | null | ((prev: string | null) => string | null)) => {
    const value = typeof next === 'function' ? next(activeMenuRef.current) : next
    activeMenuRef.current = value
    setActiveMenuState(value)
  }
  // Where focus was before a menu opened, so closing one with Esc hands it
  // back (the editor keeps its caret) instead of leaving it on the button.
  const restoreFocusRef = useRef<HTMLElement | null>(null)
  const rememberFocus = () => {
    if (activeMenuRef.current) return
    const el = document.activeElement
    restoreFocusRef.current = el instanceof HTMLElement && el !== document.body ? el : null
  }

  const [recentFiles, setRecentFiles] = useState<string[]>([])
  const workspaceFolder = useUIStore((s) => s.workspaceFolder)
  const workspaceRootCount = useUIStore((s) => s.workspaceFolders.length)
  const zoomEnabled = zoomItemsEnabled(useInterfaceSizeStore((s) => s.size))
  const {
    showToolbar, showStatusBar, showSidebar,
    wordWrap, renderWhitespace, showEOL, showNonPrinting, showControlChars,
    indentationGuides, columnSelectMode, splitView, terminalOpen,
    setRenderWhitespace, setShowEOL, setShowNonPrinting, setShowControlChars,
    setIndentationGuides, setColumnSelectMode,
  } = useUIStore()
  const shortcuts = useConfigStore((s) => s.shortcuts)
  const dynamicMenuItems = usePluginStore((s) => s.dynamicMenuItems)
  // Reactive active-buffer encoding/EOL so the Encoding menu shows a check
  // on the current selection (mirrors the status-bar pickers).
  const activeEncoding = useEditorStore((s) => s.buffers.find((b) => b.id === s.activeId)?.encoding ?? null)
  const activeEol = useEditorStore((s) => s.buffers.find((b) => b.id === s.activeId)?.eol ?? null)
  const altHeld = useAltHeld()

  // Group dynamic menu items by plugin name into submenus so this menu
  // mirrors the native Plugins submenu (plugin name, then its items).
  const dynamicPluginMenu: MenuItem[] = (() => {
    const byPlugin = new Map<string, MenuItem[]>()
    for (const { pluginName, label } of dynamicMenuItems) {
      if (!byPlugin.has(pluginName)) byPlugin.set(pluginName, [])
      byPlugin.get(pluginName)!.push({
        label,
        action: () => window.api.send('plugin:invoke-menu-click', pluginName, label),
      })
    }
    return Array.from(byPlugin.entries()).map(([pluginName, items]) => ({
      label: pluginName,
      submenu: items,
    }))
  })()

  // Refresh recents whenever the File menu opens so newly opened files appear.
  useEffect(() => {
    if (activeMenu === 'File' || activeMenu === MORE) {
      window.api.file.getRecents().then(setRecentFiles)
    }
  }, [activeMenu])

  const recentFilesSubmenu: MenuItem[] = recentFiles.length > 0
    ? recentFiles.map((fp) => {
        const name = fp.replace(/\\/g, '/').split('/').pop() ?? fp
        // No mnemonic: a file name's own "&" stays literal.
        return { label: name.replace(/&/g, '&&'), tip: fp, action: () => onOpenRecent([fp]) }
      })
    : [{ label: 'No recent files', disabled: true }]

  const menuItems: Record<string, MenuItem[]> = {
    File: [
      { label: '&New file', keyId: 'file.new', action: onNew },
      { label: '&Open file…', keyId: 'file.open', action: onOpen },
      { label: 'Open &folder…', keyId: 'file.openFolder', action: onOpenFolder },
      { label: 'Add folder to &workspace…', keyId: 'file.addFolderToWorkspace', disabled: !workspaceFolder, action: cmd('file.addFolderToWorkspace') },
      { label: workspaceRootCount > 1 ? 'Close workspace' : 'Close folder', disabled: !workspaceFolder, action: cmd('file.closeFolder') },
      { label: '&Save', keyId: 'file.save', action: onSave },
      { label: 'Save &as…', keyId: 'file.saveAs', action: onSaveAs },
      { label: 'Sa&ve all', keyId: 'file.saveAll', action: onSaveAll },
      SEPARATOR,
      { label: '&Reload from disk', keyId: 'file.reload', action: onReload },
      { label: 'Rec&ent files', submenu: recentFilesSubmenu },
      SEPARATOR,
      { label: '&Print…', keyId: 'file.print', action: cmd('file.print') },
      { label: 'Export to P&DF…', keyId: 'file.exportPdf', action: cmd('file.exportPdf') },
      SEPARATOR,
      { label: '&Close file', keyId: 'file.close', action: onClose },
      { label: 'Close all fi&les', keyId: 'file.closeAll', action: onCloseAll },
    ],
    Edit: [
      { label: '&Undo', keyId: 'edit.undo', action: editorCmd('undo') },
      { label: '&Redo', keyId: 'edit.redo', action: editorCmd('redo') },
      SEPARATOR,
      { label: 'Cu&t', keyId: 'edit.cut', action: () => document.execCommand('cut') },
      { label: '&Copy', keyId: 'edit.copy', action: () => document.execCommand('copy') },
      { label: '&Paste', keyId: 'edit.paste', action: () => document.execCommand('paste') },
      SEPARATOR,
      { label: 'Select &all', keyId: 'edit.selectAll', action: () => document.execCommand('selectAll') },
      {
        label: '&Begin/end select', submenu: [
          { label: '&Select', keyId: 'edit.beginEndSelect', action: cmd('edit.beginEndSelect') },
          { label: 'Co&lumn mode', keyId: 'edit.beginEndSelectColumn', action: cmd('edit.beginEndSelectColumn') },
        ],
      },
      SEPARATOR,
      {
        label: 'Line &operations', submenu: [
          { label: '&Duplicate line', keyId: 'edit.duplicateLine', action: cmd('edit.duplicateLine') },
          { label: 'De&lete line', keyId: 'edit.deleteLine', action: cmd('edit.deleteLine') },
          { label: 'Move line &up', keyId: 'edit.moveLineUp', action: cmd('edit.moveLineUp') },
          { label: 'Move line dow&n', keyId: 'edit.moveLineDown', action: cmd('edit.moveLineDown') },
          SEPARATOR,
          { label: 'Sort lines &ascending', keyId: 'edit.sortLinesAsc', action: cmd('edit.sortLinesAsc') },
          { label: 'Sort lines descendin&g', keyId: 'edit.sortLinesDesc', action: cmd('edit.sortLinesDesc') },
        ],
      },
      {
        label: 'Convert cas&e', submenu: [
          { label: '&UPPERCASE', keyId: 'edit.toUpperCase', action: cmd('edit.toUpperCase') },
          { label: '&lowercase', keyId: 'edit.toLowerCase', action: cmd('edit.toLowerCase') },
          { label: '&Title Case', keyId: 'edit.toTitleCase', action: cmd('edit.toTitleCase') },
        ],
      },
      SEPARATOR,
      {
        label: 'Cop&y path', submenu: [
          { label: 'Full file &path', keyId: 'edit.copyFullPath', action: cmd('edit.copyFullPath') },
          { label: 'File &name', keyId: 'edit.copyFileName', action: cmd('edit.copyFileName') },
          { label: '&Folder path', keyId: 'edit.copyDirPath', action: cmd('edit.copyDirPath') },
        ],
      },
      {
        label: 'In&sert', submenu: [
          { label: 'Date and time (&short)', keyId: 'edit.insertDateTimeShort', action: cmd('edit.insertDateTimeShort') },
          { label: 'Date and time (&long)', keyId: 'edit.insertDateTimeLong', action: cmd('edit.insertDateTimeLong') },
        ],
      },
      SEPARATOR,
      { label: 'Toggle co&mment', keyId: 'edit.toggleComment', action: cmd('edit.toggleComment') },
      { label: 'Toggle bloc&k comment', keyId: 'edit.toggleBlockComment', action: cmd('edit.toggleBlockComment') },
      SEPARATOR,
      { label: 'Tri&m trailing whitespace', keyId: 'edit.trimTrailingWhitespace', action: cmd('edit.trimTrailingWhitespace') },
      { label: 'Beauti&fy', keyId: 'edit.beautify', action: cmd('edit.beautify') },
      { label: 'Trans&form', keyId: 'edit.transformSchema', action: cmd('edit.transformSchema') },
      { label: 'Dedu&plicate', keyId: 'edit.removeDuplicates', action: cmd('edit.removeDuplicates') },
      { label: '&Indent selection', keyId: 'edit.indent', action: cmd('edit.indent') },
      { label: 'Out&dent selection', keyId: 'edit.outdent', action: cmd('edit.outdent') },
    ],
    Search: [
      { label: '&Find…', keyId: 'search.find', action: onFind },
      { label: '&Replace…', keyId: 'search.replace', action: onReplace },
      { label: 'Find in f&iles…', keyId: 'search.findInFiles', action: onFindInFiles },
      SEPARATOR,
      { label: 'Command pa&lette…', keyId: 'search.commandPalette', action: cmd('search.commandPalette') },
      { label: 'Go to fil&e…', keyId: 'search.goToFile', action: cmd('search.goToFile') },
      SEPARATOR,
      { label: '&Go to line…', keyId: 'search.goToLine', action: cmd('search.goToLine') },
      SEPARATOR,
      { label: '&Toggle bookmark', keyId: 'search.toggleBookmark', action: cmd('search.toggleBookmark') },
      { label: '&Next bookmark', keyId: 'search.nextBookmark', action: cmd('search.nextBookmark') },
      { label: '&Previous bookmark', keyId: 'search.prevBookmark', action: cmd('search.prevBookmark') },
      { label: '&Clear all bookmarks', keyId: 'search.clearBookmarks', action: cmd('search.clearBookmarks') },
    ],
    View: [
      { label: showToolbar ? 'Hide &toolbar' : 'Show &toolbar', keyId: 'view.toggleToolbar', action: cmd('view.toggleToolbar') },
      { label: showStatusBar ? 'Hide &status bar' : 'Show &status bar', keyId: 'view.toggleStatusBar', action: cmd('view.toggleStatusBar') },
      { label: showSidebar ? 'Hide side&bar' : 'Show side&bar', keyId: 'view.toggleSidebar', action: cmd('view.toggleSidebar') },
      { label: 'Pre&view', keyId: 'view.preview', action: cmd('view.preview') },
      { label: 'Ter&minal', keyId: 'view.terminal', checked: terminalOpen, action: cmd('view.terminal') },
      SEPARATOR,
      { label: '&Word wrap', keyId: 'view.wordWrap', checked: wordWrap, action: cmd('view.wordWrap') },
      (() => {
        const setSpaceTab = (v: boolean) => {
          setRenderWhitespace(v)
          window.dispatchEvent(new CustomEvent('editor:set-option-local', { detail: { renderWhitespace: v ? 'all' : 'none' } }))
        }
        const setEOL = (v: boolean) => {
          setShowEOL(v)
          window.dispatchEvent(new CustomEvent('editor:set-eol-marker', { detail: v }))
        }
        const setNonPrinting = (v: boolean) => {
          setShowNonPrinting(v)
          window.dispatchEvent(new CustomEvent('editor:set-option-local', { detail: { renderControlCharacters: v } }))
        }
        const setControlChars = (v: boolean) => {
          setShowControlChars(v)
          window.dispatchEvent(new CustomEvent('editor:set-option-local', {
            detail: { unicodeHighlight: { invisibleCharacters: v, ambiguousCharacters: v } },
          }))
        }
        const allOn = renderWhitespace && showEOL && showNonPrinting && showControlChars
        return {
          label: 'Show &symbol',
          submenu: [
            { label: 'Show space and &tab', checked: renderWhitespace, action: () => setSpaceTab(!renderWhitespace) },
            { label: 'Show &end of line', checked: showEOL, action: () => setEOL(!showEOL) },
            { label: 'Show &non-printing characters', checked: showNonPrinting, action: () => setNonPrinting(!showNonPrinting) },
            { label: 'Show &control characters and Unicode EOL', checked: showControlChars, action: () => setControlChars(!showControlChars) },
            SEPARATOR,
            {
              label: 'Show &all characters', checked: allOn,
              action: () => {
                const v = !allOn
                setSpaceTab(v); setEOL(v); setNonPrinting(v); setControlChars(v)
              },
            },
          ],
        }
      })(),
      {
        label: 'Show i&ndentation guides', checked: indentationGuides,
        action: () => {
          const v = !indentationGuides
          setIndentationGuides(v)
          window.dispatchEvent(new CustomEvent('editor:set-option-local', { detail: { guides: { indentation: v } } }))
        },
      },
      {
        label: '&Column select mode', checked: columnSelectMode,
        action: () => {
          const v = !columnSelectMode
          setColumnSelectMode(v)
          window.dispatchEvent(new CustomEvent('editor:set-option-local', { detail: { columnSelection: v } }))
        },
      },
      SEPARATOR,
      { label: 'Zoom &in', keyId: 'view.zoomIn', disabled: !zoomEnabled.zoomIn, action: cmd('view.zoomIn') },
      { label: 'Zoom &out', keyId: 'view.zoomOut', disabled: !zoomEnabled.zoomOut, action: cmd('view.zoomOut') },
      { label: '&Reset zoom', keyId: 'view.zoomReset', disabled: !zoomEnabled.zoomReset, action: cmd('view.zoomReset') },
      SEPARATOR,
      {
        label: '&Folding', submenu: [
          { label: 'Fold &all', keyId: 'view.foldAll', action: cmd('view.foldAll') },
          { label: '&Unfold all', keyId: 'view.unfoldAll', action: cmd('view.unfoldAll') },
          SEPARATOR,
          {
            label: 'Collapse &level', submenu: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
              label: `Level &${n}`, action: editorCmd(`foldLevel${n}`),
            })),
          },
        ],
      },
      SEPARATOR,
      { label: 'S&plit view', keyId: 'view.splitView', checked: splitView, action: cmd('view.splitView') },
    ],
    Encoding: (() => {
      // Mirror the status-bar pickers: dispatching these CustomEvents is what
      // EditorPane listens for, so menu and status bar drive the same path.
      const setEncoding = (value: string) =>
        window.dispatchEvent(new CustomEvent('editor:set-encoding', { detail: value }))
      const setEol = (value: string) =>
        window.dispatchEvent(new CustomEvent('editor:set-eol', { detail: value }))
      return [
        ...ENCODINGS.map((e) => ({
          label: `Encode in ${e.label}`,
          checked: activeEncoding === e.value,
          action: () => setEncoding(e.value),
        })),
        SEPARATOR,
        {
          label: 'Line &endings',
          submenu: EOLS.map((eo) => ({
            label: eo.label,
            checked: activeEol === eo.value,
            action: () => setEol(eo.value),
          })),
        },
      ]
    })(),
    Tools: (() => {
      const openTool = (id: string) => runCommand(`tools.open.${id}`)
      const hashMenu = (algo: (typeof HASH_ALGOS)[number]['id']): MenuItem[] => [
        { label: '&Generate…', action: () => openHashGenerator(algo) },
        { label: 'Generate from &files…', action: () => { void hashFromFiles(algo) } },
        { label: 'Copy hash of &selection', action: () => { void hashSelectionToClipboard(algo) } },
      ]
      return [
        { label: '&Hash', submenu: HASH_ALGOS.map((a) => ({ label: a.label, submenu: hashMenu(a.id) })) },
        {
          label: '&Encoding and web', submenu: [
            { label: '&URL encoder…', action: () => openTool('url') },
            { label: '&JWT decoder…', action: () => openTool('jwt') },
            { label: '&CSP tools…', action: () => openTool('csp') },
          ],
        },
        {
          label: '&Converters', submenu: [
            { label: '&Epoch converter…', action: () => openTool('epoch') },
            { label: 'C&olor converter…', action: () => openTool('color') },
            { label: 'Cro&n builder…', action: () => openTool('cron') },
          ],
        },
        {
          label: '&Generators', submenu: [
            { label: 'UUID &generator…', action: () => openTool('uuid') },
            { label: '&Lorem ipsum…', action: () => openTool('lorem') },
          ],
        },
        SEPARATOR,
        { label: '&Notes', keyId: 'view.notes', action: cmd('view.notes') },
        // The registry handler is the one that knows to send the user to
        // Settings rather than toggle a panel they haven't enabled yet.
        { label: '&AI assistant', keyId: 'view.aiAssistant', action: cmd('view.aiAssistant') },
      ]
    })(),
    Plugins: [
      { label: '&Plugin manager', keyId: 'plugins.manager', action: cmd('plugins.manager') },
      ...(dynamicPluginMenu.length > 0 ? [SEPARATOR, ...dynamicPluginMenu] : []),
    ],
    Window: [
      { label: '&Minimize', action: () => window.dispatchEvent(new CustomEvent('window:minimize')) },
      { label: '&Zoom', action: () => window.dispatchEvent(new CustomEvent('window:zoom')) },
      SEPARATOR,
      { label: '&Next tab', keyId: 'window.nextTab', action: cmd('window.nextTab') },
      { label: '&Previous tab', keyId: 'window.prevTab', action: cmd('window.prevTab') },
    ],
    Help: [
      { label: "&What's new", keyId: 'help.whatsNew', action: cmd('help.whatsNew') },
      { label: '&About NovaPad', keyId: 'help.about', action: cmd('help.about') },
      SEPARATOR,
      { label: '&Check for updates…', keyId: 'help.checkForUpdates', action: cmd('help.checkForUpdates') },
      SEPARATOR,
      { label: 'Open Dev&Tools', combo: 'F12', action: () => window.api.send('dev:toggle-devtools') },
    ],
  }

  // Every menu and submenu by path ("Edit", "Edit/Line &operations"), so a
  // plain letter inside an open menu finds the items of the menu it's in.
  const itemsByPath = new Map<string, MenuItem[]>()
  const indexItems = (items: MenuItem[], path: string) => {
    itemsByPath.set(path, items)
    for (const item of items) if (item.submenu) indexItems(item.submenu, `${path}/${item.label}`)
  }
  // Folded: the menus become submenus of More, then the bar's own buttons.
  const foldedItems: MenuItem[] = [
    ...TOP_MENUS.map(({ key, label }) => ({ label, submenu: menuItems[key] })),
    ...(fold?.items.length ? [SEPARATOR, ...fold.items] : []),
  ]
  if (folded) indexItems(foldedItems, MORE)
  else for (const { key } of TOP_MENUS) indexItems(menuItems[key], key)
  const itemsByPathRef = useRef(itemsByPath)
  itemsByPathRef.current = itemsByPath

  const toggleMenu = (key: string) => {
    rememberFocus()
    setActiveMenu((prev) => (prev === key ? null : key))
  }

  // Radix opens a submenu from its focused trigger on ArrowRight.
  const openSubmenu = (subPath: string) => {
    const trigger = Array.from(document.querySelectorAll<HTMLElement>('[data-sub-path]'))
      .find((el) => el.dataset.subPath === subPath)
    if (trigger) {
      trigger.focus()
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    }
  }

  // Alt+letter opens a top menu; folded, it opens More and then that menu's
  // submenu once More has rendered.
  const foldedRef = useRef(folded)
  foldedRef.current = folded
  const topLevelHandlers: Record<string, () => void> = {}
  for (const { key, label } of TOP_MENUS) {
    const { letter } = parseMnemonic(label)
    if (!letter) continue
    topLevelHandlers[letter] = () => {
      if (!foldedRef.current) return toggleMenu(key)
      rememberFocus()
      setActiveMenu(MORE)
      requestAnimationFrame(() => requestAnimationFrame(() => openSubmenu(`${MORE}/${label}`)))
    }
  }
  useAltMnemonics(usesAltMnemonics(), topLevelHandlers, { allowInsideInputs: true })

  // Inside an open menu, a plain letter runs its item or opens its submenu.
  useEffect(() => {
    if (!usesAltMnemonics() || !activeMenu) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (!e.key || e.key.length !== 1) return
      const menuEl = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-menu-path]') ?? null
      const path = menuEl?.dataset.menuPath ?? activeMenu
      const items = itemsByPathRef.current.get(path)
      if (!items) return
      const upper = e.key.toUpperCase()
      for (const item of items) {
        if (item.separator || item.disabled) continue
        if (parseMnemonic(item.label).letter !== upper) continue
        e.preventDefault()
        e.stopPropagation()
        if (item.submenu) {
          openSubmenu(`${path}/${item.label}`)
        } else {
          item.action?.()
          setActiveMenu(null)
        }
        return
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [activeMenu])

  // A menu closes when the window loses focus or resizes (Nova › Callouts
  // and menus › Closing).
  useEffect(() => {
    const close = () => setActiveMenu(null)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
    }
  }, [])

  const shortcutOf = (item: MenuItem): string =>
    item.keyId ? bindingDisplay(item.keyId, shortcuts) : item.combo ? formatBinding(item.combo) : ''

  const renderItems = (items: MenuItem[], path: string) =>
    items.map((item, i) => {
      if (item.separator) return <DropdownMenuSeparator key={`sep-${i}`} />
      const label = <MnemonicLabel label={item.label} show={altHeld} />
      if (item.submenu) {
        const subPath = `${path}/${item.label}`
        return (
          <DropdownMenuSub key={item.label}>
            <DropdownMenuSubTrigger data-sub-path={subPath} disabled={item.disabled}>
              <span className="flex-1 truncate">{label}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent data-menu-path={subPath} className="min-w-[200px]">
              {renderItems(item.submenu, subPath)}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )
      }
      const key = shortcutOf(item)
      const shortcut = key ? <DropdownMenuShortcut>{key}</DropdownMenuShortcut> : null
      if (item.checked !== undefined) {
        return (
          <DropdownMenuCheckboxItem
            key={item.label}
            checked={item.checked}
            disabled={item.disabled}
            onSelect={() => item.action?.()}
          >
            <span className="flex-1 truncate">{label}</span>
            {shortcut}
          </DropdownMenuCheckboxItem>
        )
      }
      return (
        <DropdownMenuItem
          key={item.label}
          disabled={item.disabled}
          onSelect={() => item.action?.()}
          data-tip={item.tip}
        >
          <span className="flex-1 truncate">{label}</span>
          {shortcut}
        </DropdownMenuItem>
      )
    })

  // Hand focus back to where it was (the editor) when a menu closes, unless
  // another menu took over or the picked item focused something else.
  const restoreFocus = (e: Event) => {
    e.preventDefault()
    if (activeMenuRef.current) return
    const el = restoreFocusRef.current
    restoreFocusRef.current = null
    const current = document.activeElement
    if (el && el.isConnected && (!current || current === document.body)) el.focus()
  }

  if (folded) {
    const open = activeMenu === MORE
    return (
      <div className="flex items-center min-w-0" data-testid="menubar">
        <DropdownMenu
          modal={false}
          open={open}
          onOpenChange={(o) => {
            if (o) {
              rememberFocus()
              setActiveMenu(MORE)
            } else {
              setActiveMenu((prev) => (prev === MORE ? null : prev))
            }
          }}
        >
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              onPointerDown={rememberFocus}
              className={open
                ? `${ICON_BUTTON_FRAME} relative group/on text-fg hover:bg-elevated-hover`
                : `${ICON_BUTTON} relative group/on`}
              data-tip="More"
              aria-label={fold?.dot ? 'More, something new' : 'More'}
              data-testid="menubar-more"
            >
              <Icon icon={Ellipsis} size={16} />
              {fold?.dot && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-accent pointer-events-none" />
              )}
              {open && <OnStrip />}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent data-menu-path={MORE} className="min-w-[220px]" onCloseAutoFocus={restoreFocus}>
            {renderItems(foldedItems, MORE)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    )
  }

  return (
    <div className="flex items-center min-w-0" data-testid="menubar">
      {TOP_MENUS.map(({ key, label }) => {
        const open = activeMenu === key
        return (
          <DropdownMenu
            key={key}
            modal={false}
            open={open}
            onOpenChange={(o) => {
              if (o) {
                rememberFocus()
                setActiveMenu(key)
              } else {
                // Another menu may have opened first (a press on its button).
                setActiveMenu((prev) => (prev === key ? null : prev))
              }
            }}
          >
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                onPointerDown={rememberFocus}
                // While one menu is open, moving to another button opens it.
                onPointerEnter={() => {
                  if (activeMenuRef.current && activeMenuRef.current !== key) setActiveMenu(key)
                }}
                className={`${MENU_BUTTON} ${open ? 'text-fg' : 'text-fg-secondary hover:bg-toolbar-hover hover:text-fg'}`}
              >
                <MnemonicLabel label={label} show={altHeld} />
                {open && <OnStrip rounded="rounded-lg" />}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              data-menu-path={key}
              className="min-w-[220px]"
              onCloseAutoFocus={restoreFocus}
            >
              {renderItems(menuItems[key], key)}
            </DropdownMenuContent>
          </DropdownMenu>
        )
      })}
    </div>
  )
}
