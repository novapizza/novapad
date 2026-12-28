import { useEffect } from 'react'
import { create } from 'zustand'
import { useUIStore } from '../store/uiStore'
import { toast, toastError } from '../lib/toast'
import { isWindows } from '../utils/platform'
import {
  WORKSPACES_FILE,
  deleteWorkspace,
  isWorkspaceDirty,
  parseWorkspaces,
  renameWorkspace,
  saveWorkspace,
  serializeWorkspaces,
  type SavedWorkspace
} from '../utils/workspaces'

/** Saved workspaces, shared by every useWorkspaces() caller (menu, panel, commands). */
interface WorkspacesState {
  saved: SavedWorkspace[]
  loaded: boolean
}

const useWorkspacesStore = create<WorkspacesState>(() => ({ saved: [], loaded: false }))

let loading: Promise<void> | null = null

/** Reads workspaces.json once. A missing or corrupt file reads as an empty
 *  list and is left alone until the user saves a workspace. */
export function loadSavedWorkspaces(): Promise<void> {
  if (!loading) {
    loading = window.api.config
      .readRaw(WORKSPACES_FILE)
      .then((raw: string | null) => parseWorkspaces(raw))
      .catch(() => [] as SavedWorkspace[])
      .then((saved) => useWorkspacesStore.setState({ saved, loaded: true }))
  }
  return loading
}

async function persist(next: SavedWorkspace[]): Promise<boolean> {
  try {
    await window.api.config.writeRaw(WORKSPACES_FILE, serializeWorkspaces(next))
  } catch (err) {
    toastError("Couldn't save workspaces", err)
    return false
  }
  useWorkspacesStore.setState({ saved: next })
  return true
}

const newId = (): string => crypto.randomUUID()

export function useWorkspaces(): {
  saved: SavedWorkspace[]
  active: SavedWorkspace | undefined
  dirty: boolean
  save(): Promise<void>
  saveAs(name: string): Promise<string | null>
  rename(id: string, name: string): Promise<string | null>
  remove(id: string): Promise<void>
  load(id: string): void
  close(): void
} {
  const saved = useWorkspacesStore((s) => s.saved)
  const folders = useUIStore((s) => s.workspaceFolders)
  const activeId = useUIStore((s) => s.activeWorkspaceId)
  useEffect(() => { void loadSavedWorkspaces() }, [])

  const active = activeId ? saved.find((w) => w.id === activeId) : undefined
  const dirty = folders.length > 0 && isWorkspaceDirty(active, folders, isWindows())

  const current = (): { saved: SavedWorkspace[]; folders: string[]; activeId: string | null } => ({
    saved: useWorkspacesStore.getState().saved,
    folders: useUIStore.getState().workspaceFolders,
    activeId: useUIStore.getState().activeWorkspaceId
  })

  const saveAs = async (name: string): Promise<string | null> => {
    await loadSavedWorkspaces()
    const c = current()
    const r = saveWorkspace(c.saved, { name, folders: c.folders }, newId)
    if ('error' in r) return r.error
    if (await persist(r.list)) useUIStore.getState().setWorkspaceFolders(c.folders, r.id)
    return null
  }

  const save = async (): Promise<void> => {
    await loadSavedWorkspaces()
    const c = current()
    const ws = c.activeId ? c.saved.find((w) => w.id === c.activeId) : undefined
    if (!ws) return
    const r = saveWorkspace(c.saved, { id: ws.id, name: ws.name, folders: c.folders }, newId)
    if ('error' in r) { toastError("Couldn't save workspace", r.error); return }
    await persist(r.list)
  }

  const rename = async (id: string, name: string): Promise<string | null> => {
    await loadSavedWorkspaces()
    const r = renameWorkspace(current().saved, id, name)
    if ('error' in r) return r.error
    await persist(r.list)
    return null
  }

  const remove = async (id: string): Promise<void> => {
    await loadSavedWorkspaces()
    const ws = current().saved.find((w) => w.id === id)
    if (!ws) return
    const ok = await window.api.dialog.confirm(
      `Delete workspace ${ws.name}?`,
      'Its folders stay on disk; only the saved workspace is removed.',
      'Delete'
    )
    if (!ok) return
    if (await persist(deleteWorkspace(current().saved, id)) && useUIStore.getState().activeWorkspaceId === id) {
      useUIStore.getState().setWorkspaceFolders(useUIStore.getState().workspaceFolders, null)
    }
  }

  const load = (id: string): void => {
    const ws = useWorkspacesStore.getState().saved.find((w) => w.id === id)
    if (!ws) return
    const ui = useUIStore.getState()
    ui.setExpandedFolders([])
    ui.setWorkspaceFolders(ws.folders, ws.id)
    ui.setShowSidebar(true)
    ui.setSidebarPanel('files')
  }

  const close = (): void => {
    const ui = useUIStore.getState()
    ui.setExpandedFolders([])
    ui.setWorkspaceFolder(null)
  }

  return { saved, active, dirty, save, saveAs, rename, remove, load, close }
}

/** Picks a folder and adds it as another root; toasts when it is already one. */
export async function addFolderToWorkspace(): Promise<void> {
  const dir = await window.api.file.openDirDialog()
  if (!dir) return
  const ui = useUIStore.getState()
  if (!ui.addWorkspaceFolder(dir)) {
    toast('Already in workspace', { kind: 'info' })
    return
  }
  ui.setShowSidebar(true)
  ui.setSidebarPanel('files')
}
