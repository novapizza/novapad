import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  ChevronRight, ChevronDown, FolderOpen, Folder, FileText, RefreshCw, ChevronsDownUp,
  Pencil, Copy, FolderSearch, FilePlus, FolderPlus, Trash2, X, FolderX,
} from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '../ui/context-menu'
import { useUIStore } from '../../store/uiStore'
import { useEditorStore } from '../../store/editorStore'
import { useFileOps } from '../../hooks/useFileOps'
import { cn } from '../../lib/utils'
import { fileManagerName, isWindows } from '../../utils/platform'
import { ownerRoot, rootLabels, samePath as samePathCi } from '../../utils/workspaces'
import { addFolderToWorkspace, useWorkspaces } from '../../hooks/useWorkspaces'
import { WorkspaceMenu } from './WorkspaceMenu'
import { sortTreeEntries } from '../../utils/sortTreeEntries'
import { Icon } from '../nova/Icon'
import { PanelHeader } from '../nova/PanelHeader'
import { EmptyState } from '../nova/Feedback'
import { ACCENT_BUTTON, BARE_ICON_BUTTON, BARE_ROW_BUTTON, BUTTON, TEXT_FIELD } from '../nova/button-classes'
import { useKeyTip } from '../editor/TopBar'

interface TreeNode {
  name: string
  path: string
  isDir: boolean
  children?: TreeNode[]
}

const norm = (p: string): string => p.replace(/\\/g, '/')

function parentDir(p: string): string {
  const normalized = p.replace(/\\/g, '/')
  return normalized.substring(0, normalized.lastIndexOf('/')) || normalized
}

function joinPath(dir: string, name: string): string {
  const normalized = dir.replace(/\\/g, '/')
  return normalized.endsWith('/') ? normalized + name : normalized + '/' + name
}

async function loadChildren(dirPath: string): Promise<TreeNode[]> {
  const entries = await window.api.file.listDir(dirPath)
  return sortTreeEntries(entries)
    .map((e) => ({ name: e.name, path: e.path, isDir: e.isDir }))
}

/** A workspace root's children; throws when the folder is gone (listDir
 *  alone returns [] for a missing folder, which would read as empty). */
async function loadRoot(root: string): Promise<TreeNode[]> {
  const st = await window.api.file.stat(root)
  if (!st?.exists || !st.isDir) throw new Error('Folder not found')
  return loadChildren(root)
}

function updateNodeChildren(nodes: TreeNode[], targetPath: string, children: TreeNode[]): TreeNode[] {
  return nodes.map((n) => {
    if (n.path === targetPath) return { ...n, children }
    if (n.children) return { ...n, children: updateNodeChildren(n.children, targetPath, children) }
    return n
  })
}

/** Inline editing state + commit/cancel callbacks, threaded through the tree. */
interface EditApi {
  /** Path of the node whose label is currently an editable rename input. */
  renamingPath: string | null
  /** Pending new entry: which directory and whether file or folder. */
  creating: { dir: string; kind: 'file' | 'folder' } | null
  commitRename: (node: TreeNode, name: string) => void
  commitCreate: (name: string) => void
  cancelEdit: () => void
}

/** Row indent: the row's own 10px (px-2.5), then 16px per level (copied
 *  from NovaGitX's sidebar). */
const indent = (depth: number): number => 10 + depth * 16

/** A tree row (design/STYLEGUIDE.md › Sidebar, Nova › Dense lists): 28px,
 *  a 14px chevron slot, a 16px icon, the name at the List rank. Under the
 *  pointer toolbar-hover; the file open in the editor bg-accent
 *  text-on-accent (a list of places). */
const ROW = 'w-full h-7 pr-2.5 flex items-center gap-1.5 rounded-md text-left text-[11px] font-medium'
const ROW_REST = 'text-fg-secondary hover:bg-toolbar-hover hover:text-fg'
const ROW_CURRENT = 'bg-accent text-on-accent'

const sameNormPath = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a.replace(/\\/g, '/') === b.replace(/\\/g, '/')

/**
 * VSCode-style inline name editor used for Rename and New file/folder.
 * Electron has no working window.prompt(), so we edit in place instead.
 * Nova's text field, on a 32px row.
 */
