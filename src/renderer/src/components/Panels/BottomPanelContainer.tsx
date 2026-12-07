import React from 'react'
import { useUIStore, BottomPanelId } from '../../store/uiStore'
import { useSearchStore } from '../../store/searchStore'
import { PanelHeader } from '../nova/PanelHeader'
import { Segmented } from '../nova/Segmented'
import { FindResultsPanel } from './FindResults/FindResultsPanel'

interface PanelDef {
  id: BottomPanelId
  label: string
  /** A count or status after the title, at the Meta rank. */
  meta?: string
  component: React.ReactNode
}

/** "12 matches for “foo” in 3 files"; a long query is cut so the line fits
 *  the header. While searching, the progress. */
function useFindResultsMeta(): string | undefined {
  const findResults = useSearchStore((s) => s.findResults)
  const isSearching = useSearchStore((s) => s.isSearching)
  const searchProgress = useSearchStore((s) => s.searchProgress)
  if (isSearching) {
    return searchProgress && searchProgress.scanned > 0
      ? `Scanning ${searchProgress.scanned.toLocaleString('en-US')} files…`
      : 'Collecting files…'
  }
  if (!findResults) return undefined
  const q = findResults.query.length > 40 ? `${findResults.query.slice(0, 40)}…` : findResults.query
  const hits = findResults.totalHits
  const files = findResults.files.length
  return `${hits.toLocaleString('en-US')} ${hits === 1 ? 'match' : 'matches'} for “${q}” in ${files.toLocaleString('en-US')} ${files === 1 ? 'file' : 'files'}`
}

/**
 * The bottom panel (design/STYLEGUIDE.md › Bottom panel): bg-toolbar, a
 * 53px PanelHeader with the panel's name at the Section rank, its count at
 * the Meta rank and a bare close button. More than one panel would add a
 * Segmented to pick between them.
 */
export function BottomPanelContainer() {
  const { activeBottomPanel, setActiveBottomPanel, setShowBottomPanel } = useUIStore()
  const findMeta = useFindResultsMeta()

  const panels: PanelDef[] = [
    { id: 'findResults', label: 'Find results', meta: findMeta, component: <FindResultsPanel /> },
  ]

  const active = panels.find((p) => p.id === activeBottomPanel) ?? panels[0]

  return (
    <div className="flex flex-col h-full overflow-hidden bg-toolbar" data-testid="bottom-panel">
      <PanelHeader title={active.label} meta={active.meta} onClose={() => setShowBottomPanel(false)}>
        {panels.length > 1 && (
          <Segmented
            value={active.id}
            onChange={setActiveBottomPanel}
            options={panels.map((p) => ({ key: p.id, label: p.label }))}
          />
        )}
      </PanelHeader>
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {active.component}
      </div>
    </div>
  )
}
