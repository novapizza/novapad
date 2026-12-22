import fs from 'fs'
import path from 'path'
import type { GitBranch } from '../../shared/claudeAgent'
import { followPath } from './agentSession'

/**
 * The branch a folder is on, read from git's own files. Running `git` instead
 * would let a folder nobody has trusted yet run what its config names.
 */

const MAX_BYTES = 4096
const SHORT_HASH = 7

/**
 * Where a path under `folder` really is, or null when a link or a `.git` file
 * leads to someone's server: opening that would send it the user's Windows sign-in.
 */
async function localPath(file: string, folder: string): Promise<string | null> {
  const place = await followPath(file, folder)
  return place.kind === 'local' ? place.path : null
}

async function readSmallFile(file: string): Promise<string | null> {
  try {
    const stat = await fs.promises.stat(file)
    return stat.isFile() && stat.size <= MAX_BYTES ? (await fs.promises.readFile(file, 'utf8')).trim() : null
  } catch {
    return null
  }
}

/** Where HEAD is: `.git` itself, or the folder a worktree's `.git` file names. */
async function gitDir(folder: string): Promise<string | null> {
  const dotGit = await localPath(path.join(folder, '.git'), folder)
  const stat = dotGit && (await fs.promises.stat(dotGit).catch(() => null))
  if (!stat) return null
  if (stat.isDirectory()) return dotGit
  const target = (await readSmallFile(dotGit))?.match(/^gitdir: (.+)$/)?.[1]
  return target ? localPath(path.resolve(folder, target), folder) : null
}

/** Looks in the folder, then in the ones above it, as git does. */
export async function readGitBranch(folder: string): Promise<GitBranch | null> {
  for (let dir = folder; ; dir = path.dirname(dir)) {
    const git = await gitDir(dir)
    const headFile = git && (await localPath(path.join(git, 'HEAD'), dir))
    const head = headFile && (await readSmallFile(headFile))
    if (head) {
      const name = head.match(/^ref: refs\/heads\/(.+)$/)?.[1]
      if (name) return { name, isDetached: false }
      return /^[0-9a-f]{40,64}$/.test(head) ? { name: head.slice(0, SHORT_HASH), isDetached: true } : null
    }
    if (path.dirname(dir) === dir) return null
  }
}
