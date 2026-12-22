import { useEffect, useState } from 'react'
import type { GitBranch } from '../../../shared/claudeAgent'

/** Claude, a terminal or another app can switch branches, so it is read again and again. */
const REFRESH_MS = 2000

/** The branch the folder is on; null outside a git repository. */
export function useGitBranch(folder: string): GitBranch | null {
  const [branch, setBranch] = useState<GitBranch | null>(null)
  useEffect(() => {
    let isCurrent = true
    const read = async (): Promise<void> => {
      const next = await window.api.agent.branch(folder).catch(() => null)
      if (!isCurrent) return
      setBranch((now) => (now?.name === next?.name && now?.isDetached === next?.isDetached ? now : next))
    }
    setBranch(null)
    void read()
    const timer = setInterval(() => {
      if (!document.hidden) void read()
    }, REFRESH_MS)
    return () => {
      isCurrent = false
      clearInterval(timer)
    }
  }, [folder])
  return branch
}
