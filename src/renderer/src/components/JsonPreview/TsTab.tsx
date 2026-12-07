import React, { useMemo, useState } from 'react'
import { highlightTs, jsonToTs, type NamingConvention } from '../../utils/jsonTools'
import { Code2 } from 'lucide-react'
import { CopyButton, ErrorRow, TAB_BAR } from './shared'
import { Segmented } from '../nova/Segmented'
import { EmptyState } from '../nova/Feedback'

export function TsTab({ content }: { content: string }) {
  const [naming, setNaming] = useState<NamingConvention>('camel')
  const { output, error } = useMemo(() => {
    if (!content.trim()) return { output: '', error: null as string | null }
    try {
      return { output: jsonToTs(content, naming), error: null }
    } catch (e) {
      return { output: '', error: e instanceof Error ? e.message : 'Parse error' }
    }
  }, [content, naming])

  const html = useMemo(() => highlightTs(output), [output])

  return (
    <div className="flex flex-col h-full">
      <div className={TAB_BAR}>
        <Segmented<NamingConvention>
          value={naming}
          onChange={setNaming}
          options={[
            { key: 'standard', label: 'As is' },
            { key: 'camel', label: 'camelCase' },
            { key: 'snake', label: 'snake_case' },
          ]}
        />
        <div className="ml-auto">
          <CopyButton text={output} />
        </div>
      </div>
      {error && <ErrorRow title="Invalid JSON" detail={error} />}
      <div className="flex-1 overflow-auto p-3 select-text">
        {output ? (
          <pre
            className="font-mono text-[13px] whitespace-pre-wrap leading-relaxed text-fg"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          error ? null : <EmptyState icon={Code2} label="No interfaces yet" className="h-full" />
        )}
      </div>
    </div>
  )
}

export default TsTab
