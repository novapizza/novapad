import React, { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, FolderOpen, Terminal } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { useConfigStore } from '../../store/configStore'
import { useFileOps } from '../../hooks/useFileOps'
import { fuzzyFilter } from '../../utils/fuzzyFilter'
import { availableCommands, recentCommandIds, runCommand } from '../../commands/registry'
import type { CommandDef } from '../../commands/types'
import { Icon } from '../nova/Icon'
import { BUTTON } from '../nova/button-classes'
import { EmptyState, Wait } from '../nova/Feedback'
import { SearchField } from '../QuickPick/SearchField'
import { KeyCaps, bindingKeys } from './KeyCaps'
import { rootLabels } from '../../utils/workspaces'
import { isWindows } from '../../utils/platform'

/**
 * One overlay, two modes. A leading `>` searches commands; anything else
 * searches files in the open workspace, the behaviour the old
 * `QuickOpenPalette` provided, carried over unchanged (BR-011).
 *
 * `Mod+Shift+P` opens command mode, `Mod+E` file mode, and editing the `>`
 * switches between them live without closing the overlay.
 *
 * Look (design/STYLEGUIDE.md › Command palette), as NovaGitX's
 * CommandPalette: Nova's dialog box near the top over the scrim, the search
 * field, then 28px menu rows under captions; the row under the pointer or
 * the arrow keys is elevated-hover with fg text, its key as key caps.
 */

interface FileEntry {
  path: string
  name: string
}

const MAX_RESULTS = 50
const COMMAND_PREFIX = '>'

const norm = (p: string): string => p.replace(/\\/g, '/')
const folderName = (p: string): string => norm(p).replace(/\/+$/, '').split('/').pop() || p
/** Matches file:list-files-recursive's own cap; across roots it caps the total. */
const MAX_FILES = 20000

/** `fuzzyFilter` scores `{ name, path }`; commands adapt rather than widening it. */
interface CommandSearchItem {
  name: string
  path: string
  cmd: CommandDef
}

const toSearchItem = (c: CommandDef): CommandSearchItem => ({
  name: c.label,
  // Section and keywords ride along in `path`, which scores below a name hit,
  // so a label match outranks a section/keyword match for free.
  path: `${c.section} ${c.label} ${c.keywords ?? ''}`,
  cmd: c
})

/** Text with the fuzzy-matched characters in fg semibold (not the accent:
 *  accent means selected). */
function Highlighted({ text, ranges }: { text: string; ranges: number[] }): React.ReactElement {
  if (!ranges.length) return <>{text}</>
  const hit = new Set(ranges)
  return (
    <>
      {Array.from(text).map((ch, i) =>
        hit.has(i) ? (
          <span key={i} className="text-fg font-semibold">
            {ch}
          </span>
        ) : (
          <React.Fragment key={i}>{ch}</React.Fragment>
        )
      )}
    </>
  )
}

/** A group caption: Caption rank in fg-tertiary, as tall as a row. */
const CAPTION = 'h-7 px-2.5 flex items-center text-xs font-medium text-fg-tertiary'