function InlineEditInput({
  depth,
  isDir,
  initialValue,
  selectBasename,
  onCommit,
  onCancel,
}: {
  depth: number
  isDir: boolean
  initialValue: string
  selectBasename: boolean
  onCommit: (value: string) => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const focusField = (): void => {
      el.focus()
      // Select the basename (minus extension) for file renames, like VSCode.
      const dot = initialValue.lastIndexOf('.')
      if (selectBasename && dot > 0) el.setSelectionRange(0, dot)
      else el.select()
    }
    focusField()
    // Picked from the context menu, the field mounts while the menu still
    // holds focus; take it once the menu has closed.
    const id = requestAnimationFrame(() => {
      if (el.isConnected && document.activeElement !== el) focusField()
    })
    return () => cancelAnimationFrame(id)
  }, [initialValue, selectBasename])

  return (
    <div className="w-full h-8 flex items-center gap-1.5 text-fg-secondary" style={{ paddingLeft: indent(depth) }}>
      <span className="shrink-0 w-3.5" />
      <Icon icon={isDir ? Folder : FileText} size={16} />
      <input
        ref={ref}
        data-testid="inline-edit-input"
        defaultValue={initialValue}
        spellCheck={false}
        autoComplete="off"
        aria-label={isDir ? 'Folder name' : 'File name'}
        className={cn(TEXT_FIELD, 'flex-1 min-w-0')}
        onClick={(e) => e.stopPropagation()}
        onBlur={() => onCancel()}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') {
            e.preventDefault()
            onCommit(ref.current?.value ?? '')
          } else if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
        }}
      />
    </div>
  )
}

interface TreeNodeRowProps {
  node: TreeNode
  depth: number
  expanded: Set<string>
  edit: EditApi
  /** The file open in the editor, marked as the current place. */
  activePath: string | null
  onToggle: (node: TreeNode) => void
  onOpen: (node: TreeNode) => void
  handleNewFile: (node: TreeNode) => void
  handleNewFolder: (node: TreeNode) => void
  handleRename: (node: TreeNode) => void
  handleDelete: (node: TreeNode) => void
  handleCopyPath: (node: TreeNode) => void
  handleReveal: (node: TreeNode) => void
}

function TreeNodeRow(props: TreeNodeRowProps) {
  const { node, depth, expanded, edit, activePath, onToggle, onOpen, handleNewFile, handleNewFolder, handleRename, handleDelete, handleCopyPath, handleReveal } = props
  const isRenaming = edit.renamingPath === node.path
  const isOpen = node.isDir && expanded.has(node.path)
  const isCurrent = !node.isDir && sameNormPath(node.path, activePath)
  const showCreateRow = isOpen && edit.creating?.dir === node.path
  // New file / New folder open a name field: the menu mustn't hand focus
  // back to this row when it closes, or the field loses it at once.
  const keepFocusOnClose = useRef(false)
  return (
    <>
      {isRenaming ? (
        <InlineEditInput
          depth={depth}
          isDir={node.isDir}
          initialValue={node.name}
          selectBasename={!node.isDir}
          onCommit={(v) => edit.commitRename(node, v)}
          onCancel={edit.cancelEdit}
        />
      ) : (
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <button
              type="button"
              className={cn(ROW, isCurrent ? ROW_CURRENT : ROW_REST)}
              style={{ paddingLeft: indent(depth) }}
              onClick={() => (node.isDir ? onToggle(node) : onOpen(node))}
              aria-expanded={node.isDir ? isOpen : undefined}
              aria-current={isCurrent ? 'page' : undefined}
            >
              <span className="shrink-0 w-3.5 flex justify-center">
                {node.isDir && <Icon icon={isOpen ? ChevronDown : ChevronRight} size={14} />}
              </span>
              <Icon icon={node.isDir ? (isOpen ? FolderOpen : Folder) : FileText} size={16} />
              <span className="truncate">{node.name}</span>
            </button>
          </ContextMenuTrigger>
          <ContextMenuContent
            onCloseAutoFocus={(e) => {
              if (keepFocusOnClose.current) e.preventDefault()
              keepFocusOnClose.current = false
            }}
          >
            {!node.isDir && (
              <>
                <ContextMenuItem icon={FileText} onSelect={() => onOpen(node)}>Open</ContextMenuItem>
                <ContextMenuSeparator />
              </>
            )}
            <ContextMenuItem icon={Pencil} onSelect={() => handleRename(node)}>Rename</ContextMenuItem>
            <ContextMenuItem icon={Copy} onSelect={() => handleCopyPath(node)}>Copy path</ContextMenuItem>
            <ContextMenuItem icon={FolderSearch} onSelect={() => handleReveal(node)}>
              Reveal in {fileManagerName()}
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem icon={FilePlus} onSelect={() => { keepFocusOnClose.current = true; handleNewFile(node) }}>New file…</ContextMenuItem>
            <ContextMenuItem icon={FolderPlus} onSelect={() => { keepFocusOnClose.current = true; handleNewFolder(node) }}>New folder…</ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem icon={Trash2} danger onSelect={() => handleDelete(node)}>Delete</ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      )}
      {isOpen && (
        <>
          {showCreateRow && (
            <InlineEditInput
              depth={depth + 1}
              isDir={edit.creating!.kind === 'folder'}
              initialValue=""
              selectBasename={false}
              onCommit={(v) => edit.commitCreate(v)}
              onCancel={edit.cancelEdit}
            />
          )}
          {node.children?.map((child) => (
            <TreeNodeRow key={child.path} {...props} node={child} depth={depth + 1} />
          ))}
        </>
      )}
    </>
  )
}

