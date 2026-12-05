import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Icon } from './Icon'
import { BARE_ICON_BUTTON } from './button-classes'

/**
 * The header of a side panel, the sidebar, a preview or the bottom panel
 * (design/STYLEGUIDE.md › Sidebar, Side panels; copies NovaGitX's side
 * panels): 53px including its edge line, bg-toolbar, the name at the Section
 * rank, the panel's own controls, then a bare close button. `children` sit
 * between the title and the close button, gap-3.
 */
export function PanelHeader({ title, meta, children, onClose, closeLabel = 'Close', closeTip = 'Close', testId }: {
  title: ReactNode
  /** A count or status after the title, at the Meta rank. */
  meta?: ReactNode
  children?: ReactNode
  onClose?: () => void
  closeLabel?: string
  closeTip?: string
  testId?: string
}) {
  return (
    <div className="h-[53px] pb-px pl-3 pr-2.5 shrink-0 flex items-center gap-3 bg-toolbar edge-b" data-testid={testId}>
      <div className="flex-1 min-w-0 flex items-baseline gap-2">
        <h2 className="truncate text-sm font-semibold text-fg">{title}</h2>
        {meta != null && <span className="shrink-0 text-[10px] font-medium text-fg-secondary tabular-nums">{meta}</span>}
      </div>
      {children && <div className="flex items-center gap-3 shrink-0">{children}</div>}
      {onClose && (
        <button type="button" onClick={onClose} className={BARE_ICON_BUTTON} data-tip={closeTip} aria-label={closeLabel}>
          <Icon icon={X} size={16} />
        </button>
      )}
    </div>
  )
}
