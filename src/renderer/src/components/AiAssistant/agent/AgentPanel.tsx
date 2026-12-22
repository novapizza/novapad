import React, { useEffect, useRef, useState } from 'react'
import { MessageSquarePlus, Sparkles, X } from 'lucide-react'
import { useAgentStore } from '../../../store/agentStore'
import { useAiStore } from '../../../store/aiStore'
import { useUIStore } from '../../../store/uiStore'
import { saveForClaude } from '../../../utils/agentSave'
import { folderName } from '../../../utils/aiProjectContext'
import { EmptyState, Wait } from '../../nova/Feedback'
import { Icon } from '../../nova/Icon'
import { PanelHeader } from '../../nova/PanelHeader'
import { BARE_ICON_BUTTON, BUTTON } from '../../nova/button-classes'
import type { AiPanelProps } from '../AiPanel'
import { AgentAskCard } from './AgentAskCard'
import { AgentComposer } from './AgentComposer'
import { AgentItem } from './AgentItem'
import { SessionsMenu } from './SessionsMenu'

const NEAR_BOTTOM_PX = 120

/** Claude Code working in the open folder. See .docs/features/claude-agent-panel. */
export function AgentPanel({ folder, viewSwitch, saveBuffer, openFiles }: Omit<AiPanelProps, 'hasFileTab'> & {
  folder: string
  viewSwitch: React.ReactNode
}): React.ReactElement {
  const timeline = useAgentStore((s) => s.timeline)
  const isStarting = useAgentStore((s) => s.isStarting)
  const isSending = useAgentStore((s) => s.isSending)
  const isLoadingHistory = useAgentStore((s) => s.isLoadingHistory)
  const queue = useAgentStore((s) => s.queue)
  const { useFolder: showFolder, reply, rewind, newConversation } = useAgentStore.getState()
  const isReady = useClaudeInstalled()
  const scrollRef = useStickToBottom([timeline, queue, isStarting])

  useEffect(() => showFolder(folder), [folder, showFolder])

  useEffect(() => useAgentStore.getState().setSaver((m) => saveForClaude(folder, m.context !== null, saveBuffer)), [folder, saveBuffer])

  const isEmpty = timeline.items.length === 0
  const isWorking = (timeline.isBusy || isSending) && !isStarting && timeline.asks.length === 0

  return (
    <div className="flex h-full flex-col overflow-hidden bg-toolbar" data-testid="agent-panel">
      <PanelHeader title={viewSwitch}>
        <SessionsMenu />
        <button
          type="button"
          onClick={newConversation}
          disabled={isEmpty}
          className={BARE_ICON_BUTTON}
          data-tip="New conversation"
          aria-label="New conversation"
          data-testid="agent-new"
        >
          <Icon icon={MessageSquarePlus} size={16} />
        </button>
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

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto bg-content p-3" data-testid="agent-transcript">
        {isReady === false ? (
          <div className="h-full flex flex-col items-center justify-center gap-3">
            <EmptyState icon={Sparkles} label="Claude Code isn't set up yet" className="!py-0" />
            <button type="button" onClick={() => useUIStore.getState().openSettings('ai')} className={BUTTON}>
              Set up AI assistant…
            </button>
          </div>
        ) : isEmpty && !isStarting && !isSending && !isLoadingHistory ? (
          <EmptyState icon={Sparkles} label={`Ask Claude to work in ${folderName(folder)}`} className="h-full !py-0" />
        ) : (
          <div className="flex flex-col gap-3">
            {timeline.items.map((item) => (
              <AgentItem
                key={item.id}
                item={item}
                canUndo={!timeline.isBusy}
                onUndo={rewind}
                onOpenFile={(path) => void openFiles([path])}
              />
            ))}
            {timeline.asks.map((ask) => (
              <AgentAskCard key={ask.id} ask={ask} folder={folder} onReply={(r) => reply(ask.id, r)} />
            ))}
            {isLoadingHistory && <Wait label="Opening the conversation…" className="!justify-start !py-0" />}
            {isStarting && <Wait label="Starting Claude Code…" className="!justify-start !py-0" />}
            {isWorking && <Wait label={timeline.isThinking ? 'Thinking…' : 'Working…'} className="!justify-start !py-0" />}
            {queue.map((m, i) => (
              <p key={i} className="px-3 py-2 rounded-lg border border-line-subtle whitespace-pre-wrap break-words text-xs text-fg-tertiary">
                {m.text || 'Image'} (waiting)
              </p>
            ))}
          </div>
        )}
      </div>

      <AgentComposer folder={folder} isDisabled={isReady === false} />
    </div>
  )
}

/** null while it's being checked. */
function useClaudeInstalled(): boolean | null {
  const [isInstalled, setIsInstalled] = useState<boolean | null>(null)
  useEffect(() => {
    let isCurrent = true
    void window.api.ai.status('claude-agent').then((s) => {
      if (isCurrent) setIsInstalled(s.hasKey)
    })
    return () => {
      isCurrent = false
    }
  }, [])
  return isInstalled
}

/** Follow new content, but don't fight a user who scrolled up. */
function useStickToBottom(changes: unknown[]): React.RefObject<HTMLDivElement> {
  const ref = useRef<HTMLDivElement>(null)
  const isPinned = useRef(true)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let width = el.clientWidth
    let height = el.clientHeight
    const onScroll = (): void => {
      // A resize scrolls too, before the observer below hears of it.
      if (el.clientWidth !== width || el.clientHeight !== height) return
      isPinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
    }
    el.addEventListener('scroll', onScroll)
    // A shorter panel must not push the newest entry out of sight.
    const observer = new ResizeObserver(() => {
      width = el.clientWidth
      height = el.clientHeight
      if (isPinned.current) el.scrollTop = el.scrollHeight
    })
    observer.observe(el)
    return () => {
      el.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [])
  useEffect(() => {
    if (ref.current && isPinned.current) ref.current.scrollTop = ref.current.scrollHeight
    // The caller lists what makes the transcript grow.
  }, changes)
  return ref
}
