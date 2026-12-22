import { app } from 'electron'
import { execFile } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import type { Options, Query, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import type { AiModelInfo } from './provider'
import {
  augmentPath,
  claudeCandidatePaths,
  describeClaudeError,
  isSupportedClaudeVersion,
  MIN_CLAUDE_VERSION,
  parseClaudeVersion,
  pickExecutable
} from './claudeAgentLogic'

/**
 * The user's installed Claude Code, driven through the Claude Agent SDK:
 * finding it, and reading its account and models. NovaPad stores no Anthropic
 * credential and performs no login; Claude Code uses whatever account it is
 * signed in to. Conversations run in agentSession.ts.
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
export function installProblem(install: ClaudeInstall): string | null {
  if (!install.path || !install.version) return NOT_INSTALLED
  if (isSupportedClaudeVersion(install.version)) return null
  return `NovaPad needs Claude Code ${MIN_CLAUDE_VERSION} or later; you have ${install.version}. Run \`claude update\`, then try again.`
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

/** For the probe, which only reads the handshake: nothing of the user's setup starts. */
function lockedOptions(claudePath: string, abortController: AbortController): Options {
  return {
    pathToClaudeCodeExecutable: claudePath,
    tools: [],
    // `tools` covers built-in tools only; this keeps the user's MCP servers and
    // claude.ai connectors out of the session.
    strictMcpConfig: true,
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
