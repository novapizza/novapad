import type { AgentCommand } from '../../../shared/claudeAgent'

/** Pure helpers for the composer's `/command` and `@file` menus. */

export interface CompletionTrigger {
  kind: 'command' | 'file'
  query: string
  /** Where the trigger character is, so the pick can replace it. */
  start: number
}

const MAX_RESULTS = 8

/** What the text before the caret is asking for, if anything. */
export function completionTrigger(text: string, caret: number): CompletionTrigger | null {
  const before = text.slice(0, caret)
  const command = /^\/(\S*)$/.exec(before)
  if (command) return { kind: 'command', query: command[1], start: 0 }
  const file = /(^|\s)@([^\s@]*)$/.exec(before)
  if (file) return { kind: 'file', query: file[2], start: caret - file[2].length - 1 }
  return null
}

/** Lower is better; null: no match. A name match beats one elsewhere in the path. */
function score(name: string, full: string, query: string): number | null {
  if (name.startsWith(query)) return 0
  if (name.includes(query)) return 1
  if (full.includes(query)) return 2
  return null
}

function rank<T>(list: T[], query: string, keys: (item: T) => { name: string; full: string }): T[] {
  const q = query.toLowerCase()
  return list
    .flatMap((item) => {
      const { name, full } = keys(item)
      const s = score(name.toLowerCase(), full.toLowerCase(), q)
      return s === null ? [] : [{ item, s, length: full.length }]
    })
    .sort((a, b) => a.s - b.s || a.length - b.length)
    .slice(0, MAX_RESULTS)
    .map((r) => r.item)
}

export function matchCommands(commands: AgentCommand[], query: string): AgentCommand[] {
  if (!query) return commands.slice(0, MAX_RESULTS)
  // `plugin:skill` is found by the skill's own name too.
  return rank(commands, query, (c) => ({ name: c.name.split(':').pop() ?? c.name, full: c.name }))
}

/** `files` are paths relative to the folder, with forward slashes. */
export function matchFiles(files: string[], query: string): string[] {
  // A quote or line break in a name would end the mention early and start another.
  const safe = files.filter((f) => !/["\r\n]/.test(f))
  return rank(safe, query, (f) => ({ name: f.split('/').pop() ?? f, full: f }))
}

/** Replace the trigger with the pick, leaving the caret after it. */
export function applyCompletion(
  text: string,
  caret: number,
  trigger: CompletionTrigger,
  value: string
): { text: string; caret: number } {
  const token = trigger.kind === 'command' ? `/${value} ` : /\s/.test(value) ? `@"${value}" ` : `@${value} `
  const head = text.slice(0, trigger.start) + token
  return { text: head + text.slice(caret).replace(/^ /, ''), caret: head.length }
}
