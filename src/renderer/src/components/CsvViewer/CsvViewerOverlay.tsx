import { useCallback, useEffect, useRef } from 'react'
import TableLens, { type TableWriter } from './TableLens'
import { useUIStore } from '../../store/uiStore'
import { isWindows } from '../../utils/platform'
import { PanelHeader } from '../nova/PanelHeader'

interface CsvViewerOverlayProps {
  csvText: string
  fileName: string
}

export function CsvViewerOverlay({ csvText, fileName }: CsvViewerOverlayProps): JSX.Element {
  const closeCsvViewer = useUIStore((s) => s.closeCsvViewer)
  const addToast = useUIStore((s) => s.addToast)

  const unsavedRef = useRef<TableWriter | null>(null)

  const close = useCallback(async (): Promise<void> => {
    if (
      unsavedRef.current &&
      !(await window.api.dialog.confirm('Close the table without saving?', 'Your edits to the table will be lost.', 'Close without saving'))
    ) return
    closeCsvViewer()
  }, [closeCsvViewer])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      // Inside the table, Escape is the table's own (cancel edit / deselect cell)
      if (e.key === 'Escape' && !(e.target as HTMLElement | null)?.closest?.('[data-own-shortcuts]')) void close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [close])

  // Plugin data has no tab behind it, so Save always asks where to write the file
  const saveTable = async (_saveAs: boolean, table: TableWriter): Promise<void> => {
    const warning = table.saveWarning()
    if (warning && !(await window.api.dialog.confirm(`Save ${fileName || 'the table'}?`, warning, 'Save'))) return
    const ext = /\.(tsv|tab)$/i.test(fileName) ? 'tsv' : 'csv'
    const res = await window.api.file.saveDialog(fileName || `table.${ext}`, ext)
    if (res.canceled || !res.filePath) return
    const { text, markSaved } = await table.serialize(isWindows() ? '\r\n' : '\n')
    const result = await window.api.file.write(res.filePath, text, 'UTF-8', isWindows() ? 'CRLF' : 'LF')
    const name = res.filePath.split(/[\\/]/).pop()
    if (result.error) {
      addToast(`Couldn't save ${name}`, 'error', { detail: result.error })
      return
    }
    markSaved()
    addToast(`Saved ${name}`, 'success')
  }

  // A page under the top bar and above the bottom bar, like the full-screen
  // preview (design/STYLEGUIDE.md › Previews); an in-page layer, under 50.
  return (
    <div className="fixed inset-x-0 top-[53px] bottom-[15px] z-40 flex flex-col bg-content">
      <PanelHeader title={fileName || 'Table'} onClose={() => void close()} closeLabel="Close table" />
      <div className="flex-1 min-h-0 overflow-hidden">
        <TableLens
          initialCsvText={csvText}
          initialFileName={fileName}
          onSave={saveTable}
          onUnsavedChange={(table) => { unsavedRef.current = table }}
        />
      </div>
    </div>
  )
}
