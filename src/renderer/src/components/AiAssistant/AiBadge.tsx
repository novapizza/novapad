import React from 'react'
import { Sparkles } from 'lucide-react'
import { useAiStore } from '../../store/aiStore'
import { useConfigStore } from '../../store/configStore'
import { Icon } from '../nova/Icon'
import { useKeyTip } from '../editor/TopBar'
import { ICON_BUTTON_FRAME } from '../nova/button-classes'
import { OnStrip } from '../nova/OnStrip'
import { GeminiMark } from './GeminiMark'

/**
 * The provider badge over the editor, the way in and out of the chat panel:
 * a floating bar (Nova › Layers › Floating bars) 10px from the editor's
 * bottom right, holding one framed button with the provider's mark in its
 * own colours. While the panel is open the button shows the on strip.
 *
 * Rendered inside the editor's `relative` wrapper in App.tsx rather than fixed
 * to the viewport, so it tracks the editor pane when the sidebar, preview or
 * split view resize it.
 *
 * Visibility is the caller's job (App.tsx checks `aiEnabled`, `aiShowBadge`, and
 * that a real file tab is active) so this component stays presentational.
 */
export function AiBadge(): React.ReactElement {
  const panelOpen = useAiStore((s) => s.panelOpen)
  const togglePanel = useAiStore((s) => s.togglePanel)
  const tip = useKeyTip('Assistant', 'view.aiAssistant')
  // Claude Agent gets a neutral mark: NovaPad doesn't borrow Anthropic's logo.
  const isClaude = useConfigStore((s) => s.aiProvider === 'claude-agent')

  return (
    <div className="absolute bottom-2.5 right-2.5 z-20 p-2.5 rounded-lg bg-toolbar ring-1 ring-inset ring-line">
      <button
        type="button"
        onClick={togglePanel}
        data-tip={tip}
        aria-label="AI assistant"
        aria-pressed={panelOpen}
        data-testid="ai-badge"
        className={`${ICON_BUTTON_FRAME} relative group/on hover:bg-elevated-hover`}
      >
        {isClaude ? <Icon icon={Sparkles} size={16} className="text-fg" /> : <GeminiMark size={16} />}
        {panelOpen && <OnStrip />}
      </button>
    </div>
  )
}
