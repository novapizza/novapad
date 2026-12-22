import { describe, it, expect } from 'vitest'
import {
  augmentPath,
  buildClaudePrompt,
  claudeCandidatePaths,
  claudeSystemPrompt,
  describeClaudeError,
  maxTurnsFor,
  outputSchemaFor,
  parseClaudeVersion,
  pickExecutable,
  safeClaudeModel,
  structuredChunk
} from '../../src/main/ai/claudeAgentLogic'
import type { AiRequest } from '../../src/main/ai/provider'

const req = (over: Partial<AiRequest> = {}): AiRequest => ({
  model: 'sonnet',
  history: [],
  prompt: 'Summarize',
  context: null,
  contextLabel: null,
  mode: 'chat',
  ...over
})

describe('claudeCandidatePaths', () => {
  it('puts PATH entries first, then the native installer and Homebrew dirs on macOS', () => {
    const paths = claudeCandidatePaths({ platform: 'darwin', home: '/Users/a', pathEnv: '/usr/bin:/custom' })
    expect(paths.slice(0, 2)).toEqual(['/usr/bin/claude', '/custom/claude'])
    expect(paths).toContain('/Users/a/.local/bin/claude')
    expect(paths).toContain('/Users/a/.claude/local/claude')
    expect(paths).toContain('/opt/homebrew/bin/claude')
  })

  it('looks for claude.exe, never the npm .cmd shim, on Windows', () => {
    const paths = claudeCandidatePaths({ platform: 'win32', home: 'C:\\Users\\a', pathEnv: 'C:\\bin;C:\\tools' })
    expect(paths[0]).toBe('C:\\bin\\claude.exe')
    expect(paths).toContain('C:\\Users\\a\\.local\\bin\\claude.exe')
    expect(paths.some((p) => p.endsWith('.cmd'))).toBe(false)
  })

  it('drops empty and relative PATH entries, which could resolve against the cwd', () => {
    const paths = claudeCandidatePaths({ platform: 'linux', home: '/home/a', pathEnv: ':./bin::/usr/bin' })
    expect(paths[0]).toBe('/usr/bin/claude')
    expect(paths.every((p) => p.startsWith('/'))).toBe(true)
  })

  it('lists each path once', () => {
    const paths = claudeCandidatePaths({ platform: 'darwin', home: '/Users/a', pathEnv: '/opt/homebrew/bin:/opt/homebrew/bin' })
    expect(new Set(paths).size).toBe(paths.length)
  })
})

describe('pickExecutable', () => {
  it('returns the first candidate that is executable', () => {
    expect(pickExecutable(['/a/claude', '/b/claude', '/c/claude'], (p) => p !== '/a/claude')).toBe('/b/claude')
  })

  it('returns null when nothing is installed', () => {
    expect(pickExecutable(['/a/claude'], () => false)).toBeNull()
  })
})

describe('parseClaudeVersion', () => {
  it('reads the version from `claude --version`', () => {
    expect(parseClaudeVersion('2.1.345 (Claude Code)\n')).toBe('2.1.345')
  })

  it('returns null for unexpected output', () => {
    expect(parseClaudeVersion('command not found')).toBeNull()
  })
})

describe('augmentPath', () => {
  it('appends missing dirs so a Finder-launched app can still find node', () => {
    expect(augmentPath('/usr/bin', ['/opt/homebrew/bin', '/usr/bin'], ':')).toBe('/usr/bin:/opt/homebrew/bin')
  })

  it('handles an unset PATH', () => {
    expect(augmentPath(undefined, ['/x'], ':')).toBe('/x')
  })
})

