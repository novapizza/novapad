import { useEffect, useRef, useState } from 'react'
import { Group } from '../nova/SettingsRows'
import { Icon } from '../nova/Icon'
import { BUTTON, TEXT_FIELD } from '../nova/button-classes'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { applyVscodeTheme, importVscodeTheme, mapVscodeTheme } from '../../lib/importVscodeTheme'
import { useConfigStore } from '../../store/configStore'
import { useWindowPicks } from '../../lib/themePicks'
import { synFor } from '../../utils/themes'
import { DEFAULTS } from '../../lib/theme-colors'
import { PresetCard } from './ThemeMock'
import type { OpenVsxExtension, OpenVsxThemes } from '../../types/electron-api'

/* Settings › Editor colours (VS Code theme) › More themes: import a .json,
   or search
   open-vsx.org's theme extensions (most downloaded first), open one to
   preview its colour themes as cards, pick a card to use it, the same as
   an import. Main downloads and checks the extension (main/openVsx.ts);
   nothing from it is installed or run. No remote images are shown. */

const SEARCH_DELAY_MS = 350

type Opened = { ext: OpenVsxExtension; state: 'loading' } | { ext: OpenVsxExtension; state: 'error'; error: string } |
  { ext: OpenVsxExtension; state: 'ready'; data: OpenVsxThemes }

const downloads = (n: number): string =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(n)

function ThemesOf({ data }: { data: OpenVsxThemes }) {
  const picks = useWindowPicks()
  const current = useConfigStore((s) => s.vscodeColours)
  const cards = data.themes.flatMap((t) => {
    const mapped = mapVscodeTheme(t.theme)
    return mapped ? [{ label: t.label, theme: t.theme, ...mapped }] : []
  })
  if (cards.length === 0) {
    return <p className="text-[10px] text-fg-secondary">None of its themes has colours NovaPad can use.</p>
  }
  return (
    <div className="grid grid-cols-3 gap-2" data-testid="openvsx-themes">
      {cards.map((c, i) => (
        <PresetCard
          key={`${c.label}-${i}`}
          name={`${c.label} · ${c.mode}`}
          selected={current[c.mode].preset === 'novapad' && current[c.mode].name === c.colours.name}
          syn={synFor(c.mode, c.colours, picks[c.mode])}
          styles={c.colours.styles}
          background={c.colours.overrides.background}
          foreground={DEFAULTS[c.mode].fg}
          onPick={() => applyVscodeTheme(c.theme, 'Using')}
        />
      ))}
    </div>
  )
}

export function OpenVsxBrowser() {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<OpenVsxExtension[]>([])
  const [total, setTotal] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [opened, setOpened] = useState<Opened | null>(null)
  const searchId = useRef(0)

  const search = async (q: string, offset: number): Promise<void> => {
    const id = ++searchId.current
    setBusy(true)
    setError(null)
    const res = await window.api.theme.searchOpenVsx(q, offset)
    if (id !== searchId.current) return // a newer search took over
    setBusy(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setTotal(res.value.total)
    setItems((prev) => (offset === 0 ? res.value.items : [...prev, ...res.value.items]))
  }

  useEffect(() => {
    const t = setTimeout(() => void search(query, 0), query ? SEARCH_DELAY_MS : 0)
    return () => clearTimeout(t)
  }, [query])

  const open = async (ext: OpenVsxExtension): Promise<void> => {
    if (opened?.ext === ext && opened.state !== 'error') {
      setOpened(null)
      return
    }
    setOpened({ ext, state: 'loading' })
    const res = await window.api.theme.openVsxThemes(ext.namespace, ext.name)
    setOpened((cur) => {
      if (cur?.ext !== ext) return cur // another one was opened meanwhile
      return res.ok ? { ext, state: 'ready', data: res.value } : { ext, state: 'error', error: res.error }
    })
  }

  const status = error
    ? <p className="px-3 py-2 text-[10px] text-danger-text" role="alert">{error}</p>
    : busy && items.length === 0
      ? <p className="px-3 py-2 text-[10px] text-fg-secondary">Searching…</p>
      : items.length === 0
        ? <p className="px-3 py-2 text-[10px] text-fg-secondary">No themes found.</p>
        : null

  return (
    <Group>
      <div className="px-3 py-2.5 space-y-2" data-testid="openvsx-browser">
        <div>
          <p className="text-[11px] font-semibold text-fg">More themes</p>
          <p className="mt-1 text-[10px] font-medium text-fg-secondary">
            From open-vsx.org, most downloaded first, or a .json file. A theme you pick becomes the theme for its mode.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="search"
            className={`${TEXT_FIELD} flex-1 min-w-0`}
            placeholder="Search Open VSX…"
            aria-label="Search Open VSX themes"
            value={query}
            maxLength={100}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className={`${BUTTON} shrink-0`} data-testid="import-vscode-theme" onClick={() => void importVscodeTheme()}>
            Import .json…
          </button>
        </div>
        <div className="max-h-72 overflow-y-auto rounded-md border border-line">
          {status}
          <ul className="divide-y divide-line-subtle" aria-label="Open VSX themes">
            {items.map((ext) => {
              const isOpen = opened?.ext === ext
              return (
                <li key={`${ext.namespace}.${ext.name}`}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    title={ext.description || undefined}
                    className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-elevated-hover"
                    onClick={() => void open(ext)}
                  >
                    <Icon icon={isOpen ? ChevronDown : ChevronRight} size={12} className="shrink-0 text-fg-secondary" />
                    <span className="min-w-0 flex-1 truncate">
                      <span className="text-[11px] font-medium text-fg">{ext.displayName}</span>
                      <span className="ml-1.5 text-[10px] text-fg-secondary">{ext.namespace}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-fg-secondary tabular-nums">{downloads(ext.downloads)}</span>
                  </button>
                  {isOpen && (
                    <div className="px-2.5 pb-2.5 pt-0.5">
                      {opened.state === 'loading' && <p className="text-[10px] text-fg-secondary">Downloading…</p>}
                      {opened.state === 'error' && <p className="text-[10px] text-danger-text" role="alert">{opened.error}</p>}
                      {opened.state === 'ready' && <ThemesOf data={opened.data} />}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          {items.length > 0 && items.length < total && (
            <button
              type="button"
              disabled={busy}
              className="w-full px-2.5 py-1.5 text-[10px] font-medium text-fg-secondary hover:text-fg hover:bg-elevated-hover border-t border-line-subtle"
              onClick={() => void search(query, items.length)}
            >
              {busy ? 'Loading…' : 'Load more'}
            </button>
          )}
        </div>
      </div>
    </Group>
  )
}
