import { useConfigStore } from '../store/configStore'
import { useEditorStore } from '../store/editorStore'
import { useUIStore } from '../store/uiStore'
import { canShowAiPanel } from '../utils/aiProjectContext'

type EditorSnapshot = Pick<ReturnType<typeof useEditorStore.getState>, 'buffers' | 'activeId'>

const isFileTabActive = ({ buffers, activeId }: EditorSnapshot): boolean =>
  buffers.some((b) => b.id === activeId && b.kind === 'file')

/** Whether the AI panel has something to work on, whether or not AI is turned on. */
export function useAiPanelUsable(): boolean {
  const hasFileTab = useEditorStore(isFileTabActive)
  const hasFolder = useUIStore((s) => s.workspaceFolder !== null)
  const provider = useConfigStore((s) => s.aiProvider)
  return canShowAiPanel({ hasFileTab, hasFolder, provider })
}

/** The same answer outside React, for commands. */
export function isAiPanelUsable(): boolean {
  return canShowAiPanel({
    hasFileTab: isFileTabActive(useEditorStore.getState()),
    hasFolder: useUIStore.getState().workspaceFolder !== null,
    provider: useConfigStore.getState().aiProvider
  })
}
