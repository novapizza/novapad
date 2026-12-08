import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, Search, Settings, Sun } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { useEditorStore } from '../../store/editorStore'
import { useConfigStore } from '../../store/configStore'
import { useNavigationStore } from '../../store/navigationStore'
import { useUpdateStore } from '../../store/updateStore'
import { useNavigation } from '../../hooks/useNavigation'
import { bindingDisplay, formatBinding } from '../../utils/shortcutCatalog'
import { isMacOS } from '../../utils/platform'
import { getTheme } from '../../utils/themes'
import { topBarFit, type TopBarFit } from '../../utils/topBarFit'
import { runCommand } from '../../commands/registry'
import { Icon } from '../nova/Icon'
import { MoonSlim } from '../nova/icons'
import { OnStrip } from '../nova/OnStrip'
import { ICON_BUTTON, ICON_BUTTON_FRAME } from '../nova/button-classes'
import { MenuBar, type MenuBarProps, type MenuItem } from './MenuBar'
import logoUrl from '../../assets/logo-mark.svg'

/** "Word (⌘K)": a tooltip with the command's current key, or the word alone
 *  when it has none (Nova › Keyboard and focus). */
export function useKeyTip(word: string, commandId: string): string {
  const shortcuts = useConfigStore((s) => s.shortcuts)
  const key = bindingDisplay(commandId, shortcuts)
  return key ? `${word} (${key})` : word
}

/** Open Settings, or close it when it's showing (Nova › Window chrome ›
 *  Settings gear). */
function toggleSettings(): void {
  const ui = useUIStore.getState()
  if (ui.settingsOpen) ui.closeSettings()
  else ui.openSettings()
}

/** The page open over the editor, topmost first (design/STYLEGUIDE.md ›
 *  Pages over the editor), and the store action that closes it. App.tsx
 *  stacks them in this order: full-screen preview over Transform over
 *  Compare over the CSV viewer. */
function useOpenPage(): (() => void) | null {
  const previewFull = useUIStore((s) => s.previewFullscreen && s.showPreview)
  const transformOpen = useUIStore((s) => s.transformOpen)
  const compareOpen = useUIStore((s) => s.compareOpen)
  const csvOpen = useUIStore((s) => s.csvViewerOpen)
  const ui = useUIStore.getState()
  if (previewFull) return () => ui.setPreviewFullscreen(false)
  if (transformOpen) return ui.closeTransform
  if (compareOpen) return ui.closeCompare
  if (csvOpen) return ui.closeCsvViewer
  return null
}

/** A role's value as '#rrggbb', drawn through a canvas so any CSS colour
 *  (hex, oklch, color-mix from the custom theme picks) comes out as sRGB. */
function roleHex(ctx: CanvasRenderingContext2D, role: string): string | null {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(role).trim()
  if (!raw) return null
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = '#000000'
  ctx.fillStyle = raw
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
}

/** Windows and Linux: keep the native window controls (titleBarOverlay) on
 *  the top bar's fill with fg-secondary symbols, whatever the theme or the
 *  custom picks (Nova › Window chrome). */
function useTitleBarOverlaySync(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !window.api.titleBar) return
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    let last = ''
    let frame = 0
    const sync = () => {
      frame = 0
      const color = roleHex(ctx, '--color-toolbar')
      const symbolColor = roleHex(ctx, '--color-fg-secondary')
      if (!color || !symbolColor) return
      const key = color + symbolColor
      if (key === last) return
      last = key
      window.api.titleBar.setOverlay({ color, symbolColor })
    }
    sync()
    // The theme lands as a class and custom picks as inline variables on <html>.
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(sync)
    })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] })
    return () => {
      observer.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [enabled])
}

const SEPARATOR_ITEM: MenuItem = { separator: true, label: '' }

/** Room the native window controls take at the right on Windows and Linux,
 *  read from the Window Controls Overlay (138px, Windows' three buttons,
 *  where the env values are missing), plus 16px before them: the mirror of
 *  macOS's content starting 16px after the green light. */
const OVERLAY_PADDING: CSSProperties = {
  paddingRight: 'calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, calc(100vw - 138px)) + 16px)',
}

/** Windows and Linux: how much of the logo, menus and buttons fits,
 *  measured (no breakpoints; utils/topBarFit.ts). The name's width and the
 *  group's unfolded widths are kept from while they showed, so hiding or
 *  folding them can't flip the stage back. */