export function CommandPalette(): React.ReactElement | null {
  const mode0 = useUIStore((s) => s.commandPaletteMode)
  const setCommandPalette = useUIStore((s) => s.setCommandPalette)
  const workspaceFolder = useUIStore((s) => s.workspaceFolder)
  const workspaceFolders = useUIStore((s) => s.workspaceFolders)
  const rootsKey = workspaceFolders.join('\n')
  const overrides = useConfigStore((s) => s.shortcuts)
  const { openFiles } = useFileOps()

  const [allFiles, setAllFiles] = useState<FileEntry[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const [loading, setLoading] = useState(false)
  const [truncated, setTruncated] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const open = mode0 !== null
  const mode = query.startsWith(COMMAND_PREFIX) ? 'commands' : 'files'
  const term = mode === 'commands' ? query.slice(COMMAND_PREFIX.length) : query

  // Seed the query from the mode it was opened in, so `Mod+Shift+P` lands in
  // command mode and `Mod+E` in file mode.
  useEffect(() => {
    if (!mode0) return
    setQuery(mode0 === 'commands' ? COMMAND_PREFIX : '')
    setSelected(0)
  }, [mode0])

  // Snapshot the available commands when the palette opens, not per keystroke:
  // `when` predicates read stores, and the modal overlay holds focus, so the
  // underlying state can't change while it's up.
  const commandItems = useMemo(
    () => (open ? availableCommands().map(toSearchItem) : []),
    [open]
  )

  // Load the file list each time the palette opens (the roots may have changed):
  // every workspace root in parallel, concatenated in root order.
  useEffect(() => {
    if (!open) return
    setTruncated(false)
    if (workspaceFolders.length === 0) {
      setAllFiles([])
      return
    }
    let cancelled = false
    setLoading(true)
    Promise.all(
      workspaceFolders.map((root) =>
        window.api.file.listFilesRecursive(root).catch(() => ({ files: [] as FileEntry[], truncated: false }))
      )
    )
      .then((results) => {
        if (cancelled) return
        // Nested roots list the same file twice: keep the first.
        const seen = new Set<string>()
        const files = results.flatMap((r) => r.files).filter((f) => {
          const key = isWindows() ? norm(f.path).toLowerCase() : norm(f.path)
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
        setAllFiles(files.slice(0, MAX_FILES))
        setTruncated(files.length > MAX_FILES || results.some((r) => r.truncated))
      })
      .catch(() => {
        if (!cancelled) setAllFiles([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, rootsKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // Focus the input when opened.
  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  type CommandMatch = { item: CommandSearchItem; score: number; matchRanges: number[] }

  /** Captioned groups in display order. Empty query: most-recently-run first
   *  ("Recent"), then everything else in declaration order under its
   *  section. A typed query ranks purely by fuzzy score (US-015), so its
   *  results stay in one group. */
  const commandGroups = useMemo((): { caption: string; matches: CommandMatch[] }[] => {
    if (mode !== 'commands') return []
    if (!term.trim()) {
      const recent = recentCommandIds()
      const recentSet = new Set(recent)
      const mru = recent
        .map((id) => commandItems.find((i) => i.cmd.id === id))
        .filter((i): i is CommandSearchItem => !!i)
      const rest = commandItems.filter((i) => !recentSet.has(i.cmd.id))
      const shown = [...mru, ...rest].slice(0, MAX_RESULTS)
      const groups: { caption: string; matches: CommandMatch[] }[] = []
      shown.forEach((item, i) => {
        const caption = i < mru.length ? 'Recent' : item.cmd.section
        const last = groups[groups.length - 1]
        const match = { item, score: 0, matchRanges: [] as number[] }
        if (last && last.caption === caption) last.matches.push(match)
        else groups.push({ caption, matches: [match] })
      })
      return groups
    }
    const ranked = fuzzyFilter(term, commandItems, MAX_RESULTS)
    return ranked.length ? [{ caption: 'Commands', matches: ranked }] : []
  }, [mode, term, commandItems])

  /** The commands in display order, for the arrow keys and Enter. */
  const commandResults = useMemo(() => commandGroups.flatMap((g) => g.matches), [commandGroups])

  const fileResults = useMemo(
    () => (mode === 'files' ? fuzzyFilter(term, allFiles, MAX_RESULTS) : []),
    [mode, term, allFiles]
  )

  const resultCount = mode === 'commands' ? commandResults.length : fileResults.length

  // Keep the selection in range as results change.
  useEffect(() => {
    setSelected((s) => (resultCount === 0 ? 0 : Math.min(s, resultCount - 1)))
  }, [resultCount])

  // Reset the selection when the user switches modes.
  useEffect(() => {
    setSelected(0)
  }, [mode])

  // Scroll the selected row into view.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${selected}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  const close = (): void => setCommandPalette(null)

  const invokeAt = (idx: number): void => {
    if (mode === 'commands') {
      const match = commandResults[idx]
      if (!match) return
      // Close BEFORE running (BR-006): many commands open an overlay of their
      // own, and the palette's teardown spreads CLOSE_TOP_OVERLAYS, so running
      // first would have the palette immediately close what it just opened.
      close()
      runCommand(match.item.cmd.id)
      return
    }
    const match = fileResults[idx]
    if (!match) return
    close()
    void openFiles([match.item.path])
  }

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelected((s) => (resultCount === 0 ? 0 : (s + 1) % resultCount))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelected((s) => (resultCount === 0 ? 0 : (s - 1 + resultCount) % resultCount))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      invokeAt(selected)
    }
  }


  if (!open) return null

  // Each file's folder, relative to its own root; with several roots it
  // starts with that root's label so same-named folders stay apart.
  const multiRoot = workspaceFolders.length > 1
  const labels = rootLabels(workspaceFolders)
  const roots = workspaceFolders.map((r, i) => ({ prefix: norm(r).replace(/\/+$/, '') + '/', label: labels[i] }))
  const relDir = (full: string): string => {
    const n = norm(full)
    let root: { prefix: string; label: string } | undefined
    for (const r of roots) {
      if (n.startsWith(r.prefix) && (!root || r.prefix.length > root.prefix.length)) root = r
    }
    const rel = root ? n.slice(root.prefix.length) : n
    const slash = rel.lastIndexOf('/')
    const dir = slash >= 0 ? rel.slice(0, slash) : ''
    if (!multiRoot || !root) return dir
    return dir ? `${root.label}/${dir}` : root.label
  }
  const scopeName = multiRoot ? 'the workspace' : workspaceFolder ? folderName(workspaceFolder) : ''

  const placeholder = mode === 'commands' ? 'Search commands' : 'Search files, > for commands'

  // A menu row (Nova › Callouts and menus): 28px, Control rank, 16px icon.
  const rowCls = (idx: number): string =>
    'w-full h-7 px-2.5 flex items-center gap-2 rounded-md text-left text-xs font-medium ' +
    (idx === selected ? 'bg-elevated-hover text-fg' : 'text-fg-secondary')

  return (
    <div
      data-testid="command-palette"
      data-mode={mode}
      className="fixed inset-0 z-[60] flex items-start justify-center pt-[12vh] bg-scrim"
      onClick={close}
    >
      <div
        role="dialog"
        aria-label={mode === 'commands' ? 'Commands' : 'Files'}
        className="w-[min(640px,calc(100vw-32px))] max-h-[60vh] flex flex-col gap-3 p-3 rounded-lg bg-elevated border border-line"
        onClick={(e) => e.stopPropagation()}
      >
        <SearchField
          ref={inputRef}
          data-testid="command-palette-input"
          aria-label={placeholder}
          value={query}
          onChange={(next) => {
            setQuery(next)
            inputRef.current?.focus()
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
        />

        <div ref={listRef} data-testid="command-palette-list" className="flex-1 min-h-0 overflow-y-auto">
          {mode === 'commands' ? (
            commandResults.length === 0 ? (
              <p className="py-6 text-center text-xs font-medium text-fg-secondary">No matches</p>
            ) : (
              (() => {
                let idx = 0
                return commandGroups.map((g) => (
                  <div key={g.caption} className="mb-2 last:mb-0">
                    <div className={CAPTION}>{g.caption}</div>
                    {g.matches.map((m) => {
                      const i = idx++
                      const cmd = m.item.cmd
                      return (
                        <button
                          type="button"
                          key={cmd.id}
                          tabIndex={-1}
                          data-idx={i}
                          data-testid="command-palette-command"
                          onClick={() => invokeAt(i)}
                          onMouseMove={() => setSelected(i)}
                          className={rowCls(i)}
                        >
                          <Icon icon={Terminal} size={16} />
                          <span className="truncate">
                            <Highlighted text={cmd.label} ranges={m.matchRanges} />
                          </span>
                          <KeyCaps keys={bindingKeys(cmd.id, overrides)} />
                        </button>
                      )
                    })}
                  </div>
                ))
              })()
            )
          ) : !workspaceFolder ? (
            <EmptyState icon={FolderOpen} label="Open a folder to search its files" />
          ) : loading ? (
            <Wait label="Indexing…" />
          ) : fileResults.length === 0 ? (
            <p className="py-6 text-center text-xs font-medium text-fg-secondary">No matches</p>
          ) : (
            <>
              <div className={CAPTION}>Files</div>
              {fileResults.map((m, idx) => {
                const dir = relDir(m.item.path)
                return (
                  <button
                    type="button"
                    key={m.item.path}
                    tabIndex={-1}
                    data-idx={idx}
                    data-testid="command-palette-file"
                    onClick={() => invokeAt(idx)}
                    onMouseMove={() => setSelected(idx)}
                    className={rowCls(idx)}
                  >
                    <Icon icon={FileText} size={16} />
                    <span className="shrink-0 max-w-[60%] truncate">
                      <Highlighted text={m.item.name} ranges={m.matchRanges} />
                    </span>
                    {dir && <span className="min-w-0 truncate text-[10px] font-medium text-fg-tertiary">{dir}</span>}
                  </button>
                )
              })}
            </>
          )}
        </div>

        {/* Scope line: the folder may have been restored from the last session,
            so always say where results come from and offer a way out. */}
        {mode === 'files' && workspaceFolder && (
          <div data-testid="command-palette-scope" className="shrink-0 flex items-center gap-3">
            <p className="flex-1 min-w-0 truncate text-[10px] font-medium text-fg-secondary" data-tip={workspaceFolders.join('\n')}>
              {truncated
                ? `First ${allFiles.length.toLocaleString()} files in ${scopeName}. Type more to find the rest.`
                : <>In <span className="text-fg">{scopeName}</span></>}
            </p>
            <button
              type="button"
              data-testid="command-palette-change-folder"
              onClick={() => { close(); runCommand('file.openFolder') }}
              className={BUTTON}
            >
              Change folder…
            </button>
            <button
              type="button"
              data-testid="command-palette-close-folder"
              onClick={() => runCommand('file.closeFolder')}
              className={BUTTON}
            >
              {multiRoot ? 'Close workspace' : 'Close folder'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
