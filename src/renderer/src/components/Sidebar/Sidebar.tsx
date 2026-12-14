import React from 'react'
import { PanelGroup, Panel, PanelResizeHandle } from 'react-resizable-panels'
import { useUIStore } from '../../store/uiStore'
import { FileBrowserPanel } from '../FileBrowser/FileBrowserPanel'
import { FunctionListPanel } from '../FunctionList/FunctionListPanel'
import { DocumentMapPanel } from '../DocumentMap/DocumentMapPanel'
import { NotesPanel } from '../Notes/NotesPanel'
import { PluginViewHost } from './PluginViewHost'
import { usePluginStore } from '../../store/pluginStore'
import { findPluginView, isPluginPanel } from '../../utils/pluginViews'
import { TerminalPanel } from '../Terminal/TerminalPanel'

// Must match UIState['sidebarPanel'] in store/uiStore.ts.
// 'search' and 'plugins' are reachable from SideNav but those handlers open
// the Find dialog / Plugin Manager tab instead of switching the sidebar, so
// in practice the sidebar renders the 'files', 'functions' and 'docmap'
// panels. 'search'/'plugins' are kept here as defensive fallbacks.
//
// Notes is NOT one of these. It is a second, independently-toggled view stacked
// below whichever panel is active (see uiStore.showNotes), so opening Notes
// doesn't take the File browser away.
type SidebarPanelId = 'files' | 'search' | 'plugins' | 'functions' | 'docmap' | 'terminal'

/**
 * The sidebar (design/STYLEGUIDE.md › Sidebar; copies NovaGitX's side panels
 * and NovaFinder's sidebar): bg-toolbar. Its `line` edge at the right is the
 * 1px resize handle in App.tsx. Each panel draws its own 53px PanelHeader
 * (name at the Section rank, its actions, a bare close button), so a panel's
 * actions sit in its header.
 */
export function Sidebar() {
  const { sidebarPanel, setShowSidebar, showNotes, hideNotes } = useUIStore()
  const pluginViews = usePluginStore((s) => s.views)
  const closeSidebar = (): void => setShowSidebar(false)

  const panels: Record<SidebarPanelId, React.ReactNode> = {
    files:     <FileBrowserPanel onClose={closeSidebar} />,
    search:    <FileBrowserPanel onClose={closeSidebar} />,
    plugins:   <FileBrowserPanel onClose={closeSidebar} />,
    functions: <FunctionListPanel onClose={closeSidebar} />,
    docmap:    <DocumentMapPanel onClose={closeSidebar} />,
    terminal:  <TerminalPanel onClose={closeSidebar} />,
  }

  // A plugin view panel (plugin:<name>/<viewId>); keyed so switching between
  // two plugin views mounts a fresh iframe. Its header close button hides the
  // sidebar like every other panel; it does not end the plugin's session,
  // which ends only on the view's own port message or on deactivate()
  // (NOT-020's contract, kept by user decision on NOT-027).
  const pluginView = isPluginPanel(sidebarPanel) ? findPluginView(sidebarPanel, pluginViews) : undefined
  const content = isPluginPanel(sidebarPanel)
    ? pluginView && <PluginViewHost key={sidebarPanel} view={pluginView} onClose={closeSidebar} />
    : panels[sidebarPanel]

  const primaryView = <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{content}</div>

  return (
    <div className="flex flex-col h-full bg-toolbar overflow-hidden" data-testid="sidebar">
      {showNotes ? (
        // Two stacked views with a draggable divider, like VS Code's Explorer
        // over Outline. Notes has its own close, which hides only Notes.
        <PanelGroup direction="vertical" id="sidebar-views" className="flex-1 min-h-0">
          <Panel id="sidebar-primary-view" order={1} defaultSize={55} minSize={15} className="flex flex-col overflow-hidden">
            {primaryView}
          </Panel>
          {/* Resize handle: a 1px line with the resize pointer and no hover
              colour (design/STYLEGUIDE.md › Levels), as App.tsx's. */}
          <PanelResizeHandle
            id="sidebar-notes-resize"
            className="relative h-px shrink-0 bg-line cursor-row-resize after:absolute after:inset-x-0 after:-top-1 after:-bottom-1 after:content-['']"
          />
          <Panel id="sidebar-notes-view" order={2} defaultSize={45} minSize={15} className="flex flex-col overflow-hidden">
            <NotesPanel onClose={hideNotes} />
          </Panel>
        </PanelGroup>
      ) : (
        primaryView
      )}
    </div>
  )
}
