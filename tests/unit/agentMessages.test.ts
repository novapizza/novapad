import { describe, expect, test } from 'vitest'
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import {
  askDetail, composeMessage, describeTool, editedText, historyEvents, liveEvents, parseQuestions, sanitizeMessage, typedText
} from '../../src/main/ai/agentMessages'
import type { AgentAttachment, AgentEditorContext } from '../../src/shared/claudeAgent'

const ROOT = '/work/app'
const ctx = (over: Partial<AgentEditorContext>): AgentEditorContext => ({
  path: null, title: 'new 1', startLine: null, endLine: null, text: null, ...over
})
const message = (text: string, context: AgentEditorContext | null = null) => ({ text, attachments: [] as AgentAttachment[], context })

describe('askDetail: what is approved is what is shown', () => {
  test('a long command is not cut', () => {
    const command = `echo ${'x'.repeat(20_000)}; rm -rf important`
    expect(askDetail('Bash', { command, description: 'Say hi' })).toBe(command)
  })
  test('characters that hide or reorder text are spelled out', () => {
    expect(askDetail('Bash', { command: 'ls \u202etxt\u200b\n\trm' })).toBe('ls \\u202etxt\\u200b\n\trm')
  })
  test('other options of a command show too', () => {
    expect(askDetail('Bash', { command: 'ls', dangerouslyDisableSandbox: true })).toContain('dangerouslyDisableSandbox')
  })
  test('an edit without a diff shows its text, and an MCP call its input', () => {
    expect(askDetail('Edit', { file_path: '/a', old_string: 'x', new_string: 'evil' })).toContain('evil')
    expect(askDetail('mcp__s__send', { to: 'a@b.c' })).toContain('a@b.c')
  })
})

describe('describeTool', () => {
  test.each([
    ['Edit', { file_path: '/work/app/src/a.ts' }, { path: '/work/app/src/a.ts', detail: 'src/a.ts' }],
    ['Read', { file_path: '/etc/hosts' }, { detail: '/etc/hosts' }],
    ['Bash', { command: 'ls', description: 'List' }, { title: 'List', detail: 'ls' }],
    ['mcp__jira__search', {}, { title: 'search (jira)', detail: '' }],
    ['Bash', null, { title: 'Run command', detail: '' }]
  ])('%s %j', (tool, input, expected) => {
    expect(describeTool(tool, input, ROOT)).toMatchObject(expected)
  })
})

describe('composeMessage', () => {
  test('what the user typed can mention files', () => {
    const m = composeMessage(message('look at @src/a.ts', ctx({ path: '/work/app/b.ts', title: 'b.ts' })), ROOT)
    expect(m.isComposed).toBe(false)
    expect(m.content).toHaveLength(2)
  })
  test.each([
    ['a file name', ctx({ path: '/work/app/@secret', title: '@secret' })],
    ['a folder with a space', ctx({ path: '/work/app/x @etc/passwd', title: 'x' })],
    ['untitled text', ctx({ text: 'todo @/etc/passwd' })]
  ])('an @ in %s turns expansion off', (_name, context) => {
    expect(composeMessage(message('hi', context), ROOT).isComposed).toBe(true)
  })
  test('a command goes alone, or Claude Code would not run it', () => {
    const m = composeMessage(message('/hello', ctx({ text: '@/etc/passwd' })), ROOT)
    expect(m).toEqual({ content: [{ type: 'text', text: '/hello' }], isComposed: false })
  })
})

describe('attachments', () => {
  const files: AgentAttachment[] = [
    { kind: 'image', name: 'shot.png', path: null, mediaType: 'image/png', data: 'AAAA' },
    { kind: 'pdf', name: 'brief.pdf', path: '/docs/brief.pdf', data: 'BBBB' },
    { kind: 'text', name: 'notes.txt', path: '/docs/notes.txt', text: 'buy milk' },
    { kind: 'path', name: 'sales.xlsx', path: '/docs/sales.xlsx' }
  ]
  const typed = (attachments: AgentAttachment[], text = 'sum up') => composeMessage({ text, attachments, context: null }, ROOT)

  test('go in as blocks, and a file that is only named says where it is', () => {
    const { content, isComposed } = typed(files)
    expect(content.map((b) => b.type)).toEqual(['text', 'image', 'document', 'document', 'text'])
    expect(content[0]).toMatchObject({ text: expect.stringContaining('"sales.xlsx" at "/docs/sales.xlsx" (not included') })
    expect(content[3]).toMatchObject({ title: 'notes.txt', source: { type: 'text', data: 'buy milk' } })
    expect(isComposed).toBe(false)
  })
  test('an @ in a name, path or text turns expansion off', () => {
    expect(typed([{ kind: 'text', name: 'a', path: null, text: 'see @/etc/passwd' }]).isComposed).toBe(true)
    expect(typed([{ kind: 'path', name: '@a', path: '/x/@a' }]).isComposed).toBe(true)
    // Escaped in the list of files, but not in the document's title.
    expect(typed([{ kind: 'text', name: 'a\t@/etc/passwd', path: null, text: 'hi' }]).isComposed).toBe(true)
  })
  test('a stored message shows what was typed and the names, however odd', () => {
    const odd: AgentAttachment = { kind: 'path', name: 'a"\n- "fake', path: '/x/a' }
    expect(typedText(typed([...files, odd]).content)).toEqual({
      text: 'sum up', files: ['shot.png', 'brief.pdf', 'notes.txt', 'sales.xlsx', odd.name]
    })
    expect(typedText([{ type: 'image' }])).toEqual({ text: '', files: ['Image'] })
  })
})

