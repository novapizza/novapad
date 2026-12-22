import { useEffect, useState, type ReactNode } from 'react'
import { CircleCheck, RefreshCw } from 'lucide-react'
import { useConfigStore, CONFIG_DEFAULTS, type AppConfig } from '../../store/configStore'
import { useAiStore, type AiModelOption } from '../../store/aiStore'
import { useUIStore } from '../../store/uiStore'
import { Group, Row, Select } from '../nova/SettingsRows'
import { MessageBox } from '../nova/Feedback'
import { Icon } from '../nova/Icon'
import { BUTTON, DANGER_BUTTON, ICON_BUTTON, TEXT_FIELD } from '../nova/button-classes'
import { Controls, NumberField, ResetButton, ToggleRow } from './parts'
import type { AiProviderAuth } from '../../types/electron-api'

/**
 * Settings › AI assistant (design/STYLEGUIDE.md › Settings).
 *
 * The API key field is **write-only**. `window.api.ai` deliberately exposes no
 * getter, so once a key is stored this UI can only report that one exists plus
 * its last four characters, enough to answer "is this the right key?" without
 * the plaintext ever re-entering the renderer.
 *
 * The Claude Agent provider has no key at all: it runs the user's installed
 * Claude Code, which owns the sign-in (`claude auth login`). For it the key row
 * becomes a "Claude Code" status row.
 */

interface KeyStatus {
  available: boolean
  hasKey: boolean
  hint: string | null
  auth: AiProviderAuth
  defaultModels: string[]
  error: string | null
}

interface ProviderOption {
  id: string
  label: string
  defaultModels: string[]
}

const CONTEXT_OPTIONS: { value: AppConfig['aiDefaultContext']; label: string }[] = [
  { value: 'auto', label: 'Selection, else the file' },
  { value: 'selection', label: 'Selection' },
  { value: 'document', label: 'Whole file' },
  { value: 'none', label: 'Nothing' },
]

/** A status line inside a row's description (Nova › Settings › Status). */
function Connected({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Icon icon={CircleCheck} size={14} className="text-success-text" />
      {children}
    </span>
  )
}