function useTopBarFit(enabled: boolean) {
  const barRef = useRef<HTMLDivElement>(null)
  const groupRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLSpanElement>(null)
  const nameWidth = useRef(0)
  const partWidths = useRef<number[]>([0, 0, 0])
  const [fit, setFit] = useState<TopBarFit>('full')

  useLayoutEffect(() => {
    const bar = barRef.current
    const group = groupRef.current
    if (!enabled || !bar || !group) return
    const measure = () => {
      if (nameRef.current) nameWidth.current = nameRef.current.getBoundingClientRect().width
      const cs = getComputedStyle(bar)
      const available = bar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      // Unfolded, the group holds the menus, Back/Forward and theme/Settings.
      if (group.children.length === 3) {
        partWidths.current = Array.from(group.children, (el) => el.getBoundingClientRect().width)
      }
      const [menus, page, app] = partWidths.current
      setFit(topBarFit({
        available, menus, page, app,
        searchMin: 32, // the search icon button
        logoMark: 30,
        logoName: nameWidth.current + 6, // gap-1.5 to the mark
      }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(bar)
    ro.observe(group)
    // The name's width moves once Manrope has loaded.
    if (nameRef.current) ro.observe(nameRef.current)
    return () => ro.disconnect()
  }, [enabled])

  return { barRef, groupRef, nameRef, fit }
}

/** The search field that opens the palette; shrinks to an icon button when
 *  the bar runs short of room (measured, no breakpoints). */
function SearchField() {
  const searchTip = useKeyTip('Search', 'search.goToFile')
  const searchKey = searchTip.match(/\((.*)\)$/)?.[1]
  const wrapRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => setCompact(el.clientWidth < 200)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const open = () => useUIStore.getState().setCommandPalette('files')

  return (
    <div ref={wrapRef} className="flex-1 min-w-8 flex justify-center">
      {compact ? (
        <button
          type="button"
          onClick={open}
          className={ICON_BUTTON}
          data-tip={searchTip}
          aria-label="Search files and commands"
          data-testid="command-bar"
        >
          <Icon icon={Search} size={16} />
        </button>
      ) : (
        <button
          type="button"
          onClick={open}
          className="relative w-full max-w-[440px] h-8 pl-[30px] pr-1 flex items-center gap-2 rounded-lg bg-elevated border border-line text-xs font-medium text-fg-tertiary hover:bg-elevated-hover"
          data-tip={searchTip}
          aria-label="Search files and commands"
          data-testid="command-bar"
        >
          <Icon icon={Search} size={16} className="absolute left-[7px]" />
          <span className="flex-1 text-left truncate">Search files, &gt; for commands</span>
          {searchKey && (
            <kbd className="h-6 min-w-6 px-1.5 inline-flex items-center justify-center rounded-md border border-line text-[11px] font-medium text-fg-secondary tabular-nums">
              {searchKey}
            </kbd>
          )}
        </button>
      )}
    </div>
  )
}

/**
 * The top bar (Nova › Window chrome › Top bar; design/STYLEGUIDE.md › Top
 * bar): 53px, bg-toolbar, the window's drag region.
 *
 * macOS: traffic lights at (20, 19); the logo and name from x 96, the
 * search field in the middle, then the page's controls (Back, Forward) and
 * the app's own (theme, Settings), groups gap-10 apart, buttons gap-3.
 *
 * Windows and Linux: mirrored, with the native window controls at the right
 * (titleBarOverlay). The menus at the left, where Windows users expect them,
 * then the page's controls and the app's own in macOS order (Back, Forward,
 * theme, Settings); the search field in the middle; the logo and name at the
 * right. When even the search icon has no room, the name goes, then the
 * logo, then the menus and buttons fold into one More button.
 *
 * While a page is open over the editor (Compare, Transform, the CSV viewer,
 * full-screen preview), the gear turns into a Back arrow that closes it.
 */
export function TopBar(menu: MenuBarProps) {
  const mac = isMacOS()
  const theme = useUIStore((s) => s.theme)
  const settingsOpen = useUIStore((s) => s.settingsOpen)
  const showThemeButton = useUIStore((s) => s.showThemeButton)
  const closePage = useOpenPage()
  // A downloaded update or unseen release notes: the new-things dot.
  const updateReady = useUpdateStore((s) => s.status === 'downloaded')
  const notesUnseen = useUIStore((s) => s.releaseNotesUnseen)
  const dot = updateReady || notesUnseen
  const { navigate } = useNavigation()
  const backLen = useNavigationStore((s) => s.back.length)
  const forwardLen = useNavigationStore((s) => s.forward.length)
  useEditorStore((s) => s.buffers) // re-check canGoBack when tabs open or close
  const nav = useNavigationStore.getState()
  const canBack = backLen > 0 && nav.canGoBack()
  const canForward = forwardLen > 0 && nav.canGoForward()

  // Fixed keys, handled in hooks/useNavigation.ts (no registry command).
  const backTip = `Back (${formatBinding(mac ? 'Ctrl+-' : 'Alt+Left')})`
  const forwardTip = `Forward (${formatBinding(mac ? 'Ctrl+Shift+-' : 'Alt+Right')})`
  const settingsTip = useKeyTip('Settings', 'prefs.settings')
  const dark = getTheme(theme).base === 'dark'

  useTitleBarOverlaySync(!mac)
  const { barRef, groupRef, nameRef, fit } = useTopBarFit(!mac)

  const logo = (
    <div className="flex items-center gap-1.5 shrink-0">
      <img src={logoUrl} alt="" className="w-[30px] h-[30px] shrink-0" draggable={false} />
      <span ref={nameRef} className="text-[21px] leading-none font-extrabold text-fg">NovaPad</span>
    </div>
  )

  const pageControls = (
    <div className="flex items-center gap-3 shrink-0">
      <button
        type="button"
        onClick={() => navigate('back')}
        disabled={!canBack}
        className={ICON_BUTTON}
        data-tip={backTip}
        aria-label="Back"
        data-testid="nav-back"
      >
        <Icon icon={ArrowLeft} size={16} />
      </button>
      <button
        type="button"
        onClick={() => navigate('forward')}
        disabled={!canForward}
        className={ICON_BUTTON}
        data-tip={forwardTip}
        aria-label="Forward"
        data-testid="nav-forward"
      >
        <Icon icon={ArrowRight} size={16} />
      </button>
    </div>
  )

  const newDot = dot && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-accent pointer-events-none" />

  let gear
  if (settingsOpen) {
    gear = (
      <button
        type="button"
        onClick={toggleSettings}
        className={`${ICON_BUTTON_FRAME} relative group/on text-fg hover:bg-elevated-hover`}
        data-tip="Close"
        aria-label="Close Settings"
        data-testid="settings-menu-trigger"
      >
        <Icon icon={Settings} size={16} />
        {newDot}
        <OnStrip />
      </button>
    )
  } else if (closePage) {
    // A page over the editor: the gear becomes Back (Nova › Window chrome ›
    // Settings gear).
    gear = (
      <button
        type="button"
        onClick={closePage}
        className={ICON_BUTTON}
        data-tip="Back"
        aria-label="Back"
        data-testid="page-back"
      >
        <Icon icon={ArrowLeft} size={16} />
      </button>
    )
  } else {
    gear = (
      <button
        type="button"
        onClick={toggleSettings}
        className={`${ICON_BUTTON} relative`}
        data-tip={settingsTip}
        aria-label={dot ? 'Settings, something new' : 'Settings'}
        data-testid="settings-menu-trigger"
      >
        <Icon icon={Settings} size={16} />
        {newDot}
      </button>
    )
  }

  const appControls = (
    <div className="flex items-center gap-3 shrink-0">
      {/* The moon in dark mode, the sun in light: two equal choices, so no
          on state (Nova › Buttons and controls). */}
      {showThemeButton && (
        <button
          type="button"
          onClick={() => runCommand('prefs.toggleTheme')}
          className={ICON_BUTTON}
          data-tip="Theme"
          aria-label={`Theme: ${dark ? 'Dark' : 'Light'}`}
          data-testid="theme-toggle"
        >
          <Icon icon={dark ? MoonSlim : Sun} size={16} />
        </button>
      )}
      {gear}
    </div>
  )

  if (mac) {
    return (
      <div
        className="relative z-10 h-[53px] pb-px pl-24 pr-5 shrink-0 flex items-center gap-10 bg-toolbar edge-b app-drag"
        data-testid="quickstrip"
      >
        {logo}
        <SearchField />
        <div className="flex items-center gap-10 shrink-0">
          {pageControls}
          {appControls}
        </div>
      </div>
    )
  }

  // Folded, the bar's own buttons come back as items of the More menu.
  const folded = fit === 'folded'
  const foldItems: MenuItem[] = [
    { label: '&Back', combo: 'Alt+Left', disabled: !canBack, action: () => navigate('back') },
    { label: 'Fo&rward', combo: 'Alt+Right', disabled: !canForward, action: () => navigate('forward') },
    SEPARATOR_ITEM,
    ...(showThemeButton
      ? [{ label: '&Dark theme', checked: dark, action: () => runCommand('prefs.toggleTheme') }]
      : []),
    settingsOpen
      ? { label: 'Close settin&gs', action: toggleSettings }
      : { label: 'Settin&gs', keyId: 'prefs.settings', action: toggleSettings },
    ...(closePage && !settingsOpen ? [{ label: '&Close page', action: closePage }] : []),
  ]

  return (
    <div
      ref={barRef}
      className="relative z-10 h-[53px] pb-px pl-2.5 shrink-0 flex items-center gap-10 bg-toolbar edge-b app-drag"
      style={OVERLAY_PADDING}
      data-testid="quickstrip"
    >
      <div ref={groupRef} className="flex items-center gap-10 shrink-0">
        <MenuBar {...menu} fold={{ folded, items: foldItems, dot }} />
        {!folded && pageControls}
        {!folded && appControls}
      </div>
      <SearchField />
      {fit === 'full' && logo}
      {fit === 'mark' && (
        <img src={logoUrl} alt="" className="w-[30px] h-[30px] shrink-0" draggable={false} />
      )}
    </div>
  )
}
