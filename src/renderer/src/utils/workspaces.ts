// Named workspaces: pure list logic for `<userData>/config/workspaces.json`.
// React/Electron-free so it stays unit-testable (tests/unit/workspaces.test.ts).

export interface SavedWorkspace {
  id: string
  name: string
  folders: string[]
}

export const WORKSPACES_FILE = 'workspaces.json'

/** `\` → `/`, trailing slashes dropped (a bare drive root keeps none). */
function normPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '')
}

export function samePath(a: string, b: string, caseInsensitive: boolean): boolean {
  const x = normPath(a)
  const y = normPath(b)
  return caseInsensitive ? x.toLowerCase() === y.toLowerCase() : x === y
}

function isWorkspace(v: unknown): v is SavedWorkspace {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    typeof o.name === 'string' &&
    Array.isArray(o.folders) &&
    o.folders.every((f) => typeof f === 'string')
  )
}

/** Never throws: a missing or corrupt file reads as an empty list. */
export function parseWorkspaces(raw: string | null): SavedWorkspace[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return []
  const list = (data as { workspaces?: unknown }).workspaces
  if (!Array.isArray(list)) return []
  return list
    .filter(isWorkspace)
    .map((w) => ({ id: w.id, name: w.name, folders: [...w.folders] }))
}

export function serializeWorkspaces(list: SavedWorkspace[]): string {
  return JSON.stringify({ version: 1, workspaces: list }, null, 2)
}

export function addFolder(
  folders: string[],
  path: string,
  ci: boolean
): { folders: string[]; added: boolean } {
  if (folders.some((f) => samePath(f, path, ci))) return { folders, added: false }
  return { folders: [...folders, path], added: true }
}

export function removeFolder(folders: string[], path: string, ci: boolean): string[] {
  return folders.filter((f) => !samePath(f, path, ci))
}

function nameTaken(list: SavedWorkspace[], name: string, exceptId?: string): boolean {
  const n = name.toLowerCase()
  return list.some((w) => w.id !== exceptId && w.name.trim().toLowerCase() === n)
}

export function saveWorkspace(
  list: SavedWorkspace[],
  ws: { id?: string; name: string; folders: string[] },
  newId: () => string
): { list: SavedWorkspace[]; id: string } | { error: string } {
  const name = ws.name.trim()
  if (!name) return { error: 'Enter a name' }
  const existing = ws.id ? list.find((w) => w.id === ws.id) : undefined
  if (nameTaken(list, name, existing?.id)) return { error: 'A workspace with this name already exists' }
  if (existing) {
    return {
      id: existing.id,
      list: list.map((w) => (w.id === existing.id ? { ...w, name, folders: [...ws.folders] } : w))
    }
  }
  const id = newId()
  return { id, list: [...list, { id, name, folders: [...ws.folders] }] }
}

export function renameWorkspace(
  list: SavedWorkspace[],
  id: string,
  name: string
): { list: SavedWorkspace[] } | { error: string } {
  const trimmed = name.trim()
  if (!trimmed) return { error: 'Enter a name' }
  if (!list.some((w) => w.id === id)) return { error: 'Workspace not found' }
  if (nameTaken(list, trimmed, id)) return { error: 'A workspace with this name already exists' }
  return { list: list.map((w) => (w.id === id ? { ...w, name: trimmed } : w)) }
}

export function deleteWorkspace(list: SavedWorkspace[], id: string): SavedWorkspace[] {
  return list.filter((w) => w.id !== id)
}

function segments(p: string): string[] {
  return normPath(p).split('/').filter(Boolean)
}

/** Basename of each root; roots sharing a basename get `name — parent`. */
export function rootLabels(folders: string[]): string[] {
  const base = folders.map((f) => {
    const s = segments(f)
    return s[s.length - 1] ?? f
  })
  const counts = new Map<string, number>()
  for (const b of base) counts.set(b.toLowerCase(), (counts.get(b.toLowerCase()) ?? 0) + 1)
  return folders.map((f, i) => {
    if ((counts.get(base[i].toLowerCase()) ?? 0) < 2) return base[i]
    const s = segments(f)
    const parent = s[s.length - 2]
    return parent ? `${base[i]} — ${parent}` : base[i]
  })
}

/** True when the open roots differ from the saved ones (order matters). */
export function isWorkspaceDirty(
  saved: SavedWorkspace | undefined,
  folders: string[],
  ci: boolean
): boolean {
  if (!saved) return true
  if (saved.folders.length !== folders.length) return true
  return saved.folders.some((f, i) => !samePath(f, folders[i], ci))
}
