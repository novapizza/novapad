import { useEffect, useRef } from 'react'
import { Power } from 'lucide-react'
import { PanelHeader } from '../nova/PanelHeader'
import { Icon } from '../nova/Icon'
import { BARE_ICON_BUTTON } from '../nova/button-classes'
import { getTerminalSession } from '../../store/terminalStore'
import { useUIStore } from '../../store/uiStore'
import { createXtermView } from './xtermView'

/**
 * The Terminal side panel: an interactive pwsh session drawn by xterm.js.
 * Hiding the panel (its close button, another panel, the sidebar toggle) only
 * detaches the view; pwsh keeps running and its output is replayed on return.
 * Kill ends the session (terminal:dispose) and closes the panel; opening the
 * panel again starts a new pwsh.
 */
export function TerminalPanel({ onClose }: { onClose: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const view = createXtermView(hostRef.current!)
    const session = getTerminalSession()
    session.attach(view)
    view.focus()
    return () => {
      session.detach()
      view.dispose()
    }
  }, [])

  const kill = (): void => {
    getTerminalSession().close().catch((err: unknown) =>
      useUIStore.getState().addToast("Couldn't stop the terminal", 'error', {
        detail: err instanceof Error ? err.message : String(err)
      })
    )
    onClose()
  }

  return (
    <div className="flex flex-col h-full overflow-hidden" data-testid="terminal-panel">
      <PanelHeader title="Terminal" onClose={onClose} closeTip="Hide" closeLabel="Hide terminal">
        <button type="button" onClick={kill} className={BARE_ICON_BUTTON} data-tip="Kill" aria-label="Kill terminal">
          <Icon icon={Power} size={16} />
        </button>
      </PanelHeader>
      <div className="flex-1 min-h-0 bg-toolbar pl-2 pt-1 overflow-hidden">
        <div ref={hostRef} className="h-full w-full overflow-hidden" data-testid="terminal-host" />
      </div>
    </div>
  )
}
