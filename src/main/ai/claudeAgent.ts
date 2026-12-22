import { app } from 'electron'
import { execFile } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import type { Options, Query, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import type { AiModelInfo, AiRequest } from './provider'
import {
  AiActivity,
  augmentPath,
  buildClaudePrompt,
  claudeCandidatePaths,
  claudeSystemPrompt,
  describeActivity,
  describeClaudeError,
  isSupportedClaudeVersion,
  maxTurnsFor,
  MIN_CLAUDE_VERSION,
  outputSchemaFor,
  parseClaudeVersion,
  pickExecutable,
  projectFor,
  safeClaudeModel,
  structuredChunk,
  toolAccessFor
} from './claudeAgentLogic'

/**
 * Claude Agent provider: runs the user's installed Claude Code through the
 * Claude Agent SDK. NovaPad stores no Anthropic credential and performs no
 * login; Claude Code uses whatever account it is signed in to.
 *
 * Every query is locked down (see lockedOptions): no tools, no MCP servers, no
 * user/project settings, no session files, an empty cwd, and NovaPad's own
 * system prompt. The model sees only the prompt and document context NovaPad
 * sends. The one exception is a chat about a project, which adds read-only
 * tools with that folder as cwd (toolAccessFor).
 *
 * Never log prompts, replies, or account details from this module.
 */

const VERSION_TIMEOUT_MS = 5_000
const PROBE_TIMEOUT_MS = 20_000
const LOCATE_CACHE_MS = 30_000
/** Extra dirs for PATH so an npm-installed (node-based) claude finds `node`. */
const EXTRA_PATH_DIRS = process.platform === 'win32' ? [] : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']

export interface ClaudeInstall {
  path: string | null
  version: string | null
}

export interface ClaudeProbe {
  ok: boolean
  models: AiModelInfo[]
  /** Short, non-secret description of the signed-in account, e.g. "Claude Pro". */
  account: string | null
  error: string | null
}

export interface ClaudeSink {
  chunk: (text: string) => void
  /** Claude looked at something in the project, and got it. */
  activity: (activity: AiActivity) => void
  done: (info: { truncated: boolean }) => void
  error: (message: string) => void
}

type Sdk = typeof import('@anthropic-ai/claude-agent-sdk')
let sdkPromise: Promise<Sdk> | null = null

/** The SDK is ESM-only and sizeable; load it on first use, not at startup. */
export function loadSdk(): Promise<Sdk> {
  sdkPromise ??= import('@anthropic-ai/claude-agent-sdk')
  return sdkPromise
}

// --- Locating Claude Code ----------------------------------------------------

let located: { at: number; install: ClaudeInstall } | null = null

function isExecutableFile(file: string): boolean {
  try {
    if (!fs.statSync(file).isFile()) return false
    fs.accessSync(file, process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK)
    return true
  } catch {
    return false
  }
}

function readVersion(file: string): Promise<string | null> {
  return new Promise((resolve) => {
    // execFile, never a shell: the path comes from PATH and the filesystem.
    execFile(file, ['--version'], { timeout: VERSION_TIMEOUT_MS, windowsHide: true }, (err, stdout) => {
      resolve(err ? null : parseClaudeVersion(String(stdout)))
    })
  })
}

/** Why this install can't be used, or null when it can. */
export function installProblem(install: ClaudeInstall, minimum = MIN_CLAUDE_VERSION): string | null {
  if (!install.path || !install.version) return NOT_INSTALLED
  if (isSupportedClaudeVersion(install.version, minimum)) return null
  return `NovaPad needs Claude Code ${minimum} or later; you have ${install.version}. Run \`claude update\`, then try again.`
}

export async function locateClaude(force = false): Promise<ClaudeInstall> {
  if (!force && located && Date.now() - located.at < LOCATE_CACHE_MS) return located.install
  const candidates = claudeCandidatePaths({
    platform: process.platform,
    home: os.homedir(),
    pathEnv: process.env.PATH,
    localAppData: process.env.LOCALAPPDATA
  })
  const file = pickExecutable(candidates, isExecutableFile)
  const install: ClaudeInstall = { path: file, version: file ? await readVersion(file) : null }
  // A file that exists but won't report a version isn't a working Claude Code.
  if (file && !install.version) install.path = null
  located = { at: Date.now(), install }
  return install
}

// --- Query options -------------------------------------------------------------

function workDir(): string {
  // An empty directory of our own: no project CLAUDE.md or .claude/ is in reach.
  const dir = path.join(app.getPath('userData'), 'claude-agent')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function childEnv(claudePath: string): Record<string, string | undefined> {
  const sep = process.platform === 'win32' ? ';' : ':'
  const env: Record<string, string | undefined> = {
    ...process.env,
    PATH: augmentPath(process.env.PATH, [path.dirname(claudePath), ...EXTRA_PATH_DIRS], sep),
    CLAUDE_AGENT_SDK_CLIENT_APP: `NovaPad/${app.getVersion()}`,
    // Loaded whatever settingSources says; the user's notes are not ours to send.
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1'
  }
  // Electron sets this for its own node mode; it must not leak into a
  // node-based claude launcher.
  delete env.ELECTRON_RUN_AS_NODE
  return env
}

function lockedOptions(claudePath: string, abortController: AbortController): Options {
  return {
    pathToClaudeCodeExecutable: claudePath,
    tools: [],
    // `tools` covers built-in tools only; this keeps the user's MCP servers and
    // claude.ai connectors out of the session.
    strictMcpConfig: true,
    // Documents go into the prompt. Without this, Claude Code expands `@path` in
    // them and attaches that file, wherever it is and whatever `tools` says.
    verbatimPrompts: true,
    permissionMode: 'dontAsk',
    settingSources: [],
    persistSession: false,
    cwd: workDir(),
    env: childEnv(claudePath),
    abortController,
    // Claude Code's stderr can carry account details; drop it.
    stderr: () => {}
  }
}

export const NOT_INSTALLED =
  "Claude Code isn't installed, or NovaPad can't find it. Install it from claude.com/claude-code, run `claude auth login`, then click Test."

// --- Probe: account + models without sending a message ------------------------------

function accountLabel(info: { subscriptionType?: string; organization?: string; apiProvider?: string; apiKeySource?: string }): string | null {
  if (info.apiProvider && info.apiProvider !== 'firstParty') return `via ${info.apiProvider}`
  if (info.subscriptionType) return info.subscriptionType
  if (info.apiKeySource) return 'API key'
  return null
}

/**
 * Starts a session with an input stream that never yields, reads the account
 * and model list from the initialize handshake, then aborts. No message is
 * sent, so this spends no tokens.
 */
export async function probeClaude(): Promise<ClaudeProbe> {
  const install = await locateClaude(true)
  const problem = installProblem(install)
  if (problem || !install.path) return { ok: false, models: [], account: null, error: problem ?? NOT_INSTALLED }

  const { query } = await loadSdk()
  const abort = new AbortController()
  async function* idle(): AsyncGenerator<SDKUserMessage> {
    await new Promise<void>((resolve) => abort.signal.addEventListener('abort', () => resolve(), { once: true }))
  }

  let q: Query | null = null
  const timer = setTimeout(() => abort.abort(), PROBE_TIMEOUT_MS)
  try {
    q = query({ prompt: idle(), options: lockedOptions(install.path, abort) })
    const [info, models] = await Promise.all([q.accountInfo(), q.supportedModels()])
    const signedIn =
      info.apiProvider !== 'firstParty' || !!(info.email || info.subscriptionType || info.apiKeySource || info.tokenSource)
    if (!signedIn) {
      return { ok: false, models: [], account: null, error: describeClaudeError('authentication_failed') }
    }
    return {
      ok: true,
      models: models.map((m) => ({ id: m.value, displayName: m.displayName || m.value, efforts: m.supportedEffortLevels ?? [] })),
      account: accountLabel(info),
      error: null
    }
  } catch (err) {
    const msg = abort.signal.aborted
      ? `Claude Code didn't answer within ${PROBE_TIMEOUT_MS / 1000}s.`
      : describeClaudeError(undefined, (err as Error).message)
    return { ok: false, models: [], account: null, error: msg }
  } finally {
    clearTimeout(timer)
    abort.abort()
    q?.close?.()
  }
}

// --- One turn ------------------------------------------------------------------------

/**
 * Run one assistant turn. Resolves when the turn has ended and exactly one of
 * sink.done / sink.error has been called — unless `abort` fired first, in
 * which case the caller reports the cancellation and the sink stays silent.
 */
export async function runClaude(req: AiRequest, sink: ClaudeSink, abort: AbortController): Promise<void> {
  const install = await locateClaude()
  const problem = installProblem(install)
  if (problem || !install.path) return sink.error(problem ?? NOT_INSTALLED)

  const schema = outputSchemaFor(req.mode)
  const project = projectFor(req)
  const options: Options = {
    ...lockedOptions(install.path, abort),
    ...toolAccessFor(req),
    ...(project ? { cwd: project.root } : {}),
    systemPrompt: claudeSystemPrompt(req.mode, !!project),
    model: safeClaudeModel(req.model),
    maxTurns: maxTurnsFor(req.mode, !!project),
    includePartialMessages: req.mode === 'chat',
    ...(schema ? { outputFormat: { type: 'json_schema' as const, schema } } : {})
  }

  let streamed = false
  /** Lookups waiting for their result: only the ones that succeed are reported. */
  const lookups = new Map<string, AiActivity>()
  let errorCode: string | undefined
  let settled = false
  const finish = (fn: () => void): void => {
    if (settled || abort.signal.aborted) return
    settled = true
    fn()
  }

  try {
    const { query } = await loadSdk()
    for await (const m of query({ prompt: buildClaudePrompt(req), options }) as AsyncIterable<SDKMessage>) {
      if (abort.signal.aborted) return
      if (m.type === 'stream_event') {
        const ev = m.event
        // Text before and after a lookup are separate blocks; keep them apart.
        if (ev.type === 'content_block_start' && ev.content_block.type === 'text' && streamed) sink.chunk('\n\n')
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta' && ev.delta.text) {
          streamed = true
          sink.chunk(ev.delta.text)
        }
      } else if (m.type === 'assistant') {
        if (m.error) errorCode = m.error
        if (!project) continue
        for (const block of m.message.content) {
          const activity = block.type === 'tool_use' ? describeActivity(block.name, block.input, project.root) : null
          if (activity && block.type === 'tool_use') lookups.set(block.id, activity)
        }
      } else if (m.type === 'user' && Array.isArray(m.message.content)) {
        for (const block of m.message.content) {
          if (block.type !== 'tool_result') continue
          const activity = lookups.get(block.tool_use_id)
          lookups.delete(block.tool_use_id)
          if (activity && !block.is_error) sink.activity(activity)
        }
      } else if (m.type === 'result') {
        if (m.subtype !== 'success' || m.is_error) {
          const code = errorCode ?? (m.subtype === 'success' ? undefined : m.subtype)
          finish(() => sink.error(describeClaudeError(code, m.subtype === 'success' ? m.result : m.errors?.[0])))
          continue
        }
        if (schema) {
          const chunk = structuredChunk(req.mode, m.structured_output)
          if (!chunk) {
            finish(() => sink.error('Claude returned an answer NovaPad could not read. Try again.'))
            continue
          }
          sink.chunk(chunk)
        } else if (!streamed && m.result) {
          sink.chunk(m.result)
        }
        finish(() => sink.done({ truncated: m.stop_reason === 'max_tokens' }))
      }
    }
    finish(() => (errorCode ? sink.error(describeClaudeError(errorCode)) : sink.done({ truncated: false })))
  } catch (err) {
    finish(() => sink.error(describeClaudeError(errorCode, (err as Error).message)))
  }
}
