import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Eye, EyeOff, GitBranch, Hand, ListChecks, Paperclip, Pencil, Plug, Zap } from 'lucide-react'
import { isAgentEffort, MAX_ATTACHMENTS, type AgentEditorContext, type AgentEffort, type AgentMode } from '../../../../../shared/claudeAgent'
import { useAgentChat, useAgentStore } from '../../../store/agentStore'
import { useAiStore } from '../../../store/aiStore'
import { useConfigStore } from '../../../store/configStore'
import { useEditorStore } from '../../../store/editorStore'
import { useUIStore } from '../../../store/uiStore'
import { useGitBranch } from '../../../hooks/useGitBranch'
import { applyCompletion, completionTrigger, matchCommands, matchFiles } from '../../../utils/agentCompletion'
import { contextLabel, readEditorContext } from '../../../utils/agentContext'
import { relativeToFolder } from '../../../utils/aiProjectContext'
import { editorRegistry } from '../../../utils/editorRegistry'
import { Icon, type IconComponent } from '../../nova/Icon'
import { BarButton, BarSelect, COMPOSER_INPUT, ComposerBar, ComposerBox, SendButton, StopButton } from '../ComposerParts'
import { MENU_BOX, MENU_ROW } from '../../nova/button-classes'
import { ComposerBattle } from '../ComposerBattle'
import { AttachmentChips } from './AttachmentChips'

const MODES: { value: AgentMode; label: string }[] = [
  { value: 'default', label: 'Ask before edits' },
  { value: 'acceptEdits', label: 'Edit automatically' },
  { value: 'auto', label: 'Auto-approve' },
  { value: 'plan', label: 'Plan only' }
]

const MODE_ICONS: Record<AgentMode, IconComponent> = { default: Hand, acceptEdits: Pencil, auto: Zap, plan: ListChecks }

const EFFORT_LABELS: Record<AgentEffort, string> = {
  low: 'Low effort',
  medium: 'Medium effort',
  high: 'High effort',
  xhigh: 'Extra high effort',
  max: 'Max effort'
}

/** From here the conversation is about to be summarized. */
const NEARLY_FULL_PERCENT = 80

interface AgentComposerProps {
  folder: string
  isDisabled: boolean
}

