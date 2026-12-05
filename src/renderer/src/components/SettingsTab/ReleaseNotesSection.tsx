import { Fragment, useMemo, useState } from 'react'
import { RELEASE_NOTES, type ReleaseNote } from '../WhatsNewTab/releaseNotes'
import { Group } from '../nova/SettingsRows'
import { FoldCaption, NewDot } from './parts'

/* Settings › Release notes (Nova › Updates and release notes; replaces the
   What's New tab, Jasper 2026-12-05), as Lumia's: each release of the
   current minor line is a fold "Version 1.6.18", the installed one
   "Version 1.6.18 (installed)". Older lines fold into one per line
   ("Version 1.5") behind Show more / Show less. Every fold starts closed on
   each visit, except the installed release's while its notes carry the
   new-things dot. Notes use the Notes rank (11px / 16px). */

interface Fold {
  key: string
  versions: string[]
  notes: ReleaseNote[]
  merged: boolean
}

const lineOf = (v: string) => v.split('.').slice(0, 2).join('.')

export function ReleaseNotesSection({ installed, badged }: {
  installed: string
  /** The installed version while its notes carry the new-things dot (taken
   *  when Settings opened, so its fold stays open for this visit). */
  badged: string | null
}) {
  const folds = useMemo(() => {
    const current = RELEASE_NOTES[0] ? lineOf(RELEASE_NOTES[0].version) : ''
    const out: Fold[] = []
    for (const r of RELEASE_NOTES) {
      const line = lineOf(r.version)
      const last = out[out.length - 1]
      if (line !== current && last?.merged && lineOf(last.key) === line) {
        last.versions.push(r.version)
        last.notes.push(r)
      } else {
        out.push({ key: r.version, versions: [r.version], notes: [r], merged: line !== current })
      }
    }
    return out
  }, [])
  // Folds flipped from their default this visit (nothing is saved).
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set())
  const [showOlder, setShowOlder] = useState(false)
  const toggle = (key: string) => setFlipped((prev) => {
    const next = new Set(prev)
    if (next.has(key)) next.delete(key); else next.add(key)
    return next
  })

  return (
    <div className="space-y-4" data-testid="whatsnew-tab">
      {folds.filter((f) => showOlder || !f.merged).map((f) => {
        const open = (!!badged && f.versions.includes(badged)) !== flipped.has(f.key)
        return (
          <div key={f.key}>
            <FoldCaption open={open} onToggle={() => toggle(f.key)}>
              <span>
                {f.merged ? `Version ${lineOf(f.key)}` : `Version ${f.key}`}
                {f.versions.includes(installed) && ' (installed)'}
              </span>
              {badged && f.versions.includes(badged) && <NewDot />}
            </FoldCaption>
            {open && (
              <Group>
                <div className="py-1.5 text-[11px] leading-4 text-fg-secondary">
                  {f.notes.map((n) => (
                    <Fragment key={n.version}>
                      {f.merged && (
                        <p className="px-3 pt-1.5 pb-0.5 text-[10px] font-medium text-fg-tertiary tabular-nums">
                          Version {n.version}{n.date ? `, released ${n.date}` : ''}
                        </p>
                      )}
                      <div className="px-3 py-1 text-fg">{n.summary}</div>
                      <ul>
                        {n.highlights.map((h) => (
                          <li
                            key={h.title}
                            className="relative pl-7 pr-3 py-1 before:content-[''] before:absolute before:left-[15px] before:top-[11px] before:w-1 before:h-1 before:rounded-full before:border before:border-fg-tertiary"
                          >
                            <span className="font-semibold text-fg">{h.title}:</span> {h.body}
                          </li>
                        ))}
                      </ul>
                    </Fragment>
                  ))}
                </div>
              </Group>
            )}
          </div>
        )
      })}
      {folds.some((f) => f.merged) && (
        <button
          type="button"
          onClick={() => setShowOlder((v) => !v)}
          aria-expanded={showOlder}
          className="block px-1 text-xs font-medium text-fg-secondary hover:text-fg"
        >
          {showOlder ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  )
}