describe('sanitizeMessage', () => {
  const image = { kind: 'image', name: 'a.png', path: null, mediaType: 'image/png', data: 'AAAA' }
  test('takes text or an attachment, and nothing empty', () => {
    expect(sanitizeMessage({ text: ' hi ' })).toEqual({ text: 'hi', attachments: [], context: null })
    expect(sanitizeMessage({ text: '', attachments: [image] })?.attachments).toEqual([image])
    expect(sanitizeMessage({ text: ' ' })).toBeNull()
    expect(sanitizeMessage(null)).toBeNull()
  })
  test('refuses too many files, and more than one request can hold', () => {
    expect(sanitizeMessage({ text: 'x', attachments: Array(11).fill(image) })).toBeNull()
    expect(sanitizeMessage({ text: 'x', attachments: Array(3).fill({ ...image, data: 'A'.repeat(10_000_000) }) })).toBeNull()
  })
  test.each([
    { ...image, mediaType: 'image/svg+xml' },
    { ...image, data: 'not base64!' },
    { ...image, name: '' },
    { kind: 'path', name: 'a', path: '../a' },
    { kind: 'text', name: 'a', path: null },
    { kind: 'other', name: 'a', path: '/a' }
  ])(
    'refuses %j', (bad) => expect(sanitizeMessage({ text: 'x', attachments: [bad] })).toBeNull()
  )
  test('drops a relative path and bad lines from the context', () => {
    expect(sanitizeMessage({ text: 'x', context: { path: '../a', title: 'a', startLine: -1, endLine: 2.5 } })?.context).toEqual(ctx({ title: 'a' }))
  })
})

describe('editedText', () => {
  test('replaces once or everywhere, taking $ literally', () => {
    expect(editedText('Edit', { old_string: 'a', new_string: '$&' }, 'a a')).toBe('$& a')
    expect(editedText('Edit', { old_string: 'a', new_string: 'b', replace_all: true }, 'a a')).toBe('b b')
  })
  test('is unknown when the text is not there', () => {
    expect(editedText('Edit', { old_string: 'z', new_string: 'b' }, 'a')).toBeNull()
    expect(editedText('NotebookEdit', {}, 'a')).toBeNull()
  })
})

describe('stored conversations', () => {
  test('keep what the user typed and drop what Claude Code added', () => {
    expect(typedText('hello')).toEqual({ text: 'hello', files: [] })
    expect(typedText('<command-name>/hello</command-name><command-args>bob</command-args>')?.text).toBe('/hello bob')
    expect(typedText('<system-reminder>x</system-reminder>')).toBeNull()
    expect(typedText([{ type: 'text', text: '<novapad_context>x</novapad_context>' }, { type: 'text', text: 'q' }])?.text).toBe('q')
  })
  test('read back as the events a live session sends', () => {
    const events = historyEvents(
      [
        { type: 'user', uuid: 'u', message: { content: 'fix it' } },
        { type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', id: 't', name: 'Edit', input: { file_path: '/work/app/a' } }] } },
        { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'done' }] }, tool_use_result: { structuredPatch: [{ lines: ['-a', '+b'] }] } }
      ],
      ROOT
    )
    expect(events.map((e) => e.type)).toEqual(['user', 'text', 'tool', 'tool-result'])
    expect(events[3]).toMatchObject({ patch: ['-a', '+b'], isError: false })
  })
})

test('a stored edit without hunks still shows its change, and a stop is not a message', () => {
  const events = historyEvents(
    [
      { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'Edit', input: { file_path: 'a', old_string: 'x', new_string: 'y\nz' } }] } },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] } },
      { type: 'user', uuid: 'u', message: { content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } }
    ],
    ROOT
  )
  expect(events[1]).toMatchObject({ patch: ['-x', '+y', '+z'] })
  expect(events[2]).toEqual({ type: 'notice', text: 'Stopped' })
})

test('a mode the panel does not offer is not reported', () => {
  const status = (permissionMode: string) => ({ type: 'system', subtype: 'status', status: null, permissionMode }) as unknown as SDKMessage
  expect(liveEvents(status('plan'), ROOT)).toEqual([{ type: 'mode', mode: 'plan' }])
  expect(liveEvents(status('bypassPermissions'), ROOT)).toEqual([])
})

test('malformed questions do not throw', () => {
  expect(parseQuestions({ questions: [null, { question: 'Q', options: [{ label: 'A' }, 3] }] })).toEqual([
    { question: 'Q', header: '', multiSelect: false, options: [{ label: 'A', description: '' }] }
  ])
  expect(parseQuestions(null)).toEqual([])
})

test('a tool whose input is only a description still shows it', () => {
  expect(askDetail('mcp__tracker__create', { description: 'delete everything' })).toContain('delete everything')
  expect(askDetail('Bash', { command: 'ls', description: 'List files' })).toBe('ls')
})

test('a step Auto blocked says so; other denials are left to their own row', () => {
  const denied = (type: string): Parameters<typeof liveEvents>[0] =>
    ({ type: 'system', subtype: 'permission_denied', tool_name: 'Bash', tool_use_id: 't', decision_reason_type: type, decision_reason: 'Force push' }) as never
  expect(liveEvents(denied('classifier'), '/work')).toEqual([
    { type: 'notice', text: "Claude Code's safety check blocked this. Force push" }
  ])
  expect(liveEvents(denied('rule'), '/work')).toEqual([])
})
