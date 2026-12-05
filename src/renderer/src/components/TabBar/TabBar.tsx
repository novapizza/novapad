import React, { useRef, useState, useCallback, useEffect } from 'react'
import { X, Plus, ChevronLeft, ChevronRight, Settings as SettingsIcon, Keyboard, Puzzle, Lock, Eye, Columns2, Braces, Sparkles } from 'lucide-react'
import { Icon } from '../nova/Icon'
import { OnStrip } from '../nova/OnStrip'
import { TOOL_BUTTON } from '../nova/button-classes'
import { useKeyTip } from '../editor/TopBar'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  ContextMenuSub,
  ContextMenuSubTrigger,
  ContextMenuSubContent,
} from '../ui/context-menu'
import { useEditorStore } from '../../store/editorStore'
import { useUIStore } from '../../store/uiStore'
import { detectPreviewKind } from '../../utils/previewKind'
import { cn } from '../../lib/utils'
import { fileManagerName } from '../../utils/platform'
import { inView, type ViewName } from '../../utils/editorViews'

interface TabBarProps {
  /** Async — dirty buffers show a modal confirm before closing. */
  onClose?: (id: string) => void | Promise<void>
  onNewFile?: () => void
  /** Re-read the buffer's file from disk (dirty buffers confirm first). */
  onReload?: (id: string) => void
  /** Which editor view this bar belongs to (Notepad++ main/sub view). Default main. */
  view?: ViewName
  /** Sub view only: closes the whole view (its tabs move back to main). */
  onCloseView?: () => void
}

/** A tab: a framed 28px button on a div, since it holds its own close
 *  button (design/STYLEGUIDE.md › Tab bar: the compact bar, Jasper
 *  2026-12-05; the look is NovaFinder's tab at the toolbar's size). */
const TAB =
  'group/on relative h-7 max-w-[220px] pl-2.5 pr-1 inline-flex items-center gap-1.5 rounded-md bg-elevated border border-line text-xs font-medium flex-shrink-0 whitespace-nowrap hover:bg-elevated-hover hover:text-fg'

