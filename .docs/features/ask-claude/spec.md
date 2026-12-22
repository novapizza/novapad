# Ask Claude (Claude Agent provider) — spec

## Problem

The AI assistant only speaks to Google Gemini with an API key. Many users already pay for
Claude and have Claude Code signed in on their machine; asking them for a second, per-token
key is friction.

## Decision

Add a second assistant provider, **Claude Agent**, built on the Claude Agent SDK
(`@anthropic-ai/claude-agent-sdk`). It drives the **user's own installed Claude Code**
(`claude` on their machine), the same way OpenCode's "Claude Agent" provider does:

- NovaPad performs **no OAuth** and stores **no Anthropic credential**. Signing in is
  `claude auth login` in Claude Code itself; whatever account Claude Code uses is used.
- NovaPad does **not bundle** Claude Code. The SDK's per-platform native binary (~300 MB)
  is excluded from packaging; `pathToClaudeCodeExecutable` points at the user's install.

### Options considered

| Option | Trade-off | Verdict |
|---|---|---|
| NovaPad runs its own claude.ai OAuth (old OpenCode) | Against Anthropic's terms; OpenCode removed it after legal requests (PR #18186) | Rejected |
| Anthropic API key in Settings | Compliant, but per-token billing and one more key | Not now (Gemini path already covers "key" users) |
| Drive the user's installed Claude Code via the Agent SDK | No credential in NovaPad; uses the account Claude Code is signed into | **Chosen** |

**Open risk:** the Agent SDK overview says third-party products may not offer claude.ai
login *or rate limits* "unless previously approved". This design keeps login entirely in
Claude Code, but subscription usage still flows through it. Confirm with Anthropic before
promoting it beyond opt-in.

## Lock-down (the model sees only what NovaPad sends)

Every `query()` runs with:

| Option | Value | Why |
|---|---|---|
| `tools` | `[]` | No Read/Write/Bash/Web — no file or shell access at all |
| `permissionMode` | `dontAsk` | Anything that would prompt is denied |
| `settingSources` | `[]` | Ignore the user's `~/.claude` hooks, plugins, MCP servers |
| `persistSession` | `false` | Document text is not written to `~/.claude/projects` |
| `cwd` | empty per-app dir under `userData` | No project `CLAUDE.md` is picked up |
| `systemPrompt` | NovaPad's own prompt | Replaces Claude Code's coding-agent prompt |
| `maxTurns` | 1 chat / 3 edit+find | Structured output needs one extra turn |

The existing guarantees still hold: document text is untrusted data, edits are
diff-then-apply, and nothing reaches the renderer except text chunks.

## Flow

```
ai:status  → locate `claude` (PATH + known install dirs) → { hasKey: found, hint: version }
ai:test    → query() with an empty input stream → accountInfo() + supportedModels() → abort
             (no message sent, no tokens spent, ~1 s)
ai:send    → query() → stream_event text_delta → ai:stream-chunk
             edit/find: outputFormat json_schema → result.structured_output → one JSON chunk
ai:cancel  → AbortController.abort()
```

## Files

| Path | Role |
|---|---|
| `src/main/ai/claudeAgentLogic.ts` | Pure helpers (paths, prompt, schemas, error text) — unit-tested |
| `src/main/ai/claudeAgent.ts` | Locate binary, probe, run a turn through the SDK |
| `src/main/ipc/aiHandlers.ts` | Routes `claude-agent` to the module above |
| `src/main/ai/providers.ts` | Provider catalogue shown in Settings (`auth: apiKey | claudeCode`) |
| `SettingsTab/AiSection.tsx` | Claude Code status row instead of the key row |
| `electron-builder.yml` | Excludes `@anthropic-ai/claude-agent-sdk-*` native packages |

## Not in scope

Agentic file access, tool approval UI, Windows `claude.cmd` npm shims (native installer
only), Bedrock/Vertex routing (works implicitly if the user's Claude Code is configured so).
