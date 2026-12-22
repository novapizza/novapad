# Claude agent panel: spec

## Goal

Claude in NovaPad works like the Claude extension for VS Code: it edits files, runs commands, asks
before it acts, and uses the user's skills, MCP servers and `CLAUDE.md`.

## Decision

With provider Claude Agent the AI panel is the agent, and nothing else: one long-lived Claude Code
session per window, in the open folder, through the Agent SDK's streaming input. Without a folder it
offers to open one. The first version also had a locked-down **Chat** view (quick actions, read-only
Project context); it was removed on 2026-12-22. Gemini keeps the chat about the open file.

| Option | Trade-off | Verdict |
|---|---|---|
| Extend the one-shot chat with more tools | No real session, no approvals mid-turn, history replayed as text | Rejected |
| Embed the terminal UI | Already there (Terminal panel); no diffs, no editor context | Stays as the fallback |
| Long-lived SDK session + our own UI | More UI to own, but the same engine as the extension | **Chosen** |

## What it does

| Extension feature | Here |
|---|---|
| Edit files, run commands, search | Claude Code's own tools, cwd = the open folder |
| Ask before edits / Edit automatically / Auto / Plan | `setPermissionMode`: `default`, `acceptEdits`, `auto` (shown as Auto-approve), `plan` |
| Approve with a diff | `canUseTool` → card with a Monaco diff, or the command |
| "Don't ask again" | Claude Code's own suggestion, kept in main; the renderer only says "always" |
| Questions, plan approval | `AskUserQuestion`, `ExitPlanMode` cards |
| Skills, slash commands, MCP, hooks, CLAUDE.md | `settingSources: user, project, local`; `/` menu |
| @-mention files | `@` menu over the folder's files |
| Selection as context | Sent with the message; the chip shows it and can turn it off |
| Attach files | Paperclip, drop or paste, up to 10. Pictures (5 MB), PDFs (10 MB) and UTF-8 text (256 KB) go in as blocks; anything else, and folders, by path |
| Past conversations | `listSessions` / `getSessionMessages` / `resume`, shared with the CLI |
| Rename, archive conversations | `renameSession`, `archiveSession`; archiving can be undone from its toast |
| Undo Claude's edits | File checkpoints, `rewindFiles` per message |
| Effort | `effort` at start, `applyFlagSettings` later; offered per model |
| Context usage | `getContextUsage` (summary, no extra tokens) after each turn |
| Notifications | Native, only while the window isn't in front; fixed words and the folder's name, never what Claude wrote |
| Unsaved files | Saved before a message is sent, so Claude reads what is on screen |

## Security

- **Trust first.** `.claude/settings.json`, `.mcp.json` and hooks in a folder can run commands when
  a session starts. The first session in a folder shows a native dialog, asked and stored by main
  (`userData/claude-agent/trusted-folders.json`), so the renderer can't skip it.
- **Nothing is approved unseen.** A permission card shows a diff (whitespace changes included, long
  lines wrapped) or the whole input, never cut, with hidden characters spelled out. Its headline is
  NovaPad's; Claude's own description is labelled. Links and paths outside the folder are pointed out.
- **A newer file on disk is never replaced silently.** Saving before a message compares the file's
  time with the tab's, and asks when the disk copy is newer or gone.
- **Bypass mode is not offered.** Main accepts only the four modes above. Auto-approve is Claude Code's own
  Auto mode: its safety check blocks risky steps, `ask` rules (secret files) still ask, and a step the
  check can't look at comes to the user. The panel starts in Ask before edits; the mode isn't saved.
- **Opening a secret file asks first, a shell read doesn't.** `DENIED_FILES` become `ask` rules for the
  Read tool. Claude Code still runs `cat .env` or `grep -r` by itself, as read-only commands (tested
  2026-12-22). Same as the extension; a `deny` rule in the user's own Claude Code settings is the fix.
- **Text the user didn't type is never expanded.** Claude Code expands `@path` and `/command` in a
  message. A selection is sent as a file and line reference; if its text must be sent (unsaved
  or untitled), the message is marked `client_composed`, which turns expansion off. The same
  goes for the names and text of attached files. In such a message a typed `/command` doesn't run and a
  typed `@file` isn't filled in; Claude reads both as words.
- **Attaching is consent.** A file the user picks is sent without a question, even one `DENIED_FILES`
  covers or one outside the folder. A file sent by path still goes through Claude Code's own rules.
- **Answers are untrusted markdown** as before: link addresses shown, images not loaded.
- Accepted: an approved command can do anything the user can. Same as the extension.

## Tests

Unit: `agentMessages`, `agentSession`, `agentTimeline`, `agentCompletion`, `agentAttachments`. E2E with a stand-in for
Claude Code: `tests/agentPanelUi.spec.ts`. E2E against a real Claude
Code (opt-in): `NOVAPAD_CLAUDE_SMOKE=1 npx playwright test tests/claudeAgentPanel.spec.ts`.

## Not in scope

Several sessions side by side, accepting part of an edit, cloud sessions, bypass mode, Windows `claude.cmd` shims.
