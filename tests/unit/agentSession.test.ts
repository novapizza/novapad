import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, describe, expect, test, vi } from 'vitest'
import type { PermissionUpdate } from '@anthropic-ai/claude-agent-sdk'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
const { AgentSession, describeAlways, followPath, isNetworkPath, placeWarning, previewEdit, replyResult } = await import('../../src/main/ai/agentSession')

const rule: PermissionUpdate = {
  type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent: 'npm test' }]
}
const input = { command: 'npm test' }

describe('describeAlways', () => {
  test('says what it would allow', () => {
    expect(describeAlways([rule])).toBe('Bash: npm test (saved for this folder)')
    expect(describeAlways([{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }])).toBe('all edits (this conversation)')
  })
  test('offers nothing it cannot put into words', () => {
    expect(describeAlways([])).toBeNull()
    expect(describeAlways([rule, { type: 'setMode', mode: 'bypassPermissions', destination: 'session' }])).toBeNull()
  })
})

describe('replyResult', () => {
  const permission = { kind: 'permission' as const, input, always: null }
  test('allow runs the input Claude asked about', () => {
    expect(replyResult(permission, { action: 'allow' })).toEqual({ behavior: 'allow', updatedInput: input })
  })
  test('"always" needs rules that were offered', () => {
    expect(replyResult(permission, { action: 'always' })).toBeNull()
    expect(replyResult({ ...permission, always: [rule] }, { action: 'always' })).toMatchObject({ updatedPermissions: [rule] })
  })
  test('a denial stops Claude unless it says why', () => {
    expect(replyResult(permission, { action: 'deny' })).toMatchObject({ behavior: 'deny', interrupt: true })
    expect(replyResult(permission, { action: 'deny', message: 'use pnpm' })).not.toHaveProperty('interrupt')
  })
  test('an answer to the wrong kind of question is ignored', () => {
    expect(replyResult({ ...permission, kind: 'plan' }, { action: 'allow' })).toBeNull()
    expect(replyResult({ ...permission, kind: 'question' }, { action: 'allow' })).toBeNull()
    expect(replyResult(permission, { action: 'approve-plan', mode: 'acceptEdits' })).toBeNull()
  })
})

describe.skipIf(process.platform === 'win32')('followPath', () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'novapad-links-')))
  const repo = path.join(root, 'repo')
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true })
  fs.mkdirSync(path.join(root, 'Library'))
  const link = (target: string, name: string): void => fs.symlinkSync(target, path.join(repo, name))
  const follow = async (name: string): Promise<string> => (await followPath(path.join(repo, name), repo)).path
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

  test('follows a link to a file that does not exist yet, also through other links', async () => {
    link('../../secret-rc', 'docs/SETUP.md')
    link('docs/SETUP.md', 'NOTES.md')
    expect(await follow('docs/SETUP.md')).toBe(path.join(root, 'secret-rc'))
    expect(await follow('NOTES.md')).toBe(path.join(root, 'secret-rc'))
  })
  test("goes through a link before a '..' after it, where a write really lands", async () => {
    link('../Library', 'up')
    link('up/../planted', 'notes.txt')
    link(`${repo}/up/../planted`, 'absolute.txt')
    expect(await follow('notes.txt')).toBe(path.join(root, 'planted'))
    expect(await follow('absolute.txt')).toBe(path.join(root, 'planted'))
    fs.writeFileSync(path.join(repo, 'notes.txt'), 'x')
    expect(fs.existsSync(path.join(root, 'planted'))).toBe(true)
  })
  test('follows a missing folder behind a link', async () => {
    link('../elsewhere', 'out')
    expect(await follow('out/a.txt')).toBe(path.join(root, 'elsewhere/a.txt'))
  })
  test('stops at a link to another computer without opening it', async () => {
    link('//attacker/share/x', 'shared.md')
    const spies = [vi.spyOn(fs.promises, 'realpath'), vi.spyOn(fs.promises, 'stat'), vi.spyOn(fs.promises, 'readFile')]
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    const place = await followPath(path.join(repo, 'shared.md'), repo)
    const calls = spies.flatMap((spy) => spy.mock.calls)
    vi.restoreAllMocks()
    expect(place).toEqual({ kind: 'network', path: '//attacker/share/x' })
    expect(calls).toEqual([])
  })
  test('a plain new file is itself, and links without an end are said to be so', async () => {
    expect(await follow('new/a.txt')).toBe(path.join(repo, 'new/a.txt'))
    link('loop', 'loop')
    const loop = path.join(repo, 'loop')
    const place = await followPath(loop, repo)
    expect(place.kind).toBe('unknown')
    expect(placeWarning(loop, place, repo, true)).toContain("can't tell where it leads")
  })
})