describe('safeClaudeModel', () => {
  it('passes aliases and full ids through', () => {
    expect(safeClaudeModel('sonnet')).toBe('sonnet')
    expect(safeClaudeModel('claude-opus-5-5')).toBe('claude-opus-5-5')
    expect(safeClaudeModel('claude-sonnet-4-6[1m]')).toBe('claude-sonnet-4-6[1m]')
  })

  it("leaves the choice to Claude Code for 'default', blanks, and Gemini leftovers", () => {
    expect(safeClaudeModel('default')).toBeUndefined()
    expect(safeClaudeModel('  ')).toBeUndefined()
    expect(safeClaudeModel('gemini-3.5-flash')).toBeUndefined()
  })

  it('rejects anything that looks like a CLI flag or carries spaces', () => {
    expect(safeClaudeModel('--dangerously-skip-permissions')).toBeUndefined()
    expect(safeClaudeModel('opus --x')).toBeUndefined()
  })
})

describe('buildClaudePrompt', () => {
  it('sends the prompt and the fenced document context', () => {
    const out = buildClaudePrompt(req({ context: 'a,b\n1,2', contextLabel: 'data.csv · csv' }))
    expect(out).toContain('Summarize')
    expect(out).toContain('--- BEGIN DOCUMENT CONTEXT (data.csv · csv) ---\na,b\n1,2\n--- END DOCUMENT CONTEXT ---')
  })

  it('replays earlier turns as a transcript before the new message', () => {
    const out = buildClaudePrompt(
      req({ history: [{ role: 'user', text: 'Q1' }, { role: 'model', text: 'A1' }], prompt: 'Q2' })
    )
    expect(out.indexOf('Q1')).toBeLessThan(out.indexOf('A1'))
    expect(out.indexOf('A1')).toBeLessThan(out.indexOf('Q2'))
    expect(out).toMatch(/Assistant:\s*A1/)
  })

  it('sends just the prompt when there is no history or context', () => {
    expect(buildClaudePrompt(req())).toBe('Summarize')
  })
})

describe('mode settings', () => {
  it('uses NovaPad\'s own system prompt with the per-mode rules', () => {
    expect(claudeSystemPrompt('edit')).toContain('NovaPad')
    expect(claudeSystemPrompt('edit')).toContain('newText')
  })

  it('asks for structured output in edit and find, prose in chat', () => {
    expect(outputSchemaFor('chat')).toBeNull()
    expect(outputSchemaFor('edit')).toMatchObject({ required: ['explanation', 'newText'] })
    expect(outputSchemaFor('find')).toMatchObject({ required: ['explanation', 'find', 'isRegex'] })
  })

  it('gives structured modes a turn for the StructuredOutput call', () => {
    expect(maxTurnsFor('chat')).toBe(1)
    expect(maxTurnsFor('edit')).toBe(3)
  })
})

describe('structuredChunk', () => {
  it('serializes a valid edit payload for the renderer to JSON.parse', () => {
    const chunk = structuredChunk('edit', { explanation: 'x', newText: 'Y' })
    expect(JSON.parse(chunk!)).toEqual({ explanation: 'x', newText: 'Y' })
  })

  it('rejects payloads of the wrong shape', () => {
    expect(structuredChunk('edit', { explanation: 'x' })).toBeNull()
    expect(structuredChunk('find', { explanation: 'x', find: 1, isRegex: true })).toBeNull()
    expect(structuredChunk('edit', null)).toBeNull()
  })

  it('keeps only the known fields', () => {
    const chunk = structuredChunk('find', { explanation: 'e', find: 'a+', isRegex: true, replace: '', extra: 1 })
    expect(JSON.parse(chunk!)).toEqual({ explanation: 'e', find: 'a+', isRegex: true, replace: '' })
  })
})

describe('describeClaudeError', () => {
  it('tells the user to sign in to Claude Code on auth failures', () => {
    expect(describeClaudeError('authentication_failed')).toMatch(/claude auth login/)
  })

  it('explains rate limits in plain words', () => {
    expect(describeClaudeError('rate_limit')).toMatch(/limit/i)
  })

  it('falls back to the given message, then to a generic one', () => {
    expect(describeClaudeError(undefined, 'boom')).toBe('boom')
    expect(describeClaudeError('weird_new_code')).toMatch(/Claude Code/)
  })
})
