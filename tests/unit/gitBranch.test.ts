import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
const { readGitBranch } = await import('../../src/main/ai/gitBranch')

const HASH = '6dfbd9d0123456789abcdef0123456789abcdef0'
let root = ''

const write = (file: string, text: string): void => {
  const full = path.join(root, file)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, text)
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'novapad-branch-'))
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

describe('readGitBranch', () => {
  it('reads the branch, slashes included', async () => {
    write('.git/HEAD', 'ref: refs/heads/feat/ask-claude\n')
    expect(await readGitBranch(root)).toEqual({ name: 'feat/ask-claude', isDetached: false })
  })

  it('finds the repository above a subfolder', async () => {
    write('.git/HEAD', 'ref: refs/heads/main\n')
    write('src/deep/a.txt', '')
    expect(await readGitBranch(path.join(root, 'src/deep'))).toEqual({ name: 'main', isDetached: false })
  })

  it('follows the .git file of a worktree', async () => {
    write('repo/.git/HEAD', 'ref: refs/heads/main\n')
    write('repo/.git/worktrees/fix/HEAD', 'ref: refs/heads/fix\n')
    write('fix/.git', 'gitdir: ../repo/.git/worktrees/fix\n')
    expect(await readGitBranch(path.join(root, 'fix'))).toEqual({ name: 'fix', isDetached: false })
  })

  it('shows a short commit when no branch is checked out', async () => {
    write('.git/HEAD', `${HASH}\n`)
    expect(await readGitBranch(root)).toEqual({ name: '6dfbd9d', isDetached: true })
  })

  it.skipIf(process.platform === 'win32')('follows a .git that is a link', async () => {
    write('store/HEAD', 'ref: refs/heads/linked\n')
    fs.mkdirSync(path.join(root, 'work'))
    fs.symlinkSync('../store', path.join(root, 'work/.git'))
    expect(await readGitBranch(path.join(root, 'work'))).toEqual({ name: 'linked', isDetached: false })
  })

  it('has none for a HEAD that makes no sense', async () => {
    write('.git/HEAD', 'something else')
    expect(await readGitBranch(root)).toBeNull()
  })
})
