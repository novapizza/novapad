import React, { useEffect, useMemo, useState } from 'react'
import { epochToDate, dateToEpoch, getCurrentTimestamps } from '../../../lib/tools/epochConverter'
import { Select } from '../../nova/SettingsRows'
import { CopyButton, OutputBlock, SegGroup, ToolSection, ToolTextarea, useCopy } from '../shared'

type Mode = 'epochToDate' | 'dateToEpoch'

function listTimeZones(): string[] {
  try {
    // Intl.supportedValuesOf is available in modern Chromium (Electron renderer).
    const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf
    if (fn) return fn('timeZone')
  } catch {
    /* fall through */
  }
  return ['UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo', 'Asia/Ho_Chi_Minh']
}

export function EpochPanel(): React.ReactElement {
  const [mode, setMode] = useState<Mode>('epochToDate')
  const [input, setInput] = useState('')
  const [tz, setTz] = useState<string>(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    } catch {
      return 'UTC'
    }
  })
  const [now, setNow] = useState(getCurrentTimestamps())
  const { copy } = useCopy()

  // Refresh the "current time" block every second while the panel is mounted.
  useEffect(() => {
    const t = setInterval(() => setNow(getCurrentTimestamps()), 1000)
    return () => clearInterval(t)
  }, [])

  const zones = useMemo(listTimeZones, [])
  const output = mode === 'epochToDate' ? epochToDate(input, tz) : dateToEpoch(input)

  return (
    <div className="space-y-4">
      <ToolSection caption="Current time" right={<CopyButton value={now} copy={copy} label="Copy current time" toastLabel="Timestamps" />}>
        <OutputBlock value={now} rows={3} label="Current time" />
      </ToolSection>

      <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <ToolSection caption="Direction">
          <SegGroup
            options={[
              { id: 'epochToDate', label: 'Epoch to date' },
              { id: 'dateToEpoch', label: 'Date to epoch' }
            ]}
            value={mode}
            onChange={setMode}
          />
        </ToolSection>

        {mode === 'epochToDate' && (
          <ToolSection caption="Time zone">
            <Select value={tz} onChange={setTz} options={zones.map((z) => ({ value: z, label: z }))} label="Time zone" className="w-64" />
          </ToolSection>
        )}
      </div>

      <ToolSection caption="Input">
        <ToolTextarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={mode === 'epochToDate' ? '1700000000 (seconds or milliseconds)' : '2024-01-31T12:00:00Z or Jan 31 2024'}
        />
      </ToolSection>

      <ToolSection caption="Output" right={<CopyButton value={output} copy={copy} label="Copy output" toastLabel="Output" />}>
        <OutputBlock value={output} />
      </ToolSection>
    </div>
  )
}
