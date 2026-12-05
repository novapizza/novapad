import React, { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { extractByPath, formatAsJsonArray, formatAsPlainText } from '../../utils/jsonTools'
import { CopyButton, ErrorRow, TAB_BAR } from './shared'
import { Icon } from '../nova/Icon'
import { Segmented } from '../nova/Segmented'
import { MessageBox } from '../nova/Feedback'
import { TEXT_FIELD } from '../nova/button-classes'

export function ExtractTab({ content }: { content: string }) {
  const [path, setPath] = useState('')
  const [format, setFormat] = useState<'plain' | 'json'>('plain')

  const { output, count, error } = useMemo(() => {
    if (!content.trim()) return { output: '', count: null as number | null, error: null as string | null }
    if (!path.trim()) return { output: '', count: null, error: null }
    let parsed: unknown
    try {
      parsed = JSON.parse(content)
    } catch {
      return { output: '', count: null, error: 'Invalid JSON' }
    }
    const values = extractByPath(parsed, path)
    if (values.length === 0) return { output: '', count: 0, error: null }
    return {
      output: format === 'plain' ? formatAsPlainText(values) : formatAsJsonArray(values),
      count: values.length,
      error: null,
    }
  }, [content, path, format])

  return (
    <div className="flex flex-col h-full">
      <div className={TAB_BAR}>
        <div className="relative flex-1 min-w-[160px]">
          <Icon icon={Search} size={16} className="absolute left-[7px] top-1/2 -translate-y-1/2 text-fg-tertiary pointer-events-none" />
          <input
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="hits.hits._source.id"
            aria-label="Path"
            spellCheck={false}
            className={`${TEXT_FIELD} w-full pl-[30px] font-mono`}
          />
        </div>
        <Segmented<'plain' | 'json'>
          value={format}
          onChange={setFormat}
          options={[
            { key: 'plain', label: 'Plain' },
            { key: 'json', label: 'JSON' },
          ]}
        />
        {count !== null && (
          <span className="text-[10px] font-medium text-fg-secondary tabular-nums whitespace-nowrap">
            {count === 0 ? 'No values' : `${count.toLocaleString()} ${count === 1 ? 'value' : 'values'}`}
          </span>
        )}
        <CopyButton text={output} />
      </div>
      {error && <ErrorRow title={error} />}
      <div className="flex-1 overflow-auto p-3 select-text">
        {output ? (
          <pre className="font-mono text-[13px] whitespace-pre-wrap leading-relaxed text-fg">{output}</pre>
        ) : count === 0 ? (
          <MessageBox kind="info" title={`Nothing at ${path.trim()}`} />
        ) : (
          <p className="text-xs text-fg-secondary">
            Type a path with dots between keys. A key that isn't at the top is looked for deeper, so <span className="font-mono">_source.id</span> finds the IDs in nested search hits.
          </p>
        )}
      </div>
    </div>
  )
}

export default ExtractTab
