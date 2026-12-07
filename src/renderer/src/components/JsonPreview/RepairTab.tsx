import React, { useMemo } from 'react'
import { jsonrepair } from 'jsonrepair'
import { CopyButton, ErrorRow, HighlightedJsonOutput, TAB_BAR } from './shared'

export function RepairTab({ content }: { content: string }) {
  const { output, error } = useMemo(() => {
    if (!content.trim()) return { output: '', error: null as string | null }
    try {
      const fixed = jsonrepair(content)
      const parsed = JSON.parse(fixed)
      return { output: JSON.stringify(parsed, null, 2), error: null }
    } catch (e) {
      return { output: '', error: e instanceof Error ? e.message : 'Unknown error' }
    }
  }, [content])

  return (
    <div className="flex flex-col h-full">
      <div className={TAB_BAR}>
        <span className="min-w-0 text-xs text-fg-secondary">
          Fixes trailing commas, single quotes, unquoted keys and missing commas
        </span>
        <div className="ml-auto">
          <CopyButton text={output} />
        </div>
      </div>
      {error && <ErrorRow title="Couldn't repair JSON" detail={error} />}
      <div className="flex-1 overflow-auto p-3">
        <HighlightedJsonOutput value={output} />
      </div>
    </div>
  )
}

export default RepairTab
