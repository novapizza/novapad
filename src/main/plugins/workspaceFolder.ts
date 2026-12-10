/**
 * The file browser's folder as main knows it (NOT-020 › finding 3). The
 * renderer owns the value and pushes every change on
 * `workspace:folder-changed`; plugins read it with `api.workspace.getFolder()`
 * and follow it with `api.workspace.onDidChangeFolder()`. Listeners are kept
 * per plugin so disabling a plugin drops them.
 */

type FolderListener = (folder: string | null) => void

export class WorkspaceFolder {
  private folder: string | null = null
  private listeners = new Map<string, Set<FolderListener>>()

  get(): string | null {
    return this.folder
  }

  /** A renderer push: a non-empty path, or null for "no folder open". Anything else is ignored. */
  set(value: unknown): void {
    if (value !== null && (typeof value !== 'string' || value === '')) return
    this.folder = value
    for (const [owner, set] of this.listeners) {
      for (const cb of set) {
        try {
          cb(value)
        } catch (err) {
          console.error(`[WorkspaceFolder] listener of ${owner} failed:`, err)
        }
      }
    }
  }

  onDidChange(owner: string, cb: FolderListener): () => void {
    let set = this.listeners.get(owner)
    if (!set) {
      set = new Set()
      this.listeners.set(owner, set)
    }
    set.add(cb)
    return () => {
      this.listeners.get(owner)?.delete(cb)
    }
  }

  removeOwner(owner: string): void {
    this.listeners.delete(owner)
  }
}
