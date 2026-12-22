/** Pure helpers for Claude and the File Explorer's folder. No monaco or store imports, so vitest can load it. */

/** The provider that works in the open folder instead of chatting about the open file. */
export const PROJECT_PROVIDER = 'claude-agent'

/** The chat asks about a file tab; Claude works in the open folder and needs no tab. */
export function canShowAiPanel(state: { hasFileTab: boolean; hasFolder: boolean; provider: string }): boolean {
  return state.hasFileTab || (state.hasFolder && state.provider === PROJECT_PROVIDER)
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