/** Per root: its tree, or null when the folder couldn't be read. */
type Trees = Record<string, TreeNode[] | null>

/**
 * One root's tree with its expanded folders (restored from a saved session,
 * or open before a refresh) loaded back in. Throws when the root is gone.
 * `isCancelled` stops early when a newer load has started.
 */
async function buildRootTree(
  root: string,
  roots: string[],
  expandedPaths: string[],
  ci: boolean,
  isCancelled: () => boolean = () => false
): Promise<TreeNode[] | undefined> {
  const toExpand = expandedPaths
    .filter((p) => ownerRoot(roots, p, ci) === root && !samePathCi(p, root, ci))
    // Shallow → deep so each parent is in the tree before we merge its child.
    .sort((a, b) => norm(a).split('/').length - norm(b).split('/').length)
  let nodes = await loadRoot(root)
  if (isCancelled()) return undefined
  for (const p of toExpand) {
    try {
      const children = await loadChildren(p)
      if (isCancelled()) return undefined
      nodes = updateNodeChildren(nodes, p, children)
    } catch {
      // Folder may have been deleted/renamed since: skip it.
    }
  }
  return nodes
}

/** The File browser (design/STYLEGUIDE.md › Sidebar): its header carries the
 *  workspace switcher, Add folder and Open folder; each workspace root is a
 *  caption row (collapse, refresh, remove) over its own tree. */