export function AgentComposer({ folder, isDisabled }: AgentComposerProps): React.ReactElement {
  const draft = useAgentChat((c) => c.draft)
  const setDraft = useAgentStore((s) => s.setDraft)
  const isBusy = useAgentChat((c) => c.timeline.isBusy)
  const isStarting = useAgentChat((c) => c.isStarting)
  // Not while Claude waits for an answer: then it's the user's turn.
  const isWorking = useAgentChat((c) => (c.timeline.isBusy || c.sending !== null) && c.timeline.asks.length === 0)
  const isAnimationOn = useConfigStore((s) => s.aiComposerAnimation)
  const mode = useAgentChat((c) => c.timeline.mode)
  const isLoadingHistory = useAgentChat((c) => c.isLoadingHistory)
  const attachments = useAgentChat((c) => c.draftAttachments)
  const isContextOn = useAgentStore((s) => s.isContextShared)
  const hasStatus = useAgentChat(({ timeline: t }) => t.context !== null || t.mcpServers.length > 0 || t.skillCount > 0)
  const { send, attach, setDraftAttachments, setContextShared, stop, setMode, setModel, setEffort } = useAgentStore.getState()

  const context = useEditorContext()
  const branch = useGitBranch(folder)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const pickerRef = useRef<HTMLInputElement>(null)
  const menu = useCompletion(folder, inputRef)

  useEffect(() => inputRef.current?.focus(), [])

  const hasMessage = draft.trim() !== '' || attachments.length > 0
  const canSend = !isDisabled && !isStarting && !isLoadingHistory && hasMessage
  const submit = (): void => {
    if (!canSend) return
    // Messages that were given back can bring more than one takes.
    if (attachments.length > MAX_ATTACHMENTS) {
      useUIStore.getState().addToast(`A message takes up to ${MAX_ATTACHMENTS} files`, 'warn', { detail: 'Remove some, then send' })
      return
    }
    setDraft('')
    setDraftAttachments([])
    menu.close()
    void send({ text: draft.trim(), attachments, context: isContextOn ? readEditorContext() : null })
  }

  const onKeyDown = (e: React.KeyboardEvent): void => {
    // The editor's global key handlers must not see what's typed here.
    e.stopPropagation()
    // An input method (Vietnamese, Japanese…) uses Enter to accept its text.
    if (e.nativeEvent.isComposing || menu.onKeyDown(e)) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    } else if (e.key === 'Escape' && isBusy) {
      void stop()
    }
  }

  const onPaste = (e: React.ClipboardEvent): void => {
    const files = [...e.clipboardData.files]
    // Spreadsheets and documents copy their text along with a picture of it: that's a text paste.
    const isOnDisk = files.some((f) => window.api.file.pathForFile(f))
    if (files.length === 0 || (!isOnDisk && e.clipboardData.types.includes('text/plain'))) return
    e.preventDefault()
    void attach(files)
  }

  return (
    <div className="shrink-0 p-2.5 pt-[11px] bg-toolbar edge-t">
      <ComposerBox>
        {menu.element}
        {(branch || context || attachments.length > 0 || hasStatus) && (
          <div className="flex items-start gap-2 px-1.5 pt-1.5 text-[11px] font-medium">
            <div className="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
              {branch && (
                <span
                  className="h-6 px-0.5 min-w-0 inline-flex items-center gap-1 text-fg-secondary"
                  data-tip={branch.isDetached ? `No branch: the folder is on commit ${branch.name}` : `Git branch: ${branch.name}`}
                  data-testid="agent-branch"
                >
                  <Icon icon={GitBranch} size={14} label="Git branch" />
                  <span className="truncate">{branch.name}</span>
                </span>
              )}
              {context && (
                <button
                  type="button"
                  className={`h-6 px-1.5 min-w-0 inline-flex items-center gap-1.5 rounded-md border border-line hover:bg-elevated-hover ${isContextOn ? 'text-fg-secondary' : 'text-fg-tertiary'}`}
                  onClick={() => setContextShared(!isContextOn)}
                  aria-pressed={isContextOn}
                  aria-label={`Tell Claude what's open in the editor: ${contextLabel(context)}`}
                  data-tip={isContextOn ? 'Claude sees this. Click to hide it.' : "Claude doesn't see this. Click to share it."}
                  data-testid="agent-context-toggle"
                >
                  <Icon icon={isContextOn ? Eye : EyeOff} size={14} />
                  <span className={`truncate ${isContextOn ? '' : 'line-through'}`} data-testid="agent-context">
                    {contextLabel(context)}
                  </span>
                </button>
              )}
              <AttachmentChips attachments={attachments} onRemove={(i) => setDraftAttachments(attachments.filter((_, j) => j !== i))} />
            </div>
            {hasStatus && (
              <div className="h-6 pr-1 flex items-center gap-2 shrink-0" data-testid="agent-status">
                <ToolsSummary />
                <ContextUse />
              </div>
            )}
          </div>
        )}
        <div className="relative">
          <textarea
            ref={inputRef}
            value={draft}
            disabled={isDisabled}
            onChange={(e) => {
              setDraft(e.target.value)
              menu.update(e.target.value, e.target.selectionStart)
            }}
            onKeyDown={onKeyDown}
            onBlur={menu.close}
            onPaste={onPaste}
            placeholder={isBusy ? 'Add a message for when Claude is done…' : 'Ask Claude. / for commands, @ for files'}
            aria-label="Message to Claude"
            className={COMPOSER_INPUT}
            data-testid="agent-input"
          />
          {/* The "Claude is working" signal; fades back while you type the next message. */}
          {isAnimationOn && <ComposerBattle active={isWorking} dimmed={draft.length > 0} />}
        </div>
        <ComposerBar>
          <BarButton icon={Paperclip} onClick={() => pickerRef.current?.click()} disabled={isDisabled} label="Attach files" tip="Attach files, or drop them here" testId="agent-attach" />
          <input
            ref={pickerRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              void attach([...(e.target.files ?? [])])
              // Or picking the same file again would do nothing.
              e.target.value = ''
              inputRef.current?.focus()
            }}
            data-testid="agent-file-picker"
          />
          <BarSelect
            value={mode}
            onChange={(m) => void setMode(m)}
            options={MODES}
            label="What Claude may do"
            tip="What Claude may do"
            icon={MODE_ICONS[mode]}
            tone={mode === 'auto' ? 'warning' : 'plain'}
            testId="agent-mode"
          />
          <ModelSelect onChange={(m) => void setModel(m)} />
          <EffortSelect onChange={(e) => void setEffort(e)} />
          <div className="ml-auto shrink-0">
            {isBusy && !hasMessage ? (
              <StopButton key="stop" onClick={() => void stop()} tip="Stop (Esc)" label="Stop Claude" testId="agent-stop" />
            ) : (
              <SendButton key="send" onClick={submit} disabled={!canSend} testId="agent-send" />
            )}
          </div>
        </ComposerBar>
      </ComposerBox>
    </div>
  )
}

