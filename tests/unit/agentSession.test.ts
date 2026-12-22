import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, describe, expect, test, vi } from 'vitest'
import type { PermissionUpdate } from '@anthropic-ai/claude-agent-sdk'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
const { describeAlways, followPath, isNetworkPath, placeWarning, replyResult } = await import('../../src/main/ai/agentSession')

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
