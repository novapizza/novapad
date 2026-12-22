/**
 * Pure helpers for "Project" context: a chat where Claude Agent may read the
 * File Explorer's folder. No monaco or store imports, so vitest can load it.
 */

/** Kept in step with AiActivity in src/main/ai/claudeAgentLogic.ts. */
export interface AiActivity {
  kind: 'read' | 'search' | 'list'
  target: string
}

/** The only provider that can look at files itself. */
export const PROJECT_PROVIDER = 'claude-agent'

/**
 * The mode the next question uses. "Project" is a per-session choice that only
 * holds while a folder is open and the provider can read it; otherwise the
 * default applies, so the chip never promises something that won't happen.
 */
export function resolveContextMode<M extends string>(
  override: M | 'project' | null,
  fallback: M,
  projectAvailable: boolean
): M | 'project' {
  if (override === null || (override === 'project' && !projectAvailable)) return fallback
  return override
}

const slashes = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '')

export function folderName(folder: string): string {
  return slashes(folder).split('/').pop() || folder
}

export function relativeToFolder(filePath: string | null, folder: string): string | null {
  if (!filePath) return null
  const file = slashes(filePath)
  const root = `${slashes(folder)}/`
  return file.startsWith(root) ? file.slice(root.length) : null
}

const VERB: Record<AiActivity['kind'], string> = { read: 'Read', search: 'Searched for', list: 'Listed' }

/** One line per distinct lookup, in the order they happened. */
export function activityLines(activity: AiActivity[]): string[] {
  return [...new Set(activity.map((a) => `${VERB[a.kind]} ${a.target}`))]
}
