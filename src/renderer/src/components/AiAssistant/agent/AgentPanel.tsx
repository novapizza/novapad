import React, { useCallback, useEffect, useRef, useState } from 'react'
import { MessageSquarePlus, X } from 'lucide-react'
import { useAgentChat, useAgentStore } from '../../../store/agentStore'
import { useAiStore } from '../../../store/aiStore'
import { useUIStore } from '../../../store/uiStore'
import { ATTACH_DROP_ATTRIBUTE } from '../../../hooks/useFileDrop'
import { useStickToBottom } from '../../../hooks/useStickToBottom'
import { saveForClaude } from '../../../utils/agentSave'
import type { TimelineItem } from '../../../utils/agentTimeline'
import { folderName } from '../../../utils/aiProjectContext'
import { EmptyState, Wait } from '../../nova/Feedback'
import { Icon } from '../../nova/Icon'
import { ClaudeLogo } from '../../nova/icons'
import { PanelHeader } from '../../nova/PanelHeader'
import { BARE_ICON_BUTTON, BUTTON } from '../../nova/button-classes'
import type { AiPanelProps } from '../AiPanel'
import { AgentAskCard } from './AgentAskCard'
import { AgentComposer } from './AgentComposer'
import { AgentItem } from './AgentItem'
import { ChatTabs } from './ChatTabs'
import { SessionsMenu } from './SessionsMenu'

/** Steps sit together as one list; a new question starts a new part. */
function spaceBefore(item: TimelineItem, previous: TimelineItem | undefined): string {
  if (!previous) return ''
  if (item.kind === 'tool' && previous.kind === 'tool') return 'mt-0.5'
  return item.kind === 'user' ? 'mt-5' : 'mt-2.5'
}

/** Claude Code working in the open folder. See .docs/features/claude-agent-panel. */
export function AgentPanel({ folder, saveBuffer, openFiles }: AiPanelProps & { folder: string }): React.ReactElement {
  const chatId = useAgentChat((c) => c.id)
  const isEmpty = useAgentChat((c) => c.timeline.items.length === 0)
  const { useFolder: showFolder, newConversation } = useAgentStore.getState()
  const isReady = useClaudeInstalled()

  useEffect(() => showFolder(folder), [folder, showFolder])

  useEffect(() => useAgentStore.getState().setSaver((m) => saveForClaude(folder, m.context !== null, saveBuffer)), [folder, saveBuffer])

  const onDrop = (e: React.DragEvent): void => {
    const files = [...e.dataTransfer.files]
    if (files.length === 0) return
    e.preventDefault()
    void useAgentStore.getState().attach(files)
  }

  return (
    <div
      className="flex h-full flex-col overflow-hidden bg-toolbar"
      data-testid="agent-panel"
      // useFileDrop.ts opens files dropped anywhere else.
      {...(isReady !== false && { [ATTACH_DROP_ATTRIBUTE]: '', onDrop })}
    >
      <PanelHeader title="Claude Agent">
        <div className="flex items-center gap-1">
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
        </div>
      </PanelHeader>
      <ChatTabs />
      {/* Its own scroll position and menus for each conversation. */}
      <Transcript key={`transcript-${chatId}`} folder={folder} isReady={isReady} openFiles={openFiles} />
      <AgentComposer key={`composer-${chatId}`} folder={folder} isDisabled={isReady === false} />
    </div>
  )
}

function Transcript({ folder, isReady, openFiles }: Pick<AiPanelProps, 'openFiles'> & { folder: string; isReady: boolean | null }): React.ReactElement {
  const timeline = useAgentChat((c) => c.timeline)
  const isStarting = useAgentChat((c) => c.isStarting)
  const isSending = useAgentChat((c) => c.sending !== null)
  const isLoadingHistory = useAgentChat((c) => c.isLoadingHistory)
  const queue = useAgentChat((c) => c.queue)
  const { reply, rewind } = useAgentStore.getState()
  const { scrollRef, contentRef } = useStickToBottom()

  // The same function each time, or every entry would draw again with each word.
  const openFile = useCallback((path: string) => void openFiles([path]), [openFiles])
  const hasOpened = useRef(false)
  useEffect(() => {
    hasOpened.current = true
  }, [])

  const isEmpty = timeline.items.length === 0
  const isWorking = (timeline.isBusy || isSending) && !isStarting && timeline.asks.length === 0

  return (
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto bg-content p-3" data-testid="agent-transcript">
      {isReady === false ? (
        <div className="h-full flex flex-col items-center justify-center gap-3">
          <EmptyState icon={ClaudeLogo} label="Claude Code isn't set up yet" className="!py-0" />
          <button type="button" onClick={() => useUIStore.getState().openSettings('ai')} className={BUTTON}>
            Set up AI assistant…
          </button>
        </div>
      ) : isEmpty && !isStarting && !isSending && !isLoadingHistory ? (
        <EmptyState icon={ClaudeLogo} label={`Ask Claude to work in ${folderName(folder)}`} className="h-full !py-0" />
      ) : (
        <div ref={contentRef} className="flex flex-col">
          {timeline.items.map((item, i) => (
            <Entry key={item.id} isLive={hasOpened.current && timeline.isBusy} className={spaceBefore(item, timeline.items[i - 1])}>
              <AgentItem
                item={item}
                canUndo={!timeline.isBusy}
                onUndo={rewind}
                onOpenFile={openFile}
              />
            </Entry>
          ))}
          <div className="flex flex-col gap-2.5 [&:not(:empty):not(:first-child)]:mt-2.5">
            {timeline.asks.map((ask) => (
              <AgentAskCard key={ask.id} ask={ask} folder={folder} onReply={(r) => reply(ask.id, r)} />
            ))}
            {isLoadingHistory && <Wait label="Opening the conversation…" className="!justify-start !py-0" />}
            {isStarting && <Wait label="Starting Claude Code…" className="!justify-start !py-0" />}
            {isWorking && <Wait label={timeline.isThinking ? 'Thinking…' : 'Working…'} className="!justify-start !py-0" />}
            {queue.map((m, i) => (
              <p key={i} className="px-3 py-2 rounded-lg border border-line-subtle whitespace-pre-wrap break-words text-xs text-fg-tertiary">
                {m.text || m.attachments.map((a) => a.name).join(', ')} (waiting)
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Fades in when it arrives while Claude works, not when an old conversation is opened. */
function Entry({ isLive, className, children }: { isLive: boolean; className: string; children: React.ReactNode }): React.ReactElement {
  const [isNew] = useState(isLive)
  return <div className={`panel-entry ${className} ${isNew ? 'entry-in' : ''}`}>{children}</div>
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
