import React from 'react'
import { useUIStore } from '../../store/uiStore'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog'
import { Icon } from '../nova/Icon'
import { BUTTON } from '../nova/button-classes'
import { TOOLS, getTool } from './tools'

/**
 * The Tools dialog (design/STYLEGUIDE.md › Dialogs › Tools): Nova's dialog
 * with nothing to cancel, so it ends with Done and has no X; Esc closes it.
 * The tool list at the left is a list of pages (32px rows, gap-1, the
 * current one bg-accent text-on-accent); the picked tool fills the right.
 * The active tool comes from `uiStore.activeToolId`, so menu items can open
 * a tool directly.
 */
export function ToolsPanel(): React.ReactElement | null {
  const { toolsPanelOpen, activeToolId, openTool, closeTools } = useUIStore()

  if (!toolsPanelOpen) return null

  const active = getTool(activeToolId) ?? TOOLS[0]
  const ActiveComponent = active.Component

  return (
    <Dialog open onOpenChange={(open) => { if (!open) closeTools() }}>
      <DialogContent className="max-w-[min(960px,calc(100vw-32px))] h-[min(680px,calc(100vh-32px))]">
        <div className="flex-1 min-h-0 flex gap-3">
          <nav className="w-44 shrink-0 flex flex-col gap-1 overflow-y-auto pr-3 border-r border-line-subtle" aria-label="Tools">
            {TOOLS.map((t) => {
              const current = t.id === active.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => openTool(t.id)}
                  aria-current={current ? 'page' : undefined}
                  className={`h-8 px-2.5 shrink-0 flex items-center gap-2 rounded-lg text-left text-xs font-medium ${
                    current ? 'bg-accent text-on-accent' : 'text-fg-secondary hover:bg-elevated-hover hover:text-fg'
                  }`}
                >
                  <Icon icon={t.icon} size={16} />
                  <span className="truncate">{t.label}</span>
                </button>
              )
            })}
          </nav>

          <div className="flex-1 min-w-0 flex flex-col gap-3">
            <DialogHeader>
              <DialogTitle>{active.label}</DialogTitle>
              <p className="text-xs text-fg-secondary">{active.description}</p>
            </DialogHeader>
            <div className="flex-1 min-h-0 overflow-y-auto">
              <ActiveComponent />
            </div>
          </div>
        </div>

        <DialogFooter>
          <button type="button" onClick={closeTools} className={BUTTON}>
            Done
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