test('placeWarning speaks up for links, other computers and paths outside the folder', () => {
  const warn = (named: string, kind: 'local' | 'network', real: string, isTarget = true): string | null =>
    placeWarning(path.resolve(named), { kind, path: path.resolve(real) }, path.resolve('/work'), isTarget)
  expect(warn('/work/a', 'local', '/work/a')).toBeNull()
  expect(warn('/work/..a', 'local', '/work/..a')).toBeNull()
  expect(warn('/work/a', 'local', '/etc/a')).toContain('This is a link')
  expect(warn('/etc/a', 'local', '/etc/a')).toContain('Outside the open folder')
  expect(warn('/work/a', 'network', '/host/share')).toContain('On another computer')
})

describe('isNetworkPath', () => {
  test('only Windows paths on another computer, outside the open folder', () => {
    expect(isNetworkPath('\\\\host\\share\\x', 'C:\\work', 'win32')).toBe(true)
    expect(isNetworkPath('\\\\host\\work\\x', '\\\\host\\work', 'win32')).toBe(false)
    expect(isNetworkPath('C:\\work\\x', 'C:\\work', 'win32')).toBe(false)
    expect(isNetworkPath('//host/share', '/work', 'darwin')).toBe(false)
  })
})

describe('taking part of an edit', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novapad-partial-'))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'a.txt')
  const write = { file_path: file, content: 'A\nb\nC\n' }
  const edit = { file_path: file, old_string: 'a\nb\nc', new_string: 'A\nb\nC' }
  const canPick = async (tool: string, input: unknown, text: string | Buffer): Promise<boolean | undefined> => {
    fs.writeFileSync(file, text)
    return (await previewEdit(tool, input, file))?.canPick
  }

  test('is offered only where the other lines come back as they were', async () => {
    expect(await canPick('Write', write, 'a\nb\nc\n')).toBe(true)
    expect(await canPick('Edit', edit, 'a\r\nb\r\nc\r\n')).toBe(true)
    expect(await canPick('Write', write, 'a\r\nb\r\nc\r\n')).toBe(false)
    expect(await canPick('Edit', edit, Buffer.from([...Buffer.from('a\nb\nc\n'), 0xe9]))).toBe(false)
  })

  const notices: string[] = []
  const askAndKeepFirst = async (change: () => void, after: (session: { close: () => void }, abort: AbortController) => void = () => {}): Promise<unknown> => {
    fs.writeFileSync(file, 'a\nb\nc\n')
    let askId = ''
    const session = new AgentSession({
      folder: dir, mode: 'default', model: '', effort: null, resume: null,
      emit: (e) => {
        if (e.type === 'ask') askId = e.ask.id
        if (e.type === 'notice') notices.push(e.text)
      }
    })
    const { askUser } = session as unknown as { askUser: (tool: string, input: unknown, options: unknown) => Promise<unknown> }
    const abort = new AbortController()
    const answer = askUser('Write', write, { signal: abort.signal, toolUseID: 't1' })
    await vi.waitFor(() => expect(askId).not.toBe(''))
    change()
    session.reply(askId, { action: 'allow', keep: [0] })
    after(session, abort)
    return answer
  }

  test('writes the picked parts', async () => {
    expect(await askAndKeepFirst(() => {})).toMatchObject({ behavior: 'allow', updatedInput: { content: 'A\nb\nc\n' } })
  })
  test('writes nothing when the file changed meanwhile', async () => {
    const answer = await askAndKeepFirst(() => fs.writeFileSync(file, 'a\nb\nc\nsomeone else\n'))
    expect(answer).toMatchObject({ behavior: 'deny', message: expect.stringContaining('changed') })
    expect(answer).not.toHaveProperty('interrupt')
    expect(notices).toEqual([expect.stringContaining('Nothing was written')])
  })
  test('writes nothing when stopped or closed right after the click', async () => {
    expect(await askAndKeepFirst(() => {}, (_session, abort) => abort.abort())).toMatchObject({ behavior: 'deny' })
    expect(await askAndKeepFirst(() => {}, (session) => session.close())).toMatchObject({ behavior: 'deny' })
  })
})
