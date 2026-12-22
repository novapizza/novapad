import React from 'react'
import { useConfigStore } from '../../store/configStore'
import { useUIStore } from '../../store/uiStore'
import { PROJECT_PROVIDER } from '../../utils/aiProjectContext'
import { Segmented } from '../nova/Segmented'
import AiChatPanel from './AiChatPanel'
import { AgentPanel } from './agent/AgentPanel'

export interface AiPanelProps {
  /** False on Welcome and on tabs that aren't files: the chat has nothing to ask about. */
  hasFileTab: boolean
  saveBuffer: (id: string) => Promise<boolean>
  openFiles: (paths: string[]) => Promise<void>
}

/**
 * The docked AI panel. Claude Agent with a folder open can work in that folder
 * (Agent); otherwise, or by choice, it's the simple chat about the open file.
 */
export default function AiPanel(props: AiPanelProps): React.ReactElement {
  const provider = useConfigStore((s) => s.aiProvider)
  const view = useConfigStore((s) => s.aiClaudeView)
  const setProp = useConfigStore((s) => s.setProp)
  const folder = useUIStore((s) => s.workspaceFolder)

  if (provider !== PROJECT_PROVIDER || !folder) return <AiChatPanel />

  const viewSwitch = !props.hasFileTab ? (
    'Claude Agent'
  ) : (
    <div data-testid="ai-view-switch">
      <Segmented
        value={view}
        onChange={(v) => setProp('aiClaudeView', v)}
        options={[
          { key: 'agent', label: 'Agent', tip: 'Works in the open folder' },
          { key: 'chat', label: 'Chat', tip: 'Answers about the open file' }
        ]}
      />
    </div>
  )
  return view === 'agent' || !props.hasFileTab ? (
    <AgentPanel folder={folder} viewSwitch={viewSwitch} {...props} />
  ) : (
    <AiChatPanel viewSwitch={viewSwitch} />
  )
}
