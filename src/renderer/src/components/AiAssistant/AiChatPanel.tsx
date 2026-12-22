import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Eraser, Sparkles, Square, X } from 'lucide-react'
import { useAiStore } from '../../store/aiStore'
import { useEditorStore } from '../../store/editorStore'
import { useConfigStore } from '../../store/configStore'
import { useUIStore } from '../../store/uiStore'
import { buildDocContext, ContextMode } from '../../utils/aiContext'
import { folderName, PROJECT_PROVIDER, resolveContextMode } from '../../utils/aiProjectContext'
import { editorRegistry } from '../../utils/editorRegistry'
import { AiMessage, contextSummary } from './AiMessage'
import { PanelHeader } from '../nova/PanelHeader'
import { Icon } from '../nova/Icon'
import { Select } from '../nova/SettingsRows'
import { EmptyState } from '../nova/Feedback'
import { ACCENT_ICON_BUTTON, BARE_ICON_BUTTON, BUTTON, ICON_BUTTON, TEXT_AREA } from '../nova/button-classes'
import { QUICK_ACTIONS } from './quickActions'
import { ComposerBattle } from './ComposerBattle'
import type { ChatMessage } from '../../store/aiStore'

/**
 * Docked chat panel, rendered as a `Panel` in App.tsx's `editor-preview-split`
 * group: the same treatment as the Markdown preview pane, and the same shape as
 * VS Code's assistant panel. Being a real panel rather than a `z-[9000]` overlay
 * is what lets the user keep reading and editing while they chat, so it is
 * deliberately *not* registered in `CLOSE_TOP_OVERLAYS`.
 */

/**
 * Stable empty-transcript reference. Zustand v5 selectors run on every store read
 * and React compares snapshots by identity, so returning a fresh `[]` from the
 * selector below makes the snapshot look changed on every render: an infinite
 * re-render loop that hangs the window. Must be a module-level constant.
 */
const NO_MESSAGES: ChatMessage[] = []

const CONTEXT_OPTIONS: { value: ContextMode | 'project'; label: string }[] = [
  { value: 'auto', label: 'Selection or file' },
  { value: 'selection', label: 'Selection only' },
  { value: 'document', label: 'Whole file' },
  { value: 'none', label: 'Nothing' }
]