export const TabBar: React.FC<TabBarProps> = ({ onClose, onNewFile, onReload, view = 'main', onCloseView }) => {
  const newTip = useKeyTip('New', 'file.new')
  const sidePreviewTip = useKeyTip('Side preview', 'view.preview')
  const allBuffers = useEditorStore((s) => s.buffers)
  const activeId = useEditorStore((s) => s.activeId)
  const focusedView = useEditorStore((s) => s.focusedView)
  const viewActiveId = useEditorStore((s) => (view === 'main' ? s.mainActiveId : s.subActiveId))
  const { activateInView, closeCloneInView, cloneToOtherView, moveToOtherView, setFocusedView } = useEditorStore.getState()
  // This view's tabs, in the shared order.
  const buffers = allBuffers.filter((b) => inView(b, view))
  const isSub = view === 'sub'
  const isFocusedView = focusedView === view
  // Closing a clone only removes it from this view; anything else really closes.
  const closeTab = (id: string): void | Promise<void> => {
    if (closeCloneInView(id, view)) return
    return onClose?.(id)
  }
  // New documents open in the view they were asked for from.
  const newFileHere = (): void => {
    setFocusedView(view)
    onNewFile?.()
  }

  // VS Code-style preview toggles, shown next to the "+" button when the active
  // buffer is previewable (markdown / json / csv / SQL plan). Depend on language
  // + path only — not content — so they don't re-render on every keystroke.
  const activeBuf = allBuffers.find((b) => b.id === activeId)
  const isPreviewable =
    !isSub &&
    !!activeBuf && activeBuf.kind === 'file' && detectPreviewKind(activeBuf.language, activeBuf.filePath, null) !== null
  const showPreview = useUIStore((s) => s.showPreview)
  const previewFullscreen = useUIStore((s) => s.previewFullscreen)
  const previewLayout = useUIStore((s) => s.previewLayout)
  const inlineActive = showPreview && !previewFullscreen && previewLayout === 'inline'
  const sideActive = showPreview && !previewFullscreen && previewLayout === 'side'
  // Icon 1 — preview replaces the source in the current tab (in place, not split).
  const toggleInlinePreview = useCallback(() => {
    const ui = useUIStore.getState()
    if (ui.showPreview && !ui.previewFullscreen && ui.previewLayout === 'inline') {
      ui.setShowPreview(false)
    } else {
      ui.setPreviewFullscreen(false)
      ui.setPreviewLayout('inline')
      ui.setShowPreview(true)
    }
  }, [])
  // Icon 2 — preview beside the source (same as the Ctrl/Cmd+P shortcut).
  const toggleSidePreview = useCallback(() => {
    const ui = useUIStore.getState()
    if (ui.showPreview && !ui.previewFullscreen && ui.previewLayout === 'side') {
      ui.setShowPreview(false)
    } else {
      ui.setPreviewFullscreen(false)
      ui.setPreviewLayout('side')
      ui.setShowPreview(true)
    }
  }, [])
  const dragRef = useRef<string | null>(null)
  const dragOverRef = useRef<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  // --- Scroll logic ---
  const checkScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    setCanScrollLeft(el.scrollLeft > 0)
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 1)
  }, [])

  useEffect(() => {
    checkScroll()
    const el = scrollRef.current
    if (!el) return
    el.addEventListener('scroll', checkScroll)
    const ro = new ResizeObserver(checkScroll)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', checkScroll); ro.disconnect() }
  }, [buffers.length, checkScroll])

  // Scroll active tab into view
  useEffect(() => {
    if (!viewActiveId || !scrollRef.current) return
    const tab = scrollRef.current.querySelector(`[data-tab-id="${viewActiveId}"]`) as HTMLElement
    tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [viewActiveId])

  const handleWheel = (e: React.WheelEvent) => {
    if (scrollRef.current) scrollRef.current.scrollLeft += e.deltaY
  }

  // --- Drag-reorder ---
  const handleDragStart = (id: string) => { dragRef.current = id }

  const handleDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault()
    dragOverRef.current = id
  }

  const handleDrop = () => {
    const from = dragRef.current
    const to = dragOverRef.current
    if (!from || !to || from === to) return
    useEditorStore.setState((s) => {
      const bufs = [...s.buffers]
      const fromIdx = bufs.findIndex((b) => b.id === from)
      const toIdx = bufs.findIndex((b) => b.id === to)
      const [removed] = bufs.splice(fromIdx, 1)
      bufs.splice(toIdx, 0, removed)
      return { buffers: bufs }
    })
    dragRef.current = null
    dragOverRef.current = null
  }

  // --- Context menu actions ---
  // Close sequentially: each dirty buffer raises its own modal confirm, and
  // firing them all at once would stack N native dialogs on top of each other.
  const closeSequentially = async (ids: string[]) => {
    for (const id of ids) await closeTab(id)
  }

  const closeOthers = (id: string) => {
    void closeSequentially(buffers.filter((b) => b.id !== id).map((b) => b.id))
  }

  const closeAll = () => {
    void closeSequentially(buffers.map((b) => b.id))
  }

  const copyPath = (id: string) => {
    const buf = buffers.find((b) => b.id === id)
    if (buf?.filePath) navigator.clipboard.writeText(buf.filePath)
  }

  const revealInExplorer = (id: string) => {
    const buf = buffers.find((b) => b.id === id)
    if (buf?.filePath) window.api.file.reveal(buf.filePath)
  }

  // "Compare with…" pulls live content out of each buffer's Monaco model so
  // unsaved edits show up in the diff (falling back to the persisted `content`
  // for ghost / not-yet-loaded buffers).
  const openCompare = useUIStore.getState().openCompare
  const compareWith = (leftId: string, rightId: string) => {
    const a = allBuffers.find((b) => b.id === leftId)
    const b = allBuffers.find((b) => b.id === rightId)
    if (!a || !b) return
    const aContent = a.model?.getValue() ?? a.content ?? ''
    const bContent = b.model?.getValue() ?? b.content ?? ''
    openCompare({ title: a.title, content: aContent }, { title: b.title, content: bContent })
  }

  if (buffers.length === 0) return null

  // Double-clicking the empty area of the tab bar (anywhere not on a tab)
  // creates a new document, mirroring common browser/IDE UX.
  const handleBarDoubleClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement
    if (target.closest('[data-tab-id]')) return
    if (target.closest('button')) return
    newFileHere()
  }

  return (
    <div
      className="relative h-[41px] pb-px px-2.5 shrink-0 flex items-center gap-2 bg-content edge-b"
      data-testid={isSub ? 'tabbar-sub' : 'tabbar'}
      data-view={view}
      onDoubleClick={handleBarDoubleClick}
    >
      {canScrollLeft && (
        <button
          type="button"
          className={TOOL_BUTTON}
          onClick={() => scrollRef.current?.scrollBy({ left: -200 })}
          data-tip="Scroll"
          aria-label="Scroll tabs left"
        >
          <Icon icon={ChevronLeft} size={14} />
        </button>
      )}

      {/* Tabs scroll sideways; the bar's chevrons show while there's more. */}
      <div
        ref={scrollRef}
        role="tablist"
        className="flex-1 min-w-0 h-full flex items-center gap-2 overflow-x-hidden"
        onWheel={handleWheel}
      >
        {buffers.map((buf) => {
          // Large-JSON tabs are file-backed (path tooltip, unsaved dot) but
          // have no Monaco model, so they are excluded from Compare below.
          const isVirtual = buf.kind !== 'file' && buf.kind !== 'largeJson'
          const current = buf.id === viewActiveId
          const unsaved = !isVirtual && buf.isDirty
          const kindIcon =
            buf.kind === 'settings' ? SettingsIcon
            : buf.kind === 'shortcuts' ? Keyboard
            : buf.kind === 'whatsNew' ? Sparkles
            : buf.kind === 'pluginManager' || buf.kind === 'pluginDetail' ? Puzzle
            : buf.kind === 'largeJson' ? Braces
            : null
          return (
          <ContextMenu key={buf.id}>
            <ContextMenuTrigger asChild>
              <div
                role="tab"
                aria-selected={current}
                data-tab-id={buf.id}
                data-tab-title={buf.title}
                data-tab-kind={buf.kind}
                data-tab-dirty={buf.isDirty ? 'true' : 'false'}
                data-testid={current ? (isSub ? 'active-tab-sub' : 'active-tab') : undefined}
                className={cn(
                  TAB,
                  buf.missing ? 'border-warning-line text-warning-text'
                  : current ? 'text-fg'
                  : buf.loaded ? 'text-fg-secondary'
                  : 'text-fg-tertiary',
                )}
                onClick={() => activateInView(buf.id, view)}
                onAuxClick={(e) => { if (e.button === 1) void closeTab(buf.id) }}
                draggable
                onDragStart={() => handleDragStart(buf.id)}
                onDragOver={(e) => handleDragOver(e, buf.id)}
                onDrop={handleDrop}
                data-tip={buf.missing ? 'Deleted from disk' : isVirtual ? undefined : (buf.sourceUrl ?? buf.filePath ?? undefined)}
              >
                {kindIcon && <Icon icon={kindIcon} size={14} />}
                {buf.isReadOnly && <span data-testid="tab-readonly-icon" className="contents"><Icon icon={Lock} size={14} label="Read-only" /></span>}
                <span className="truncate">{buf.title}</span>

                {/* Close: shown on the current tab and under the pointer. An
                    unsaved file shows a dot in its place until then. */}
                <span className="relative w-5 h-5 shrink-0 flex items-center justify-center">
                  {unsaved && (
                    <span
                      aria-label="Unsaved"
                      data-testid="tab-unsaved-dot"
                      className="w-1.5 h-1.5 rounded-full bg-fg-secondary group-hover/on:invisible"
                    />
                  )}
                  <button
                    type="button"
                    className={cn(
                      'absolute inset-0 inline-flex items-center justify-center rounded-md text-fg-secondary hover:text-fg',
                      unsaved || !current ? 'invisible group-hover/on:visible' : '',
                    )}
                    onClick={(e) => { e.stopPropagation(); void closeTab(buf.id) }}
                    data-tip="Close"
                    aria-label={`Close ${buf.title}`}
                  >
                    <Icon icon={X} size={14} />
                  </button>
                </span>
                {/* The on strip marks the current tab of the view commands act on. */}
                {current && isFocusedView && <OnStrip rounded="rounded-[5px]" />}
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-52">
              <ContextMenuItem onClick={() => void closeTab(buf.id)}>Close</ContextMenuItem>
              <ContextMenuItem onClick={() => closeOthers(buf.id)}>Close others</ContextMenuItem>
              <ContextMenuItem onClick={() => closeAll()}>Close all</ContextMenuItem>
              {buf.kind === 'file' && (() => {
                // Only file buffers are eligible — virtual tabs (settings,
                // plugins, etc.) have no comparable content. Disable the
                // entry when there's nothing else open to diff against.
                const otherFileBuffers = allBuffers.filter(
                  (b) => b.id !== buf.id && b.kind === 'file'
                )
                return (
                  <>
                    <ContextMenuSeparator />
                    <ContextMenuItem data-testid="tab-move-other-view" onClick={() => moveToOtherView(buf.id, view)}>
                      Move to other view
                    </ContextMenuItem>
                    {/* Already a clone: it is in both views, nothing to clone. */}
                    {buf.view !== 'both' && (
                      <ContextMenuItem data-testid="tab-clone-other-view" onClick={() => cloneToOtherView(buf.id, view)}>
                        Clone to other view
                      </ContextMenuItem>
                    )}
                    <ContextMenuSeparator />
                    {otherFileBuffers.length === 0 ? (
                      <ContextMenuItem disabled>Compare with…</ContextMenuItem>
                    ) : (
                      <ContextMenuSub>
                        <ContextMenuSubTrigger>Compare with…</ContextMenuSubTrigger>
                        <ContextMenuSubContent className="w-56" data-testid="compare-with-submenu">
                          {otherFileBuffers.map((other) => (
                            <ContextMenuItem
                              key={other.id}
                              onClick={() => compareWith(buf.id, other.id)}
                              data-testid={`compare-with-${other.title}`}
                            >
                              <span className="truncate">{other.title}</span>
                            </ContextMenuItem>
                          ))}
                        </ContextMenuSubContent>
                      </ContextMenuSub>
                    )}
                    <ContextMenuSeparator />
                    {/* Untitled buffers have no on-disk source to reload from. */}
                    <ContextMenuItem disabled={!buf.filePath} onClick={() => onReload?.(buf.id)}>
                      Reload from disk
                    </ContextMenuItem>
                    <ContextMenuItem onClick={() => copyPath(buf.id)}>Copy path</ContextMenuItem>
                    <ContextMenuItem onClick={() => revealInExplorer(buf.id)}>Reveal in {fileManagerName()}</ContextMenuItem>
                  </>
                )
              })()}
            </ContextMenuContent>
          </ContextMenu>
          )
        })}
        {/* Filler eats the rest of the row so double-click anywhere past the
            last tab still hits the bar's onDoubleClick handler — gives tests
            a stable selector and gives users a bigger dbl-click target. */}
        <div data-testid="tabbar-filler" className="flex-1 min-w-[24px] h-full" />
      </div>

      {canScrollRight && (
        <button
          type="button"
          className={TOOL_BUTTON}
          onClick={() => scrollRef.current?.scrollBy({ left: 200 })}
          data-tip="Scroll"
          aria-label="Scroll tabs right"
        >
          <Icon icon={ChevronRight} size={14} />
        </button>
      )}

      {/* Preview toggles — only for previewable buffers (markdown/json/csv/SQL plan) */}
      {isPreviewable && (
        <div className="flex items-center gap-1 shrink-0" data-testid="preview-actions">
          <button
            type="button"
            onClick={toggleInlinePreview}
            aria-label="Toggle preview"
            aria-pressed={inlineActive}
            data-tip="Preview"
            data-testid="preview-toggle-inline"
            className={TOOL_BUTTON}
          >
            <Icon icon={Eye} size={14} />
            {inlineActive && <OnStrip rounded="rounded-md" />}
          </button>
          <button
            type="button"
            onClick={toggleSidePreview}
            aria-label="Open preview to the side"
            aria-pressed={sideActive}
            data-tip={sidePreviewTip}
            data-testid="preview-toggle-side"
            className={TOOL_BUTTON}
          >
            <Icon icon={Columns2} size={14} />
            {sideActive && <OnStrip rounded="rounded-md" />}
          </button>
        </div>
      )}

      <button
        type="button"
        className={TOOL_BUTTON}
        onClick={newFileHere}
        data-tip={newTip}
        aria-label="New file"
        data-testid={isSub ? 'tabbar-sub-new-btn' : 'tabbar-new-btn'}
      >
        <Icon icon={Plus} size={14} />
      </button>

      {onCloseView && (
        <button
          type="button"
          className={TOOL_BUTTON}
          onClick={onCloseView}
          aria-label="Close split view"
          data-tip="Close view"
          data-testid="split-close"
        >
          <Icon icon={X} size={14} />
        </button>
      )}
    </div>
  )
}
