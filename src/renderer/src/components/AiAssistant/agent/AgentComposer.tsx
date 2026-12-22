import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Eye, EyeOff, Square, X } from 'lucide-react'
import { isAgentEffort, type AgentEditorContext, type AgentEffort, type AgentImage, type AgentMode } from '../../../../../shared/claudeAgent'
import { useAgentStore } from '../../../store/agentStore'
import { useAiStore } from '../../../store/aiStore'
import { useConfigStore } from '../../../store/configStore'
import { useEditorStore } from '../../../store/editorStore'
import { useUIStore } from '../../../store/uiStore'
import { applyCompletion, completionTrigger, matchCommands, matchFiles } from '../../../utils/agentCompletion'
import { contextLabel, readEditorContext } from '../../../utils/agentContext'
import { relativeToFolder } from '../../../utils/aiProjectContext'
import { editorRegistry } from '../../../utils/editorRegistry'
import { Icon } from '../../nova/Icon'
import { Select } from '../../nova/SettingsRows'
import { ACCENT_ICON_BUTTON, BARE_ROW_BUTTON, ICON_BUTTON, MENU_BOX, MENU_ROW, TEXT_AREA } from '../../nova/button-classes'

const MODES: { value: AgentMode; label: string }[] = [
  { value: 'default', label: 'Ask before edits' },
  { value: 'acceptEdits', label: 'Edit automatically' },
  { value: 'auto', label: 'Auto-approve' },
  { value: 'plan', label: 'Plan only' }
]

const EFFORT_LABELS: Record<AgentEffort, string> = {
  low: 'Low effort',
  medium: 'Medium effort',
  high: 'High effort',
  xhigh: 'Extra high effort',
  max: 'Max effort'
}

/** From here the conversation is about to be summarized. */
const NEARLY_FULL_PERCENT = 80

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
const MAX_IMAGE_BYTES = 5_000_000
const MAX_IMAGES = 10

interface AgentComposerProps {
  folder: string
  isDisabled: boolean
}

