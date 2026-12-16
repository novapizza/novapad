import { useEffect, useRef } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { MAX_TERMINALS } from '../../../../shared/terminal'
import { useUIStore } from '../../store/uiStore'
import { editorRegistry } from '../../utils/editorRegistry'
import { Icon } from '../nova/Icon'
import { BARE_DANGER_ICON_BUTTON, BARE_ICON_BUTTON } from '../nova/button-classes'
import { focusTerminal, mountTerminals, terminalTabs, useTerminalTabs } from './terminalHost'

/** The terminal under its panel header: a row of session tabs, then the active session's screen. */
export function TerminalView() {
  const { tabs, activeId } = useTerminalTabs()
  const focusNonce = useUIStore((s) => s.terminalFocusNonce)
  const slotRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const unmount = mountTerminals(slotRef.current!)
    return () => {
      unmount()
      // Closed while it had the keyboard, not moved: the editor gets it. Focus left nowhere means it
      // was in here; anywhere else (Find, a rename) it stays.
      if (!useUIStore.getState().terminalOpen && document.activeElement === document.body) {
        editorRegistry.get()?.focus()
      }
    }
  }, [])

  useEffect(() => {
    if (focusNonce > 0) focusTerminal()
  }, [focusNonce])

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-editor" data-testid="terminal">
      <div className="shrink-0 flex items-center gap-1 px-2 py-1">
        <div className="min-w-0 flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Terminal sessions">
          {tabs.map(({ sessionId, title }) => (
            <button
              key={sessionId}
              type="button"
              role="tab"
              aria-selected={sessionId === activeId}
              onClick={() => terminalTabs.select(sessionId)}
              className={`h-7 px-2 shrink-0 rounded-md border text-xs font-medium ${
                sessionId === activeId
                  ? 'bg-elevated border-line text-fg'
                  : 'border-transparent text-fg-secondary hover:bg-toolbar-hover hover:text-fg'
              }`}
            >
              {title}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={BARE_ICON_BUTTON}
          onClick={() => terminalTabs.newSession()}
          disabled={tabs.length >= MAX_TERMINALS}
          data-tip="New session"
          aria-label="New session"
        >
          <Icon icon={Plus} />
        </button>
        <div className="flex-1" />
        <button
          type="button"
          className={BARE_DANGER_ICON_BUTTON}
          onClick={() => terminalTabs.endSession()}
          disabled={activeId === null}
          data-tip="End session"
          aria-label="End session"
        >
          <Icon icon={Trash2} />
        </button>
      </div>
      {/* Every key is the shell's, except the one that toggles this panel. */}
      <div
        ref={slotRef}
        className="flex-1 min-h-0 pl-3 pb-1"
        data-own-shortcuts="*"
        data-pass-commands="view.terminal"
      />
    </div>
  )
}