export default function AiChatPanel({ viewSwitch }: {
  /** Agent / Chat, when both are available; takes the title's place. */
  viewSwitch?: React.ReactNode
}): React.ReactElement {
  const activeId = useEditorStore((s) => s.activeId)
  const messages = useAiStore((s) => (activeId ? s.conversations[activeId] ?? NO_MESSAGES : NO_MESSAGES))
  const active = useAiStore((s) => s.active)
  const contextOverride = useAiStore((s) => s.contextOverride)
  const setContextOverride = useAiStore((s) => s.setContextOverride)
  const send = useAiStore((s) => s.send)
  const cancel = useAiStore((s) => s.cancel)
  const closePanel = useAiStore((s) => s.closePanel)
  const clearConversation = useAiStore((s) => s.clearConversation)

  const aiModel = useConfigStore((s) => s.aiModel)
  const aiProvider = useConfigStore((s) => s.aiProvider)
  const setConfigProp = useConfigStore((s) => s.setProp)
  const availableModels = useAiStore((s) => s.availableModels)
  const loadModels = useAiStore((s) => s.loadModels)
  const aiDefaultContext = useConfigStore((s) => s.aiDefaultContext)
  const aiComposerAnimation = useConfigStore((s) => s.aiComposerAnimation)

  const [draft, setDraft] = useState('')
  const [keyReady, setKeyReady] = useState<boolean | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  const busy = active !== null
  const workspaceFolder = useUIStore((s) => s.workspaceFolder)
  const projectAvailable = aiProvider === PROJECT_PROVIDER && !!workspaceFolder
  const effectiveMode = resolveContextMode(contextOverride, aiDefaultContext, projectAvailable)
  const inProject = effectiveMode === 'project'
  const contextOptions = projectAvailable
    ? [...CONTEXT_OPTIONS, { value: 'project' as const, label: 'Project' }]
    : CONTEXT_OPTIONS

  // Recompute the context chip whenever the cursor, selection, or document moves,
  // so what the chip claims is always what would actually be sent.
  const [ctxNonce, setCtxNonce] = useState(0)
  useEffect(() => {
    const editor = editorRegistry.get()
    if (!editor) return
    const bump = (): void => setCtxNonce((n) => n + 1)
    const d1 = editor.onDidChangeCursorSelection(bump)
    const d2 = editor.onDidChangeModelContent(bump)
    const d3 = editor.onDidChangeModel(bump)
    return () => {
      d1.dispose()
      d2.dispose()
      d3.dispose()
    }
  }, [])

  const ctx = useMemo(
    () => buildDocContext(effectiveMode === 'project' ? 'none' : effectiveMode),
    // ctxNonce and activeId are the invalidation signals; the builder reads live state.
    [effectiveMode, activeId, ctxNonce]
  )

  // A key may be added or removed in Settings while the panel is open.
  useEffect(() => {
    let alive = true
    const check = async (): Promise<void> => {
      const status = await window.api.ai.status(aiProvider)
      if (alive) setKeyReady(status.hasKey)
    }
    void check()
    return () => {
      alive = false
    }
  }, [activeId, messages.length, aiProvider])

  // Populate the header's model picker once a key is known to exist. Reuses
  // the list Settings already fetched, if any.
  useEffect(() => {
    if (keyReady) void loadModels()
  }, [keyReady, loadModels])

  // The configured model always stays selectable, even when it was typed via
  // Settings ▸ Custom… and so isn't in the filtered list.
  const modelOptions = useMemo(() => {
    const list = availableModels ?? []
    return list.some((m) => m.id === aiModel) ? list : [{ id: aiModel, displayName: aiModel }, ...list]
  }, [availableModels, aiModel])

  // Follow the stream as it grows, but don't fight a user who scrolled up.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120
    if (nearBottom) el.scrollTop = el.scrollHeight
  }, [messages])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const submit = (): void => {
    const prompt = draft.trim()
    if (!prompt || busy) return
    setDraft('')
    void send(prompt, 'chat')
  }

  const runQuickAction = (id: string): void => {
    const action = QUICK_ACTIONS.find((a) => a.id === id)
    if (!action || busy) return
    // These work on the open file, so they keep sending it in a project chat.
    void send(action.prompt, action.mode, inProject ? 'auto' : undefined)
  }

  const openSettings = (): void => useUIStore.getState().openSettings('ai')

  return (
    // A side panel (design/STYLEGUIDE.md › Side panels): bg-toolbar; the
    // resize handle in App.tsx draws its line edge at the left.
    <div className="flex h-full flex-col overflow-hidden bg-toolbar" data-testid="ai-chat-panel">
      <PanelHeader title={viewSwitch ?? 'AI assistant'}>
        {keyReady && (
          <div data-testid="ai-panel-model-select">
            <Select
              value={aiModel}
              onChange={(v) => setConfigProp('aiModel', v)}
              options={modelOptions.map((m) => ({ value: m.id, label: m.displayName }))}
              label="Model"
              className={`w-[140px] ${busy ? 'pointer-events-none [&_select]:text-fg-disabled' : ''}`}
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => activeId && clearConversation(activeId)}
          disabled={messages.length === 0}
          className={BARE_ICON_BUTTON}
          data-tip="Clear"
          aria-label="Clear this conversation"
        >
          <Icon icon={Eraser} size={16} />
        </button>
        <button
          type="button"
          onClick={closePanel}
          className={BARE_ICON_BUTTON}
          data-tip="Close"
          aria-label="Close AI assistant"
          data-testid="ai-close"
        >
          <Icon icon={X} size={16} />
        </button>
      </PanelHeader>

      {/* Transcript, on the content layer */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto bg-content p-3">
        {keyReady === false ? (
          <div className="h-full flex flex-col items-center justify-center gap-3">
            <EmptyState
              icon={Sparkles}
              label={aiProvider === 'claude-agent' ? 'Ask Claude about your files' : 'Ask Gemini about your files'}
              className="!py-0"
            />
            <button type="button" onClick={openSettings} className={BUTTON}>
              Set up AI assistant…
            </button>
          </div>
        ) : keyReady === null ? null : messages.length === 0 ? (
          <EmptyState icon={Sparkles} label={inProject ? 'Ask about this project' : 'Ask about this file'} className="h-full !py-0" />
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((m) => (
              <AiMessage key={m.id} message={m} />
            ))}
          </div>
        )}
      </div>

      {/* Composer: a bar under the transcript */}
      <div className="shrink-0 p-2.5 pt-[11px] flex flex-col gap-3 bg-toolbar edge-t">
        <div className="flex flex-wrap gap-2">
          {QUICK_ACTIONS.map((a) => (
            <button
              key={a.id}
              type="button"
              disabled={busy}
              onClick={() => runQuickAction(a.id)}
              className={BUTTON}
              aria-description={a.hint}
              data-testid={`ai-quick-${a.id}`}
            >
              <Icon icon={a.icon} size={16} />
              {a.label}
            </button>
          ))}
        </div>

        {/* What leaves the machine, stated before Send. */}
        <div className="flex items-center gap-3 min-w-0">
          <div data-testid="ai-context-mode" className="shrink-0">
            <Select
              value={effectiveMode}
              onChange={(v) => setContextOverride(v)}
              options={contextOptions}
              label="Context to send"
            />
          </div>
          <span
            className={`min-w-0 truncate text-[10px] font-medium ${ctx.notice ? 'text-warning-text' : 'text-fg-secondary'}`}
            data-testid="ai-context-chip"
          >
            {inProject && workspaceFolder
              ? `Claude can read files in ${folderName(workspaceFolder)}`
              : ctx.notice ?? (ctx.resolved === 'none' ? 'Nothing sent' : `Sending ${contextSummary(ctx.label)}`)}
          </span>
        </div>

        <div className="flex items-end gap-3">
          <div className="relative flex-1 min-w-0 rounded-lg">
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends; Shift+Enter is a newline. Stop propagation so the
              // editor's global key handlers don't also see it.
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                submit()
              }
              e.stopPropagation()
            }}
            rows={2}
            placeholder={inProject ? 'Ask about this project…' : 'Ask about this file…'}
            className={`${TEXT_AREA} block w-full max-h-[160px] min-h-[52px]`}
            data-testid="ai-input"
          />
            {/* The "answer is streaming" signal; fades back while you type the next question. */}
            {aiComposerAnimation && <ComposerBattle active={busy} dimmed={draft.length > 0} />}
          </div>
          {busy ? (
            <button
              type="button"
              onClick={() => void cancel()}
              className={ICON_BUTTON}
              data-tip="Stop"
              aria-label="Stop the answer"
              data-testid="ai-stop"
            >
              <Icon icon={Square} size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!draft.trim()}
              className={ACCENT_ICON_BUTTON}
              data-tip="Send (Enter)"
              aria-label="Send"
              data-testid="ai-send"
            >
              <Icon icon={ArrowUp} size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
