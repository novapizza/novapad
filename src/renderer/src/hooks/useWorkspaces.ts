import { useEffect } from 'react'
import { create } from 'zustand'
import { useUIStore } from '../store/uiStore'
import { toast, toastError } from '../lib/toast'
import { isWindows } from '../utils/platform'
import {
  WORKSPACES_FILE,
  deleteWorkspace,
  isWorkspaceDirty,
  needsBackup,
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
/** The file's text when parsing it would lose data: copied to .bak before the first write. */
let pendingBackup: string | null = null
/** The file exists but couldn't be read: never write over it. */
let unreadable = false

/** Reads workspaces.json once. A missing file reads as an empty list. A file
 *  that parses with losses is kept as workspaces.json.bak before the first
 *  save; one that exists but can't be read is never written over. */
export function loadSavedWorkspaces(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      let raw: string | null = null
      try {
        raw = await window.api.config.readRaw(WORKSPACES_FILE)
      } catch {
        raw = null
      }
      if (raw === null) {
        // readRaw also answers null when the read fails: tell that from "no file".
        try {
          const dir: string = await window.api.config.getDir()
          const st = await window.api.file.stat(`${dir}/${WORKSPACES_FILE}`)
          unreadable = !!st?.exists
        } catch {
          unreadable = false
        }
      }
      if (needsBackup(raw)) pendingBackup = raw
      useWorkspacesStore.setState({ saved: parseWorkspaces(raw), loaded: true })
    })()
  }
  return loading
}

/** One write at a time, in order, so overlapping changes can't overwrite each other. */
let writeQueue: Promise<unknown> = Promise.resolve()

/** Writes the list; resolves to an error message, or null once saved. */
function persist(next: () => SavedWorkspace[] | null): Promise<string | null> {
  const run = async (): Promise<string | null> => {
    await loadSavedWorkspaces()
    if (unreadable) {
      const msg = "Couldn't read workspaces.json, so it was left as it is"
      toastError("Couldn't save workspaces", msg)
      return msg
    }
    const list = next()
    if (!list) return null
    try {
      if (pendingBackup !== null) {
        await window.api.config.writeRaw(`${WORKSPACES_FILE}.bak`, pendingBackup)
        pendingBackup = null
      }
      await window.api.config.writeRaw(WORKSPACES_FILE, serializeWorkspaces(list))
    } catch (err) {
      toastError("Couldn't save workspaces", err)
      return "Couldn't save workspaces"
    }
    useWorkspacesStore.setState({ saved: list })
    return null
  }
  const p = writeQueue.then(run, run)
  writeQueue = p
  return p
}

const newId = (): string => crypto.randomUUID()

export function useWorkspaces(): {
  saved: SavedWorkspace[]
  active: SavedWorkspace | undefined
  dirty: boolean
  save(): Promise<string | null>
  saveAs(name: string): Promise<string | null>
  rename(id: string, name: string): Promise<string | null>
  remove(id: string): Promise<void>
  load(id: string): void
  close(): void
} {
  const saved = useWorkspacesStore((s) => s.saved)
  const loaded = useWorkspacesStore((s) => s.loaded)
  const folders = useUIStore((s) => s.workspaceFolders)
  const activeId = useUIStore((s) => s.activeWorkspaceId)
  useEffect(() => { void loadSavedWorkspaces() }, [])

  const active = activeId ? saved.find((w) => w.id === activeId) : undefined
  // Until the file is read there is nothing to compare against.
  const dirty = loaded && folders.length > 0 && isWorkspaceDirty(active, folders, isWindows())

  const uiFolders = (): string[] => useUIStore.getState().workspaceFolders

  const saveAs = async (name: string): Promise<string | null> => {
    let error: string | null = null
    let id: string | null = null
    const folders = uiFolders()
    const failed = await persist(() => {
      const r = saveWorkspace(useWorkspacesStore.getState().saved, { name, folders }, newId)
      if ('error' in r) { error = r.error; return null }
      id = r.id
      return r.list
    })
    if (error || failed) return error ?? failed
    if (id) useUIStore.getState().setWorkspaceFolders(folders, id)
    return null
  }

  const save = async (): Promise<string | null> => {
    let error: string | null = null
    const failed = await persist(() => {
      const list = useWorkspacesStore.getState().saved
      const activeId = useUIStore.getState().activeWorkspaceId
      const ws = activeId ? list.find((w) => w.id === activeId) : undefined
      if (!ws) return null
      const r = saveWorkspace(list, { id: ws.id, name: ws.name, folders: uiFolders() }, newId)
      if ('error' in r) { error = r.error; return null }
      return r.list
    })
    if (error) toastError("Couldn't save workspace", error)
    return error ?? failed
  }

  const rename = async (id: string, name: string): Promise<string | null> => {
    let error: string | null = null
    const failed = await persist(() => {
      const r = renameWorkspace(useWorkspacesStore.getState().saved, id, name)
      if ('error' in r) { error = r.error; return null }
      return r.list
    })
    return error ?? failed
  }

  const remove = async (id: string): Promise<void> => {
    await loadSavedWorkspaces()
    const ws = useWorkspacesStore.getState().saved.find((w) => w.id === id)
    if (!ws) return
    const ok = await window.api.dialog.confirm(
      `Delete workspace ${ws.name}?`,
      'Its folders stay on disk; only the saved workspace is removed.',
      'Delete'
    )
    if (!ok) return
    const failed = await persist(() => deleteWorkspace(useWorkspacesStore.getState().saved, id))
    if (!failed && useUIStore.getState().activeWorkspaceId === id) {
      useUIStore.getState().setWorkspaceFolders(uiFolders(), null)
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