export function AiSection() {
  const config = useConfigStore()
  const set = <K extends keyof AppConfig>(key: K, val: AppConfig[K]): void => config.setProp(key, val)

  const [status, setStatus] = useState<KeyStatus | null>(null)
  const [providers, setProviders] = useState<ProviderOption[]>([])
  const [draftKey, setDraftKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [customModel, setCustomModel] = useState(false)
  const liveModels = useAiStore((s) => s.availableModels)
  const modelsLoading = useAiStore((s) => s.modelsLoading)
  const modelsError = useAiStore((s) => s.modelsError)
  const loadModels = useAiStore((s) => s.loadModels)
  const resetModels = useAiStore((s) => s.resetModels)
  const account = useAiStore((s) => s.account)
  const isClaude = status?.auth === 'claudeCode'

  const refresh = async (): Promise<void> => {
    const s = await window.api.ai.status(config.aiProvider)
    setStatus(s)
    // With a key already stored, list its models straight away.
    if (s.hasKey) void loadModels()
  }

  useEffect(() => {
    void refresh()
  }, [config.aiProvider]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void window.api.ai
      .providers()
      .then((p) => setProviders(p.map(({ id, label, defaultModels }) => ({ id, label, defaultModels }))))
      .catch(() => {})
  }, [])

  const saveKey = async (): Promise<void> => {
    const key = draftKey.trim()
    if (!key) return
    setSaving(true)
    const res = await window.api.ai.setKey(config.aiProvider, key)
    setSaving(false)
    if (res.error) {
      useUIStore.getState().addToast("Couldn't save API key", 'error', { detail: res.error })
      return
    }
    setDraftKey('')
    setTestResult(null)
    // A different key can see a different set of models.
    resetModels()
    await refresh()
    // A new key is worth checking at once, not on the first real question.
    void runTest()
  }

  const removeKey = async (): Promise<void> => {
    const ok = await window.api.dialog.confirm(
      'Remove the API key?',
      'The AI assistant stops working until you add a key again.',
      'Remove key'
    )
    if (!ok) return
    await window.api.ai.clearKey(config.aiProvider)
    setTestResult(null)
    resetModels()
    await refresh()
  }

  // Models and model ids differ per provider: start the new one on its own default.
  const switchProvider = (id: string): void => {
    if (id === config.aiProvider) return
    const next = providers.find((p) => p.id === id)
    setTestResult(null)
    resetModels()
    set('aiProvider', id)
    if (next?.defaultModels[0]) set('aiModel', next.defaultModels[0])
  }

  const runTest = async (): Promise<void> => {
    setTesting(true)
    setTestResult(null)
    const res = await loadModels(true)
    setTesting(false)
    if (!res.ok) {
      setTestResult({ ok: false, message: res.error ?? "Couldn't connect" })
      return
    }
    const ids = (useAiStore.getState().availableModels ?? []).map((m) => m.id)
    const current = useConfigStore.getState().aiModel
    const count = `${ids.length} model${ids.length === 1 ? '' : 's'}`
    const who = useAiStore.getState().account
    setTestResult({ ok: true, message: `Connected (${who ? `${who}, ` : ''}${count})` })
    if (ids.length === 0 || ids.includes(current)) return
    // The configured model isn't in the key's list. If it came from our own
    // suggestions, switch rather than letting the first real request fail. A
    // model typed by hand is left alone: the list holds chat models only.
    if (!current || status?.defaultModels.includes(current)) {
      const fallback = ids.find((m) => m.includes('flash')) ?? (ids.includes('default') ? 'default' : ids[0])
      setTestResult({ ok: true, message: `Connected, switched to ${fallback} (${current} isn't available)` })
      set('aiModel', fallback)
    } else {
      setTestResult({ ok: true, message: `Connected, but ${current} isn't in the key's list` })
    }
  }

  const modelOptions: AiModelOption[] =
    liveModels && liveModels.length > 0
      ? liveModels
      : (status?.defaultModels ?? []).map((id) => ({ id, displayName: id }))
  // The select always shows the configured value, even one from an older
  // list or typed by hand.
  const selectOptions =
    config.aiModel && !modelOptions.some((m) => m.id === config.aiModel)
      ? [{ id: config.aiModel, displayName: config.aiModel }, ...modelOptions]
      : modelOptions

  const claudeDescription: ReactNode = !status
    ? 'Looking for Claude Code…'
    : status.hasKey
      ? <Connected>Found {status.hint ?? ''}{account ? `, signed in (${account})` : '. Click Test to check the sign-in.'}</Connected>
      : <span className="text-warning-text">Not found. Install Claude Code, then run <span className="font-mono">claude auth login</span>.</span>

  const keyDescription: ReactNode = status && !status.available
    ? <span className="text-warning-text">No keychain to keep it in</span>
    : status?.hasKey
      ? <Connected>Saved, ends in {status.hint ?? '…'}</Connected>
      : <span className="text-warning-text">No key yet. Create one in Google AI Studio.</span>

  const modelDescription: ReactNode = modelsLoading
    ? `Loading the models your ${isClaude ? 'account' : 'key'} can use…`
    : modelsError
      ? <span className="text-danger-text">Couldn't load your {isClaude ? 'account' : 'key'}'s models</span>
      : isClaude
        ? 'Default follows Claude Code. Haiku is fastest; Opus is strongest.'
        : !liveModels
          ? 'Add a key to list the models it can use.'
          : 'Flash models are fast and cheap for work on files.'

  return (
    <div className="space-y-4">
      {/* No OS keychain (Linux without one): say what to do. */}
      {status && !isClaude && !status.available && (
        <MessageBox
          kind="warning"
          title="Couldn't find a keychain for the API key"
          detail="Install and unlock GNOME Keyring or KWallet, then restart NovaPad."
        />
      )}
      <Group>
        <ToggleRow
          label="Use AI assistant"
          description={
            isClaude
              ? "Sends your question and the file's text to Claude, through your Claude Code, when you ask."
              : "Sends your question and the file's text to Google Gemini when you ask."
          }
          checked={config.aiEnabled}
          def={CONFIG_DEFAULTS.aiEnabled}
          onChange={(v) => set('aiEnabled', v)}
          testId="ai-enabled-toggle"
        />
        {providers.length > 1 && (
          <Row label="Choose provider">
            <Select
              label="Provider"
              value={config.aiProvider}
              onChange={switchProvider}
              options={providers.map((p) => ({ value: p.id, label: p.label }))}
            />
          </Row>
        )}
        {isClaude ? (
          <Row label="Claude Code" description={claudeDescription}>
            <button type="button" className={BUTTON} onClick={() => void refresh()} data-testid="ai-claude-recheck">
              Check again
            </button>
          </Row>
        ) : (
        <Row label="Add API key" description={keyDescription}>
          <Controls>
            <input
              type="password"
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void saveKey() }}
              placeholder={status?.hasKey ? 'Paste a new key' : 'Paste key'}
              aria-label="API key"
              autoComplete="off"
              spellCheck={false}
              disabled={status ? !status.available : false}
              className={`${TEXT_FIELD} w-40`}
              data-testid="ai-key-input"
            />
            <button
              type="button"
              className={BUTTON}
              disabled={!draftKey.trim() || saving}
              onClick={() => void saveKey()}
              data-testid="ai-key-save"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            {status?.hasKey && (
              <button type="button" className={DANGER_BUTTON} onClick={() => void removeKey()}>
                Remove
              </button>
            )}
          </Controls>
        </Row>
        )}
        <Row
          label="Test connection"
          description={
            testing ? 'Testing…'
            : testResult ? (
              <span data-testid="ai-test-result">
                {testResult.ok ? <Connected>{testResult.message}</Connected> : <span className="text-danger-text">{testResult.message}</span>}
              </span>
            )
            : isClaude
              ? 'Checks the Claude Code sign-in and lists its models. Sends no message.'
              : 'Checks the key and lists the models it can use.'
          }
        >
          <button
            type="button"
            className={BUTTON}
            disabled={!status?.hasKey || testing}
            onClick={() => void runTest()}
            data-testid="ai-test-connection"
          >
            Test
          </button>
        </Row>
        <Row label="Choose model" description={modelDescription}>
          <Controls>
            {customModel ? (
              <input
                className={`${TEXT_FIELD} w-48`}
                value={config.aiModel}
                onChange={(e) => set('aiModel', e.target.value)}
                placeholder={isClaude ? 'sonnet' : 'gemini-3.5-flash'}
                aria-label="Model"
                autoFocus
                spellCheck={false}
                data-testid="ai-model-input"
              />
            ) : (
              <>
                <button
                  type="button"
                  className={ICON_BUTTON}
                  disabled={!status?.hasKey || modelsLoading}
                  onClick={() => void loadModels(true)}
                  data-tip="Reload"
                  aria-label="Reload the models your key can use"
                  data-testid="ai-model-refresh"
                >
                  <Icon icon={RefreshCw} size={16} className={modelsLoading ? 'animate-spin' : ''} />
                </button>
                <span data-testid="ai-model-select" className="contents">
                  <Select
                    label="Model"
                    className="max-w-[200px]"
                    value={config.aiModel}
                    onChange={(v) => set('aiModel', v)}
                    options={selectOptions.map((m) => ({ value: m.id, label: m.displayName === m.id ? m.id : `${m.displayName} (${m.id})` }))}
                  />
                </span>
              </>
            )}
            <button type="button" className={BUTTON} onClick={() => setCustomModel((v) => !v)}>
              {customModel ? 'Choose from list' : 'Type a model'}
            </button>
          </Controls>
        </Row>
        <ToggleRow
          label="Animate while answering"
          description="Plays a small pixel skirmish in the chat box while an answer streams."
          checked={config.aiComposerAnimation}
          def={CONFIG_DEFAULTS.aiComposerAnimation}
          onChange={(v) => set('aiComposerAnimation', v)}
        />
        {isClaude && (
          <ToggleRow
            label="Notify when Claude needs you"
            description="Shows a system notification when Claude is done or waits for an answer while you're in another app."
            checked={config.aiClaudeNotify}
            def={CONFIG_DEFAULTS.aiClaudeNotify}
            onChange={(v) => set('aiClaudeNotify', v)}
          />
        )}
        <Row label="Send by default" description="What goes with a question unless you pick otherwise in the chat.">
          <Controls>
            {config.aiDefaultContext !== CONFIG_DEFAULTS.aiDefaultContext && (
              <ResetButton label="Send by default" onClick={() => set('aiDefaultContext', CONFIG_DEFAULTS.aiDefaultContext)} />
            )}
            <Select
              label="Send by default"
              value={config.aiDefaultContext}
              onChange={(v) => set('aiDefaultContext', v)}
              options={CONTEXT_OPTIONS}
            />
          </Controls>
        </Row>
        <Row label="Limit context to" description="Text past the limit is cut, and the chat says so. More costs more and takes longer.">
          <Controls>
            {config.aiMaxContextChars !== CONFIG_DEFAULTS.aiMaxContextChars && (
              <ResetButton label="Limit context to" onClick={() => set('aiMaxContextChars', CONFIG_DEFAULTS.aiMaxContextChars)} />
            )}
            <NumberField
              label="Context limit in thousands of characters"
              value={Math.round(config.aiMaxContextChars / 1000)}
              min={1}
              max={400}
              step={10}
              unit="thousand characters"
              onCommit={(v) => set('aiMaxContextChars', v * 1000)}
            />
          </Controls>
        </Row>
      </Group>
      <MessageBox
        kind="info"
        title="What gets sent"
        detail={isClaude ? CLAUDE_PRIVACY : GEMINI_PRIVACY}
      />
    </div>
  )
}

const CLAUDE_PRIVACY =
  "With a folder open, Agent runs your Claude Code in it, with your skills, MCP servers and settings. It sends Claude what it reads there, asks before it edits files or runs commands unless you or your Claude Code settings allow them, and keeps the conversation in Claude Code's session history. In Chat, your question, the text in the chat's context chip, the file name and its language go to Claude through your installed Claude Code, under the account it's signed in to. Chat can't change files or run commands. If you choose Project there, Claude can also read files in the File Explorer's folder, and what it reads is sent; .env files, keys and .git are blocked. Chats aren't saved to Claude Code's session history."

const GEMINI_PRIVACY =
  "Your question, the text in the chat's context chip, the file name and its language go to Google's Generative Language API; the full path doesn't. Chats stay in memory and go when NovaPad closes."
