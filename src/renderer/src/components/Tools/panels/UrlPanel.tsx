import React, { useMemo, useState } from 'react'
import {
  encodeComponent,
  decodeComponent,
  encodeFullUrl,
  decodeFullUrl,
  parseQueryString
} from '../../../lib/tools/urlEncoder'
import { CopyButton, OutputBlock, SegGroup, ToolSection, ToolTextarea, useCopy } from '../shared'

type Tab = 'component' | 'full' | 'query'
type Dir = 'encode' | 'decode'

export function UrlPanel(): React.ReactElement {
  const [tab, setTab] = useState<Tab>('component')
  const [dir, setDir] = useState<Dir>('encode')
  const [input, setInput] = useState('')
  const { copy } = useCopy()

  const output = useMemo(() => {
    if (tab === 'component') return dir === 'encode' ? encodeComponent(input) : decodeComponent(input)
    if (tab === 'full') return dir === 'encode' ? encodeFullUrl(input) : decodeFullUrl(input)
    return ''
  }, [tab, dir, input])

  const params = useMemo(() => (tab === 'query' ? parseQueryString(input) : []), [tab, input])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <ToolSection caption="Mode">
          <SegGroup
            options={[
              { id: 'component', label: 'Component', desc: 'encodeURIComponent' },
              { id: 'full', label: 'Full URL', desc: 'encodeURI' },
              { id: 'query', label: 'Query string', desc: 'Parameters' }
            ]}
            value={tab}
            onChange={setTab}
          />
        </ToolSection>

        {tab !== 'query' && (
          <ToolSection caption="Direction">
            <SegGroup
              options={[
                { id: 'encode', label: 'Encode' },
                { id: 'decode', label: 'Decode' }
              ]}
              value={dir}
              onChange={setDir}
            />
          </ToolSection>
        )}
      </div>

      <ToolSection caption="Input">
        <ToolTextarea
          rows={4}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={tab === 'query' ? 'https://example.com/?a=1&b=hello%20world' : 'Type or paste text'}
        />
      </ToolSection>

      {tab !== 'query' ? (
        <ToolSection caption="Output" right={<CopyButton value={output} copy={copy} label="Copy output" toastLabel="Output" />}>
          <OutputBlock value={output} />
        </ToolSection>
      ) : (
        <ToolSection caption={`Parameters (${params.length})`}>
          {params.length === 0 ? (
            <p className="text-xs font-medium text-fg-secondary">No parameters yet</p>
          ) : (
            <div className="rounded-lg bg-toolbar border border-line">
              <div className="h-7 px-3 grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-6 items-center border-b border-line text-[10px] font-medium text-fg-secondary">
                <span>Key</span>
                <span>Decoded value</span>
              </div>
              <div className="divide-y divide-line-subtle">
                {params.map((p, i) => (
                  <div key={i} className="min-h-7 px-3 py-1.5 grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-6 text-[11px] font-mono text-fg">
                    <span className="break-all">{p.decodedKey}</span>
                    <span className="break-all">{p.decodedValue}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ToolSection>
      )}
    </div>
  )
}