export function FileBrowserPanel({ onClose }: { onClose: () => void }) {
  const { workspaceFolders, setWorkspaceFolder, removeWorkspaceFolder, setSidebarPanel, expandedFolders, setExpandedFolders, folderRevision } = useUIStore()
  const { openFiles, updateRenamedBuffer } = useFileOps()
  const { saved, load } = useWorkspaces()
  const activePath = useEditorStore((s) => s.buffers.find((b) => b.id === s.activeId)?.filePath ?? null)
  const openFolderTip = useKeyTip('Open folder', 'file.openFolder')
  const addFolderTip = useKeyTip('Add folder to workspace', 'file.addFolderToWorkspace')
  const ci = isWindows()
  const [trees, setTrees] = useState<Trees>({})
  // Roots folded away in this panel (not persisted).
  const [collapsedRoots, setCollapsedRoots] = useState<Set<string>>(new Set())
  // expandedFolders lives in uiStore so it can be persisted across sessions.
  const expanded = useMemo(() => new Set(expandedFolders), [expandedFolders])
  // Inline editing state (Electron has no working window.prompt()).
  const [renamingPath, setRenamingPath] = useState<string | null>(null)
  const [creating, setCreating] = useState<{ dir: string; kind: 'file' | 'folder' } | null>(null)
  const labels = useMemo(() => rootLabels(workspaceFolders), [workspaceFolders])
  const rootsKey = workspaceFolders.join('\n')

  const isRoot = useCallback(
    (p: string): boolean => workspaceFolders.some((r) => samePathCi(r, p, ci)),
    [workspaceFolders, ci]
  )

  /** Applies `children` under `dir` in whichever tree holds it. */
  const mergeChildren = useCallback((dir: string, children: TreeNode[]) => {
    setTrees((prev) => {
      const next: Trees = {}
      for (const [root, nodes] of Object.entries(prev)) next[root] = nodes ? updateNodeChildren(nodes, dir, children) : nodes
      return next
    })
  }, [])

  // Load every root when the roots or their files change, rebuilding each tree
  // so previously-expanded folders (restored from a saved session) are
  // re-loaded and shown expanded. Reads expandedFolders via getState() so this
  // effect only re-runs when the roots or their files change, not on toggles.
  useEffect(() => {
    if (workspaceFolders.length === 0) { setTrees({}); return }
    let cancelled = false
    const all = useUIStore.getState().expandedFolders
    ;(async () => {
      const next: Trees = {}
      for (const root of workspaceFolders) {
        try {
          const nodes = await buildRootTree(root, workspaceFolders, all, ci, () => cancelled)
          if (nodes === undefined) return
          next[root] = nodes
        } catch {
          // Gone or unreadable since it was added: shown as "Folder not found".
          next[root] = null
        }
      }
      if (!cancelled) setTrees(next)
    })()
    return () => { cancelled = true }
  }, [rootsKey, folderRevision]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggle = useCallback(async (node: TreeNode) => {
    const next = new Set(useUIStore.getState().expandedFolders)
    if (next.has(node.path)) {
      next.delete(node.path)
    } else {
      next.add(node.path)
      if (!node.children) {
        const children = await loadChildren(node.path)
        mergeChildren(node.path, children)
      }
    }
    setExpandedFolders(Array.from(next))
  }, [setExpandedFolders, mergeChildren])

  const handleOpen = useCallback((node: TreeNode) => {
    openFiles([node.path])
  }, [openFiles])

  // Rebuilds the root with its expanded folders, so they don't show open and empty.
  const reloadRoot = useCallback(async (root: string) => {
    const { workspaceFolders: roots, expandedFolders: open } = useUIStore.getState()
    let nodes: TreeNode[] | null
    try {
      nodes = (await buildRootTree(root, roots, open, ci)) ?? null
    } catch {
      nodes = null
    }
    setTrees((prev) => ({ ...prev, [root]: nodes }))
  }, [ci])

  const refreshParent = useCallback(async (nodePath: string) => {
    const dir = isRoot(nodePath) ? nodePath : parentDir(nodePath)
    if (!dir) return
    const root = workspaceFolders.find((r) => samePathCi(r, dir, ci))
    if (root) { await reloadRoot(root); return }
    mergeChildren(dir, await loadChildren(dir))
  }, [isRoot, workspaceFolders, ci, reloadRoot, mergeChildren])

  // Start an inline "new entry" input inside `node`'s directory: expand the
  // target dir (loading its children if needed) so the input row is visible.
  const startCreate = useCallback(async (node: TreeNode, kind: 'file' | 'folder') => {
    const dir = node.isDir ? node.path : parentDir(node.path)
    setRenamingPath(null)
    if (!isRoot(dir)) {
      const current = useUIStore.getState().expandedFolders
      if (!current.includes(dir)) setExpandedFolders([...current, dir])
      mergeChildren(dir, await loadChildren(dir))
    }
    setCreating({ dir, kind })
  }, [isRoot, setExpandedFolders, mergeChildren])

  const handleNewFile = useCallback((node: TreeNode) => { void startCreate(node, 'file') }, [startCreate])
  const handleNewFolder = useCallback((node: TreeNode) => { void startCreate(node, 'folder') }, [startCreate])
  const handleRename = useCallback((node: TreeNode) => { setCreating(null); setRenamingPath(node.path) }, [])

  const cancelEdit = useCallback(() => { setRenamingPath(null); setCreating(null) }, [])

  const commitRename = useCallback(async (node: TreeNode, newName: string) => {
    setRenamingPath(null)
    const trimmed = newName.trim()
    if (!trimmed || trimmed === node.name) return
    const newPath = joinPath(parentDir(node.path), trimmed)
    const result = await window.api.file.rename(node.path, newPath)
    if (result.error) { void window.api.dialog.alert(`Couldn't rename ${node.name}`, result.error); return }
    // Keep any open tab pointing at the renamed file in sync.
    if (!node.isDir) updateRenamedBuffer(node.path, newPath)
    await refreshParent(node.path)
  }, [refreshParent, updateRenamedBuffer])

  const commitCreate = useCallback(async (name: string) => {
    const pending = creating
    setCreating(null)
    if (!pending) return
    const trimmed = name.trim()
    if (!trimmed) return
    const fp = joinPath(pending.dir, trimmed)
    const result = pending.kind === 'file'
      ? await window.api.file.create(fp)
      : await window.api.file.mkdir(fp)
    if (result.error) {
      void window.api.dialog.alert(`Couldn't create ${trimmed}`, result.error)
      return
    }
    await refreshParent(fp)
    if (pending.kind === 'file') openFiles([fp])
  }, [creating, refreshParent, openFiles])

  const handleDelete = useCallback(async (node: TreeNode) => {
    // file:delete removes for good (no Trash), so the dialog says so.
    const ok = await window.api.dialog.confirm(
      `Delete ${node.name}?`,
      node.isDir
        ? "This deletes the folder and everything in it for good. You can't undo it."
        : "This deletes the file for good. You can't undo it.",
      'Delete'
    )
    if (!ok) return
    const result = await window.api.file.delete(node.path)
    if (result.error) { void window.api.dialog.alert(`Couldn't delete ${node.name}`, result.error); return }
    await refreshParent(node.path)
  }, [refreshParent])

  const handleCopyPath = useCallback((node: TreeNode) => {
    navigator.clipboard.writeText(node.path)
  }, [])

  const handleReveal = useCallback((node: TreeNode) => {
    window.api.file.reveal(node.path)
  }, [])

  const handleOpenFolder = async () => {
    const result = await window.api.file.openDirDialog()
    if (!result) return
    // Opening a fresh folder: drop any expanded paths from the previous roots.
    setExpandedFolders([])
    setWorkspaceFolder(result)
    setSidebarPanel('files')
  }

  const collapseRootFolders = useCallback((root: string) => {
    const roots = useUIStore.getState().workspaceFolders
    setExpandedFolders(useUIStore.getState().expandedFolders.filter((p) => ownerRoot(roots, p, ci) !== root))
  }, [setExpandedFolders, ci])

  const toggleRoot = useCallback((root: string) => {
    setCollapsedRoots((prev) => {
      const next = new Set(prev)
      if (next.has(root)) next.delete(root)
      else next.add(root)
      return next
    })
  }, [])

  const edit: EditApi = { renamingPath, creating, commitRename, commitCreate, cancelEdit }

  if (workspaceFolders.length === 0) {
    return (
      <div className="flex flex-col h-full overflow-hidden">
        <PanelHeader title="File browser" onClose={onClose} />
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 p-2.5">
          <EmptyState icon={FolderOpen} label="No folder open" className="py-0" />
          <button type="button" className={ACCENT_BUTTON} onClick={handleOpenFolder}>
            Open folder…
          </button>
          {saved.length > 0 && (
            <div className="w-full max-w-[240px] flex flex-col gap-0.5" data-testid="load-workspace-list">
              <p className="px-2.5 pt-2 pb-1 text-[10px] font-semibold text-fg-tertiary">Load workspace</p>
              {saved.map((w) => (
                <button key={w.id} type="button" className={cn(ROW, ROW_REST, 'pl-2.5')} onClick={() => load(w.id)}>
                  <Icon icon={FolderOpen} size={16} />
                  <span className="truncate">{w.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  const multi = workspaceFolders.length > 1

  return (
    <div className="flex flex-col h-full overflow-hidden relative">
      <PanelHeader title="File browser" onClose={onClose}>
        <WorkspaceMenu />
        <button type="button" className={BARE_ICON_BUTTON} onClick={() => void addFolderToWorkspace()} data-tip={addFolderTip} aria-label="Add folder to workspace">
          <Icon icon={FolderPlus} size={16} />
        </button>
        <button type="button" className={BARE_ICON_BUTTON} onClick={handleOpenFolder} data-tip={openFolderTip} aria-label="Open folder">
          <Icon icon={FolderOpen} size={16} />
        </button>
      </PanelHeader>
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-2.5 pb-2.5 pt-2.5">
        {workspaceFolders.map((root, i) => {
          const nodes = trees[root]
          const folded = collapsedRoots.has(root)
          const hasExpanded = expandedFolders.some((p) => ownerRoot(workspaceFolders, p, ci) === root)
          return (
            <div key={root} data-testid="workspace-root" data-root={root}>
              {/* The root's name: a caption row at the Item rank over its
                  tree, the group row of Nova › Dense lists. */}
              <div className="h-7 pr-1 flex items-center gap-1.5 text-[11px] font-semibold text-fg">
                <button
                  type="button"
                  className="flex-1 min-w-0 h-7 pl-2.5 flex items-center gap-1.5 text-left"
                  onClick={() => toggleRoot(root)}
                  aria-expanded={!folded}
                  data-tip={root}
                >
                  <Icon icon={folded ? ChevronRight : ChevronDown} size={14} className="text-fg-secondary shrink-0" />
                  <span className="min-w-0 truncate" data-testid="workspace-root-label">{labels[i]}</span>
                </button>
                {/* The root's own actions sit on its row, so the header keeps
                    room for its title at the default sidebar width. */}
                <button type="button" className={BARE_ROW_BUTTON} onClick={() => collapseRootFolders(root)} disabled={!hasExpanded} data-tip="Collapse" aria-label="Collapse all folders">
                  <Icon icon={ChevronsDownUp} size={14} />
                </button>
                <button type="button" className={BARE_ROW_BUTTON} onClick={() => void reloadRoot(root)} data-tip="Refresh" aria-label="Refresh">
                  <Icon icon={RefreshCw} size={14} />
                </button>
                {multi && (
                  <button type="button" className={BARE_ROW_BUTTON} onClick={() => removeWorkspaceFolder(root)} data-tip="Remove from workspace" aria-label={`Remove ${labels[i]} from workspace`}>
                    <Icon icon={X} size={14} />
                  </button>
                )}
              </div>
              {!folded && (
                nodes === null ? (
                  <div className="flex flex-col items-center gap-2 pb-2" data-testid="workspace-root-missing">
                    <EmptyState icon={FolderX} label="Folder not found" className="py-2" />
                    <button type="button" className={BUTTON} onClick={() => removeWorkspaceFolder(root)}>
                      Remove from workspace
                    </button>
                  </div>
                ) : (
                  <>
                    {/* New file/folder created directly at the root. */}
                    {creating && samePathCi(creating.dir, root, ci) && (
                      <InlineEditInput
                        depth={0}
                        isDir={creating.kind === 'folder'}
                        initialValue=""
                        selectBasename={false}
                        onCommit={commitCreate}
                        onCancel={cancelEdit}
                      />
                    )}
                    {nodes && nodes.length === 0 && !(creating && samePathCi(creating.dir, root, ci)) ? (
                      <EmptyState icon={Folder} label="Empty folder" />
                    ) : (
                      (nodes ?? []).map((node) => (
                        <TreeNodeRow
                          key={node.path}
                          node={node}
                          depth={0}
                          expanded={expanded}
                          edit={edit}
                          activePath={activePath}
                          onToggle={handleToggle}
                          onOpen={handleOpen}
                          handleNewFile={handleNewFile}
                          handleNewFolder={handleNewFolder}
                          handleRename={handleRename}
                          handleDelete={handleDelete}
                          handleCopyPath={handleCopyPath}
                          handleReveal={handleReveal}
                        />
                      ))
                    )}
                  </>
                )
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