/** What the editor shows, kept current as the cursor and tab move. */
function useEditorContext(): AgentEditorContext | null {
  const activeId = useEditorStore((s) => s.activeId)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const editor = editorRegistry.get()
    if (!editor) return
    const bump = (): void => setRevision((n) => n + 1)
    const subscriptions = [editor.onDidChangeCursorSelection(bump), editor.onDidChangeModel(bump)]
    return () => subscriptions.forEach((s) => s.dispose())
  }, [activeId])
  // Both say when to read again; the reader takes the live editor state.
  return useMemo(readEditorContext, [activeId, revision])
}

function ModelSelect({ onChange }: { onChange: (model: string) => void }): React.ReactElement {
  const model = useConfigStore((s) => s.aiModel)
  const available = useAiStore((s) => s.availableModels)
  const loadModels = useAiStore((s) => s.loadModels)
  useEffect(() => void loadModels(), [loadModels])
  const list = available ?? []
  // A model typed in Settings isn't in the list but is still the one in use.
  const options = list.some((m) => m.id === model) ? list : [{ id: model, displayName: model }, ...list]
  return (
    <BarSelect value={model} onChange={onChange} options={options.map((m) => ({ value: m.id, label: m.displayName.replace(/ \(recommended\)$/i, '') }))} label="Model" tip="Model" testId="agent-model" />
  )
}

/** Only for models that can think more or less. */
function EffortSelect({ onChange }: { onChange: (effort: AgentEffort | '') => void }): React.ReactElement | null {
  const effort = useConfigStore((s) => s.aiClaudeEffort)
  const model = useConfigStore((s) => s.aiModel)
  const efforts = useAiStore((s) => s.availableModels?.find((m) => m.id === model)?.efforts)?.filter(isAgentEffort) ?? []
  if (efforts.length === 0) return null
  // Kept from another model: still what was asked for, and Claude Code runs the nearest it can.
  const levels = effort && !efforts.includes(effort) ? [...efforts, effort] : efforts
  const options: { value: AgentEffort | ''; label: string }[] = [
    { value: '', label: 'Default effort' },
    ...levels.map((e) => ({ value: e, label: EFFORT_LABELS[e] }))
  ]
  return (
    <BarSelect value={effort} onChange={onChange} options={options} label="How hard Claude thinks" tip="How hard Claude thinks" testId="agent-effort" />
  )
}

/** How full the conversation is, after its first turn. */
function ContextUse(): React.ReactElement | null {
  const context = useAgentChat((c) => c.timeline.context)
  if (!context) return null
  const thousands = (n: number): string => `${Math.round(n / 1000).toLocaleString()}k`
  return (
    <span
      className={`shrink-0 inline-flex items-center gap-1 text-[10px] font-medium tabular-nums ${context.percent >= NEARLY_FULL_PERCENT ? 'text-warning-text' : 'text-fg-tertiary'}`}
      data-tip={`Conversation ${context.percent}% full: ${thousands(context.usedTokens)} of ${thousands(context.maxTokens)} tokens. Claude summarizes it when it fills up.`}
      data-testid="agent-context-use"
    >
      <Ring percent={context.percent} />
      {context.percent}%
    </span>
  )
}

function Ring({ percent }: { percent: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 14 14" className="w-3.5 h-3.5 -rotate-90" fill="none" strokeWidth={2} aria-hidden>
      <circle cx={7} cy={7} r={5.5} className="stroke-line" />
      <circle cx={7} cy={7} r={5.5} stroke="currentColor" pathLength={100} strokeDasharray={`${Math.min(100, percent)} 100`} />
    </svg>
  )
}