export function AgentComposer({ folder, isDisabled }: AgentComposerProps): React.ReactElement {
  const draft = useAgentStore((s) => s.draft)
  const setDraft = useAgentStore((s) => s.setDraft)
  const isBusy = useAgentStore((s) => s.timeline.isBusy)
  const isStarting = useAgentStore((s) => s.isStarting)
  const mode = useAgentStore((s) => s.timeline.mode)
  const isLoadingHistory = useAgentStore((s) => s.isLoadingHistory)
  const images = useAgentStore((s) => s.draftImages)
  const { send, setDraftImages, stop, setMode, setModel, setEffort } = useAgentStore.getState()

  const [isContextOn, setIsContextOn] = useState(true)
  const context = useEditorContext()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const menu = useCompletion(folder, inputRef)

  useEffect(() => inputRef.current?.focus(), [])

  const canSend = !isDisabled && !isStarting && !isLoadingHistory && (draft.trim() !== '' || images.length > 0)
  const submit = (): void => {
    if (!canSend) return
    setDraft('')
    setDraftImages([])
    menu.close()
    void send({ text: draft.trim(), images, context: isContextOn ? readEditorContext() : null })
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
    const files = [...e.clipboardData.files].filter((f) => IMAGE_TYPES.includes(f.type))
    if (files.length === 0) return
    e.preventDefault()
    if (files.some((f) => f.size > MAX_IMAGE_BYTES)) {
      useUIStore.getState().addToast('That image is too big', 'warn', { detail: 'Use one under 5 MB' })
      return
    }
    void Promise.all(files.map(readImage)).then((added) =>
      setDraftImages([...useAgentStore.getState().draftImages, ...added].slice(0, MAX_IMAGES))
    )
  }

  return (
    <div className="shrink-0 p-2.5 pt-[11px] flex flex-col gap-2.5 bg-toolbar edge-t">
      {(context || images.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0 text-[10px] font-medium text-fg-secondary">
          {context && (
            <span className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                className={BARE_ROW_BUTTON}
                onClick={() => setIsContextOn((on) => !on)}
                aria-pressed={isContextOn}
                aria-label="Tell Claude what's open in the editor"
                data-tip={isContextOn ? 'Claude sees this' : "Claude doesn't see this"}
                data-testid="agent-context-toggle"
              >
                <Icon icon={isContextOn ? Eye : EyeOff} size={14} />
              </button>
              <span className={`truncate ${isContextOn ? '' : 'line-through text-fg-tertiary'}`} data-testid="agent-context">
                {contextLabel(context)}
              </span>
            </span>
          )}
          {images.map((img, i) => (
            <span key={i} className="flex items-center gap-1" data-testid="agent-image">
              <img src={`data:${img.mediaType};base64,${img.data}`} alt={`Pasted image ${i + 1}`} className="h-6 w-6 rounded object-cover border border-line" />
              <button type="button" className={BARE_ROW_BUTTON} onClick={() => setDraftImages(images.filter((_, j) => j !== i))} aria-label={`Remove image ${i + 1}`}>
                <Icon icon={X} size={14} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="relative flex items-end gap-3">
        {menu.element}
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
          rows={3}
          placeholder={isBusy ? 'Add a message for when Claude is done…' : 'Ask Claude. / for commands, @ for files'}
          aria-label="Message to Claude"
          className={`${TEXT_AREA} block flex-1 min-w-0 max-h-[200px] min-h-[68px]`}
          data-testid="agent-input"
        />
        {isBusy && !draft.trim() ? (
          <button key="stop" type="button" onClick={() => void stop()} className={ICON_BUTTON} data-tip="Stop (Esc)" aria-label="Stop Claude" data-testid="agent-stop">
            <Icon icon={Square} size={16} />
          </button>
        ) : (
          <button key="send" type="button" onClick={submit} disabled={!canSend} className={ACCENT_ICON_BUTTON} data-tip="Send (Enter)" aria-label="Send" data-testid="agent-send">
            <Icon icon={ArrowUp} size={16} />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <div data-testid="agent-mode">
          <Select value={mode} onChange={(m) => void setMode(m)} options={MODES} label="What Claude may do" />
        </div>
        <ModelSelect onChange={(m) => void setModel(m)} />
        <EffortSelect onChange={(e) => void setEffort(e)} />
        <ContextUse />
        <ToolsSummary />
      </div>
    </div>
  )
}

function readImage(file: File): Promise<AgentImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ mediaType: file.type, data: String(reader.result).split(',')[1] ?? '' })
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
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
    <div data-testid="agent-model">
      <Select value={model} onChange={onChange} options={options.map((m) => ({ value: m.id, label: m.displayName }))} label="Model" className="max-w-[150px]" />
    </div>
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
    <div data-testid="agent-effort">
      <Select value={effort} onChange={onChange} options={options} label="How hard Claude thinks" />
    </div>
  )
}

/** How full the conversation is, after its first turn. */
function ContextUse(): React.ReactElement | null {
  const context = useAgentStore((s) => s.timeline.context)
  if (!context) return null
  const thousands = (n: number): string => `${Math.round(n / 1000).toLocaleString()}k`
  return (
    <span
      className={`shrink-0 text-[10px] font-medium tabular-nums ${context.percent >= NEARLY_FULL_PERCENT ? 'text-warning-text' : 'text-fg-tertiary'}`}
      data-tip={`${thousands(context.usedTokens)} of ${thousands(context.maxTokens)} tokens. Claude summarizes the conversation when it fills up.`}
      data-testid="agent-context-use"
    >
      {context.percent}% full
    </span>
  )
}

/** How much of the user's own setup is loaded, and what failed to. */
function ToolsSummary(): React.ReactElement | null {
  const servers = useAgentStore((s) => s.timeline.mcpServers)
  const skillCount = useAgentStore((s) => s.timeline.skillCount)
  if (servers.length === 0 && skillCount === 0) return null
  const connected = servers.filter((s) => s.status === 'connected')
  const parts = [`${skillCount} skills`, `${connected.length} MCP servers`]
  return (
    <span className="min-w-0 truncate text-[10px] font-medium text-fg-tertiary" data-tip={connected.map((s) => s.name).join(', ') || undefined} data-testid="agent-tools">
      {parts.join(', ')}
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
  const commands = useAgentStore((s) => s.timeline.commands)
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
    <div className={`${MENU_BOX} absolute bottom-full left-0 right-0 mb-2`} role="listbox" aria-label="Suggestions" data-testid="agent-menu">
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
