import React from 'react'
import { X } from 'lucide-react'
import { runCommand } from '../../commands/registry'
import { useAiStore } from '../../store/aiStore'
import { useConfigStore } from '../../store/configStore'
import { useUIStore } from '../../store/uiStore'
import { PROJECT_PROVIDER } from '../../utils/aiProjectContext'
import { EmptyState } from '../nova/Feedback'
import { Icon } from '../nova/Icon'
import { ClaudeLogo } from '../nova/icons'
import { PanelHeader } from '../nova/PanelHeader'
import { BARE_ICON_BUTTON, BUTTON } from '../nova/button-classes'
import AiChatPanel from './AiChatPanel'
import { AgentPanel } from './agent/AgentPanel'

export interface AiPanelProps {
  saveBuffer: (id: string) => Promise<boolean>
  openFiles: (paths: string[]) => Promise<void>
}

/** The docked AI panel: Claude working in the open folder, or Gemini's chat about the open file. */
export default function AiPanel(props: AiPanelProps): React.ReactElement {
  const provider = useConfigStore((s) => s.aiProvider)
  const folder = useUIStore((s) => s.workspaceFolder)

  if (provider !== PROJECT_PROVIDER) return <AiChatPanel />
  return folder ? <AgentPanel folder={folder} {...props} /> : <NoFolder />
}

/** Claude Code always works in a folder. */
function NoFolder(): React.ReactElement {
  return (
    <div className="flex h-full flex-col overflow-hidden bg-toolbar" data-testid="agent-no-folder">
      <PanelHeader title="Claude Agent">
        <button
          type="button"
          onClick={useAiStore.getState().closePanel}
          className={BARE_ICON_BUTTON}
          data-tip="Close"
          aria-label="Close AI assistant"
          data-testid="ai-close"
        >
          <Icon icon={X} size={16} />
        </button>
      </PanelHeader>
      <div className="flex-1 min-h-0 bg-content p-3 flex flex-col items-center justify-center gap-3">
        <EmptyState icon={ClaudeLogo} label="Claude works in a folder. Open one to start." className="!py-0" />
        <button type="button" onClick={() => runCommand('file.openFolder')} className={BUTTON}>
          Open folder…
        </button>
      </div>
    </div>
  )
}
