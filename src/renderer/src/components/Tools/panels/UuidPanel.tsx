import React, { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { generateIds, formatUuidOutput, type UuidType, type UuidOutputFormat } from '../../../lib/tools/uuid'
import { Icon } from '../../nova/Icon'
import { ICON_BUTTON } from '../../nova/button-classes'
import { CopyButton, NumberField, OutputBlock, SegGroup, ToolSection, useCopy } from '../shared'

const TYPE_OPTIONS: { id: UuidType; label: string; desc: string }[] = [
  { id: 'v4', label: 'UUID v4', desc: 'Random' },
  { id: 'v7', label: 'UUID v7', desc: 'Time-ordered' },
  { id: 'v1', label: 'UUID v1', desc: 'Time-based' },
  { id: 'ulid', label: 'ULID', desc: 'Sortable' }
]

const FORMAT_OPTIONS: { id: UuidOutputFormat; label: string }[] = [
  { id: 'lines', label: 'One per line' },
  { id: 'array', label: 'JSON array' },
  { id: 'sql', label: 'SQL IN' },
  { id: 'csv', label: 'CSV' }
]

export function UuidPanel(): React.ReactElement {
  const [type, setType] = useState<UuidType>('v4')
  const [count, setCount] = useState(10)
  const [format, setFormat] = useState<UuidOutputFormat>('lines')
  const [ids, setIds] = useState<string[]>([])
  const { copy } = useCopy()

  const generate = (): void => setIds(generateIds(type, count))
  // Regenerate whenever the type or count changes.
  useEffect(generate, [type, count]) // eslint-disable-line react-hooks/exhaustive-deps

  const output = formatUuidOutput(ids, format)

  return (
    <div className="space-y-4">
      <ToolSection caption="Type">
        <SegGroup options={TYPE_OPTIONS} value={type} onChange={setType} />
      </ToolSection>

      <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <ToolSection caption="Count">
          <NumberField
            min={1}
            max={1000}
            value={count}
            label="Count"
            onChange={(n) => setCount(Math.min(Math.max(n || 1, 1), 1000))}
          />
        </ToolSection>

        <ToolSection caption="Format">
          <SegGroup options={FORMAT_OPTIONS} value={format} onChange={setFormat} />
        </ToolSection>
      </div>

      <ToolSection
        caption={`Output (${ids.length})`}
        right={
          <>
            <button type="button" onClick={generate} className={ICON_BUTTON} data-tip="Regenerate" aria-label="Regenerate">
              <Icon icon={RefreshCw} size={16} />
            </button>
            <CopyButton value={output} copy={copy} label="Copy IDs" toastLabel="IDs" />
          </>
        }
      >
        <OutputBlock value={output} rows={12} />
      </ToolSection>
    </div>
  )
}
