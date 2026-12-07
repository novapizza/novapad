import React, { useEffect, useMemo, useState } from 'react'
import { useUIStore } from '../../../store/uiStore'
import { HASH_ALGOS, hashFromFiles, type HashAlgo } from '../../../lib/tools/hashActions'
import { FileText } from 'lucide-react'
import { EmptyState } from '../../nova/Feedback'
import { BUTTON, TEXT_FIELD } from '../../nova/button-classes'
import { CopyButton, OutputField, SegGroup, ToolSection, ToolTextarea, useCopy } from '../shared'

type Mode = 'text' | 'files'
interface FileResult {
  path: string
  name: string
  size: number
  hex: string | null
  error: string | null
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function HashPanel(): React.ReactElement {
  const toolArgs = useUIStore((s) => s.toolArgs)
  const presetAlgo = (toolArgs?.algo as HashAlgo) ?? 'sha256'
  const presetMode = (toolArgs?.mode as Mode) ?? 'text'
  const presetFiles = (toolArgs?.files as FileResult[] | undefined) ?? []

  const [algo, setAlgo] = useState<HashAlgo>(presetAlgo)
  const [mode, setMode] = useState<Mode>(presetMode)
  const [input, setInput] = useState('')
  const [digests, setDigests] = useState<Record<string, string>>({})
  const { copy } = useCopy()

  // Re-sync when the panel is (re)opened from a menu verb with new args.
  useEffect(() => {
    setAlgo(presetAlgo)
    setMode(presetMode)
  }, [toolArgs]) // eslint-disable-line react-hooks/exhaustive-deps

  // Hash the text for all four algorithms whenever the input changes.
  useEffect(() => {
    let cancelled = false
    if (mode !== 'text') return
    if (!input) {
      setDigests({})
      return
    }
    void Promise.all(HASH_ALGOS.map((a) => window.api.tools.hash(a.id, input).then((r) => [a.id, r.hex ?? ''] as const))).then(
      (pairs) => {
        if (!cancelled) setDigests(Object.fromEntries(pairs))
      }
    )
    return () => {
      cancelled = true
    }
  }, [input, mode])

  // File results only ever arrive via the menu verb / "Choose files…" (both
  // re-open the tool with fresh toolArgs), so they come straight from args.
  const files = presetFiles
  const selectedDigest = digests[algo] ?? ''
  const allText = useMemo(
    () => HASH_ALGOS.map((a) => `${a.label}: ${digests[a.id] ?? ''}`).join('\n'),
    [digests]
  )

  return (
    <div className="space-y-4">
      <ToolSection caption="Algorithm">
        <SegGroup options={HASH_ALGOS} value={algo} onChange={setAlgo} />
      </ToolSection>

      <ToolSection caption="Source">
        <div className="flex items-center gap-3">
          <SegGroup
            options={[
              { id: 'text' as Mode, label: 'Text' },
              { id: 'files' as Mode, label: 'Files' }
            ]}
            value={mode}
            onChange={setMode}
          />
          {mode === 'files' && (
            <button type="button" onClick={() => void hashFromFiles(algo)} className={BUTTON}>
              Choose files…
            </button>
          )}
        </div>
      </ToolSection>

      {mode === 'text' ? (
        <>
          <ToolSection caption="Text">
            <ToolTextarea rows={4} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Type or paste text to hash" />
          </ToolSection>
          <ToolSection caption={HASH_ALGOS.find((a) => a.id === algo)?.label ?? 'Hash'}>
            <div className="flex items-center gap-3">
              <input
                readOnly
                value={selectedDigest}
                aria-label="Hash"
                onFocus={(e) => e.currentTarget.select()}
                placeholder="Hash shows here"
                className={`${TEXT_FIELD} flex-1 min-w-0 font-mono`}
              />
              <CopyButton value={selectedDigest} copy={copy} label="Copy hash" toastLabel="Hash" />
            </div>
          </ToolSection>
          <ToolSection caption="All algorithms" right={<CopyButton value={allText} copy={copy} label="Copy all hashes" toastLabel="Hashes" />}>
            <div className="space-y-2">
              {HASH_ALGOS.map((a) => (
                <OutputField key={a.id} label={a.label} value={digests[a.id] ?? ''} copy={copy} />
              ))}
            </div>
          </ToolSection>
        </>
      ) : (
        <ToolSection caption={`Files (${files.length})`}>
          {files.length === 0 ? (
            <EmptyState icon={FileText} label="No files yet" />
          ) : (
            <div className="space-y-2">
              {files.map((f) => (
                <div key={f.path} className="rounded-lg bg-toolbar border border-line px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-[11px] font-semibold text-fg" data-tip={f.path}>
                      {f.name}
                    </span>
                    <span className="shrink-0 text-[10px] font-medium text-fg-secondary tabular-nums">{formatSize(f.size)}</span>
                  </div>
                  {f.error ? (
                    <p className="text-xs text-danger-text break-words">{f.error}</p>
                  ) : (
                    <div className="flex items-center gap-3">
                      <input
                        readOnly
                        value={f.hex ?? ''}
                        aria-label={`Hash of ${f.name}`}
                        onFocus={(e) => e.currentTarget.select()}
                        className={`${TEXT_FIELD} flex-1 min-w-0 font-mono`}
                      />
                      <CopyButton value={f.hex ?? ''} copy={copy} label={`Copy hash of ${f.name}`} toastLabel="Hash" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </ToolSection>
      )}
    </div>
  )
}