/** How much of the user's own setup is loaded, and what failed to. */
function ToolsSummary(): React.ReactElement | null {
  const servers = useAgentChat((c) => c.timeline.mcpServers)
  const skillCount = useAgentChat((c) => c.timeline.skillCount)
  if (servers.length === 0 && skillCount === 0) return null
  const names = (status: string): string[] => servers.filter((s) => s.status === status).map((s) => s.name)
  const connected = names('connected')
  const failed = names('failed')
  const summary = [
    `${skillCount} ${skillCount === 1 ? 'skill' : 'skills'}`,
    connected.length > 0 ? `MCP servers: ${connected.join(', ')}` : 'No MCP servers',
    ...(failed.length > 0 ? [`Didn't connect: ${failed.join(', ')}`] : [])
  ].join('. ')
  return (
    <span className={failed.length > 0 ? 'text-warning-text' : 'text-fg-tertiary'} data-tip={summary} data-testid="agent-tools">
      <Icon icon={Plug} size={14} label={summary} />
    </span>
  )
}

interface MenuEntry {
  value: string
  label: string
  hint: string
}

/** The `/` and `@` menus over the message box. */
function useCompletion(folder: string, inputRef: React.RefObject<HTMLTextAreaElement>): {
  element: React.ReactNode
  update: (text: string, caret: number) => void
  close: () => void
  onKeyDown: (e: React.KeyboardEvent) => boolean
} {
  const commands = useAgentChat((c) => c.timeline.commands)
  const [cursor, setCursor] = useState<{ text: string; caret: number } | null>(null)
  const [index, setIndex] = useState(0)
  const trigger = cursor ? completionTrigger(cursor.text, cursor.caret) : null
  const files = useFolderFiles(folder, trigger?.kind === 'file')

  const entries: MenuEntry[] = !trigger
    ? []
    : trigger.kind === 'command'
      ? matchCommands(commands, trigger.query).map((c) => ({ value: c.name, label: `/${c.name}`, hint: c.description }))
      : matchFiles(files, trigger.query).map((f) => ({ value: f, label: f.split('/').pop() ?? f, hint: f }))
  const selected = Math.min(index, entries.length - 1)

  const update = (text: string, caret: number): void => {
    setCursor({ text, caret })
    setIndex(0)
    // The commands come from Claude Code, so typing `/` starts it.
    if (completionTrigger(text, caret)?.kind === 'command' && commands.length === 0) {
      void useAgentStore.getState().ensureStarted()
    }
  }
  const close = (): void => setCursor(null)
  const pick = (entry: MenuEntry): void => {
    if (!cursor || !trigger) return
    const next = applyCompletion(cursor.text, cursor.caret, trigger, entry.value)
    useAgentStore.getState().setDraft(next.text)
    close()
    // After React has put the new text in the box.
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(next.caret, next.caret))
  }

  const onKeyDown = (e: React.KeyboardEvent): boolean => {
    if (entries.length === 0) return false
    if (e.key === 'ArrowDown') setIndex((selected + 1) % entries.length)
    else if (e.key === 'ArrowUp') setIndex((selected - 1 + entries.length) % entries.length)
    else if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) pick(entries[selected])
    else if (e.key === 'Escape') close()
    else return false
    e.preventDefault()
    return true
  }

  const element = entries.length > 0 && (
    <div className={`${MENU_BOX} absolute bottom-full -left-px -right-px mb-2 max-h-[260px] overflow-y-auto`} role="listbox" aria-label="Suggestions" data-testid="agent-menu">
      {entries.map((entry, i) => (
        <button
          key={entry.value}
          type="button"
          role="option"
          aria-selected={i === selected}
          className={`${MENU_ROW} ${i === selected ? 'bg-elevated-hover !text-fg' : ''}`}
          // Before the text box loses focus and closes the menu.
          onMouseDown={(e) => {
            e.preventDefault()
            pick(entry)
          }}
        >
          <span className="shrink-0 max-w-[55%] truncate">{entry.label}</span>
          <span className="min-w-0 truncate text-fg-tertiary">{entry.hint}</span>
        </button>
      ))}
    </div>
  )
  return { element, update, close, onKeyDown }
}

/** The folder's files, listed when the `@` menu opens. */
function useFolderFiles(folder: string, isNeeded: boolean): string[] {
  const [files, setFiles] = useState<string[]>([])
  useEffect(() => {
    if (!isNeeded) return
    let isCurrent = true
    void window.api.file.listFilesRecursive(folder).then((r) => {
      if (isCurrent) setFiles(r.files.flatMap((f) => relativeToFolder(f.path, folder) ?? []))
    })
    return () => {
      isCurrent = false
    }
  }, [folder, isNeeded])
  return files
}
