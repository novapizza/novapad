import path from 'path'
import { AiRequest, BASE_SYSTEM_PROMPT, MODE_SYSTEM_PROMPT, composeUserMessage } from './provider'

/**
 * Pure helpers for the Claude Agent provider: no Electron, no SDK, no I/O, so
 * they run under vitest (tests/unit/claudeAgentLogic.test.ts).
 *
 * The provider drives the user's own installed Claude Code. NovaPad never
 * handles an Anthropic credential: signing in is `claude auth login` in Claude
 * Code itself. See .docs/features/ask-claude/spec.md.
 */

export const CLAUDE_AGENT_ID = 'claude-agent'

type Mode = AiRequest['mode']

export interface CandidateEnv {
  platform: NodeJS.Platform
  home: string
  pathEnv: string | undefined
  localAppData?: string
}

/**
 * Where `claude` may live, most specific first. PATH comes first so a user who
 * pinned a version wins; the fixed locations cover an app launched from Finder
 * or the Dock, which gets a minimal PATH without ~/.local/bin or Homebrew.
 *
 * Windows lists only `claude.exe` (the native installer). The npm `claude.cmd`
 * shim can't be spawned without a shell, and going through a shell is exactly
 * what we don't want with a path taken from the environment.
 */
export function claudeCandidatePaths(env: CandidateEnv): string[] {
  const win = env.platform === 'win32'
  const p = win ? path.win32 : path.posix
  const exe = win ? 'claude.exe' : 'claude'
  const sep = win ? ';' : ':'

  // Relative entries ('.', './bin', '') would resolve against the cwd.
  const fromPath = (env.pathEnv ?? '')
    .split(sep)
    .filter((dir) => dir && p.isAbsolute(dir))
    .map((dir) => p.join(dir, exe))

  const fixed = win
    ? [
        p.join(env.home, '.local', 'bin', exe),
        ...(env.localAppData ? [p.join(env.localAppData, 'Programs', 'claude', exe)] : [])
      ]
    : [
        p.join(env.home, '.local', 'bin', exe),
        p.join(env.home, '.claude', 'local', exe),
        '/opt/homebrew/bin/claude',
        '/usr/local/bin/claude',
        '/usr/bin/claude'
      ]

  return [...new Set([...fromPath, ...fixed])]
}

export function pickExecutable(candidates: string[], isExecutable: (file: string) => boolean): string | null {
  return candidates.find((c) => isExecutable(c)) ?? null
}

/** `claude --version` prints e.g. "2.1.345 (Claude Code)". */
export function parseClaudeVersion(stdout: string): string | null {
  const m = /^\s*(\d+\.\d+\.\d+)/.exec(stdout)
  return m ? m[1] : null
}

/** Append dirs missing from PATH, keeping the user's order first. */
export function augmentPath(pathEnv: string | undefined, extraDirs: string[], sep: string): string {
  const parts = (pathEnv ?? '').split(sep).filter(Boolean)
  for (const dir of extraDirs) if (!parts.includes(dir)) parts.push(dir)
  return parts.join(sep)
}

/**
 * Claude Code accepts aliases ("sonnet") and full ids ("claude-opus-5-5",
 * "claude-sonnet-4-6[1m]"). Anything else — a Gemini id left in config by a
 * provider switch, 'default', or a value shaped like a CLI flag — returns
 * undefined, which lets Claude Code pick its own default.
 */
export function safeClaudeModel(model: string): string | undefined {
  const m = (model ?? '').trim()
  if (!m || m === 'default') return undefined
  if (!/^[a-z][a-z0-9.-]{0,79}(\[[a-z0-9]{1,8}\])?$/i.test(m)) return undefined
  if (/^gemini/i.test(m)) return undefined
  return m
}

export function claudeSystemPrompt(mode: Mode): string {
  return `${BASE_SYSTEM_PROMPT}\n\n${MODE_SYSTEM_PROMPT[mode]}`
}

/**
 * One prompt string per turn. The SDK has no way to inject earlier assistant
 * turns, so they are replayed as a plain transcript ahead of the new message.
 */
export function buildClaudePrompt(req: AiRequest): string {
  const current = composeUserMessage(req)
  if (req.history.length === 0) return current
  const transcript = req.history
    .map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text}`)
    .join('\n\n')
  return [
    '--- BEGIN EARLIER CONVERSATION ---',
    transcript,
    '--- END EARLIER CONVERSATION ---',
    '',
    current
  ].join('\n')
}

const EDIT_SCHEMA = {
  type: 'object',
  properties: { explanation: { type: 'string' }, newText: { type: 'string' } },
  required: ['explanation', 'newText'],
  additionalProperties: false
}

const FIND_SCHEMA = {
  type: 'object',
  properties: {
    explanation: { type: 'string' },
    find: { type: 'string' },
    replace: { type: 'string' },
    isRegex: { type: 'boolean' }
  },
  required: ['explanation', 'find', 'isRegex'],
  additionalProperties: false
}

export function outputSchemaFor(mode: Mode): Record<string, unknown> | null {
  if (mode === 'edit') return EDIT_SCHEMA
  if (mode === 'find') return FIND_SCHEMA
  return null
}

/** Structured output is delivered through one extra StructuredOutput tool turn. */
export function maxTurnsFor(mode: Mode): number {
  return mode === 'chat' ? 1 : 3
}

/**
 * Turn the SDK's structured_output into the JSON text the renderer already
 * parses for Gemini replies. Returns null when the shape is wrong, so a bad
 * payload becomes an error rather than a half-applied edit.
 */
export function structuredChunk(mode: Mode, value: unknown): string | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  if (typeof v.explanation !== 'string') return null
  if (mode === 'edit') {
    if (typeof v.newText !== 'string') return null
    return JSON.stringify({ explanation: v.explanation, newText: v.newText })
  }
  if (mode === 'find') {
    if (typeof v.find !== 'string' || typeof v.isRegex !== 'boolean') return null
    if (v.replace !== undefined && typeof v.replace !== 'string') return null
    return JSON.stringify({
      explanation: v.explanation,
      find: v.find,
      isRegex: v.isRegex,
      ...(v.replace !== undefined ? { replace: v.replace } : {})
    })
  }
  return null
}

const ERROR_TEXT: Record<string, string> = {
  authentication_failed: 'Claude Code is not signed in. Run `claude auth login` in a terminal, then try again.',
  oauth_org_not_allowed: "Your Claude Code account's organization doesn't allow this. Sign in with another account (`claude auth login`).",
  account_on_hold: 'Your Claude account is on hold. Check claude.ai for details.',
  verification_required: 'Claude needs you to verify your account. Open Claude Code once to finish.',
  billing_error: "Claude Code reported a billing problem on the signed-in account.",
  rate_limit: "You've hit your Claude usage limit. Wait for it to reset, or switch accounts in Claude Code.",
  overloaded: 'Claude is overloaded right now. Try again in a moment.',
  invalid_request: 'Claude rejected the request as invalid.',
  model_not_found: "That model isn't available to your Claude Code account. Pick another in Settings ▸ AI Assistant.",
  server_error: 'Claude had a server error. Try again in a moment.',
  max_output_tokens: 'The answer hit the output limit before it finished.',
  cloud_credential_error: "Claude Code couldn't use its cloud credentials (Bedrock / Vertex). Check its configuration."
}

export function describeClaudeError(code?: string, fallback?: string): string {
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code]
  if (fallback) return fallback
  return 'Claude Code reported an error. Run `claude` in a terminal to check it works.'
}
