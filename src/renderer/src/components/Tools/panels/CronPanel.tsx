import React, { useMemo, useState } from 'react'
import {
  CRON_FIELDS,
  describeCron,
  getNextRuns,
  validateCron,
  tokenToFieldState,
  fieldStateToToken,
  type FieldMode,
  type FieldState
} from '../../../lib/tools/cronParser'
import { Segmented } from '../../nova/Segmented'
import { BUTTON, TEXT_FIELD } from '../../nova/button-classes'
import { CopyButton, NumberField, ToolSection, useCopy } from '../shared'

const PRESETS: { label: string; expr: string }[] = [
  { label: 'Every minute', expr: '* * * * *' },
  { label: 'Every 5 minutes', expr: '*/5 * * * *' },
  { label: 'Hourly', expr: '0 * * * *' },
  { label: 'Daily at 00:00', expr: '0 0 * * *' },
  { label: 'Weekdays at 09:00', expr: '0 9 * * 1-5' },
  { label: 'Mondays', expr: '0 0 * * 1' },
  { label: '1st of the month', expr: '0 0 1 * *' }
]

/** A run as Nova writes dates with times: YYYY-MM-DD HH:MM, 24-hour. */
function formatRun(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function splitTokens(expr: string): string[] {
  const parts = expr.trim().split(/\s+/)
  while (parts.length < 5) parts.push('*')
  return parts.slice(0, 5)
}

export function CronPanel(): React.ReactElement {
  const [expr, setExpr] = useState('*/5 * * * *')
  const { copy } = useCopy()

  const tokens = useMemo(() => splitTokens(expr), [expr])
  const error = useMemo(() => validateCron(expr), [expr])
  const description = useMemo(() => (error ? '' : describeCron(expr)), [expr, error])
  const nextRuns = useMemo(() => (error ? [] : getNextRuns(expr, 5)), [expr, error])

  const setFieldToken = (index: number, token: string): void => {
    const next = [...tokens]
    next[index] = token || '*'
    setExpr(next.join(' '))
  }

  return (
    <div className="space-y-4">
      <ToolSection caption="Expression">
        <div className="flex items-center gap-3">
          <input
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            spellCheck={false}
            aria-label="Cron expression"
            className={`${TEXT_FIELD} flex-1 min-w-0 font-mono`}
          />
          <CopyButton value={expr} copy={copy} label="Copy cron expression" toastLabel="Cron expression" />
        </div>
        {error ? <p className="text-xs text-danger-text">{error}</p> : <p className="text-xs text-fg">{description}</p>}
      </ToolSection>

      <ToolSection caption="Presets">
        <div className="flex flex-wrap gap-3">
          {PRESETS.map((p) => (
            <button key={p.expr} type="button" onClick={() => setExpr(p.expr)} className={BUTTON}>
              {p.label}
            </button>
          ))}
        </div>
      </ToolSection>

      <ToolSection caption="Fields">
        <div className="rounded-lg bg-toolbar border border-line divide-y divide-line-subtle">
          {CRON_FIELDS.map((field, i) => (
            <CronFieldRow key={field.label} field={field} token={tokens[i]} onChange={(t) => setFieldToken(i, t)} />
          ))}
        </div>
      </ToolSection>

      <ToolSection caption="Next runs">
        {nextRuns.length === 0 ? (
          <p className="text-xs font-medium text-fg-secondary">No upcoming runs</p>
        ) : (
          <ul className="space-y-1">
            {nextRuns.map((d, i) => (
              <li key={i} className="text-[11px] font-medium text-fg tabular-nums">
                {formatRun(d)}
              </li>
            ))}
          </ul>
        )}
      </ToolSection>
    </div>
  )
}

const MODES: { id: FieldMode; label: string }[] = [
  { id: 'every', label: 'Every' },
  { id: 'specific', label: 'Specific' },
  { id: 'range', label: 'Range' },
  { id: 'interval', label: 'Interval' }
]

function CronFieldRow({
  field,
  token,
  onChange
}: {
  field: (typeof CRON_FIELDS)[number]
  token: string
  onChange: (token: string) => void
}): React.ReactElement {
  const state = tokenToFieldState(token, field)

  const update = (patch: Partial<FieldState>): void => {
    const nextState: FieldState = { ...state, ...patch }
    onChange(fieldStateToToken(nextState, field))
  }

  return (
    <div className="min-h-[50px] px-3 py-2.5 flex flex-wrap items-center gap-3">
      <span className="w-24 shrink-0 text-[11px] font-semibold text-fg">{field.label}</span>
      <Segmented
        value={state.mode}
        onChange={(mode: FieldMode) => {
          if (mode === 'every') onChange('*')
          else if (mode === 'interval') onChange(`*/${state.interval || 1}`)
          else if (mode === 'range') onChange(`${field.min}-${field.max}`)
          else onChange(String(field.min))
        }}
        options={MODES.map((m) => ({ key: m.id, label: m.label }))}
      />

      {state.mode === 'interval' && (
        <label className="flex items-center gap-2 text-xs font-medium text-fg-secondary">
          Every
          <NumberField
            min={1}
            max={field.max}
            value={state.interval}
            label={`${field.label} interval`}
            onChange={(n) => update({ interval: Math.max(1, n || 1) })}
          />
        </label>
      )}

      {state.mode === 'range' && (
        <div className="flex items-center gap-2 text-xs font-medium text-fg-secondary">
          <NumberField min={field.min} max={field.max} value={state.rangeStart} label={`${field.label} from`} onChange={(n) => update({ rangeStart: n })} />
          to
          <NumberField min={field.min} max={field.max} value={state.rangeEnd} label={`${field.label} to`} onChange={(n) => update({ rangeEnd: n })} />
        </div>
      )}

      {state.mode === 'specific' && (
        <input
          value={state.specific.join(',')}
          onChange={(e) => {
            const nums = e.target.value
              .split(',')
              .map((s) => parseInt(s.trim(), 10))
              .filter((n) => !isNaN(n))
            update({ specific: nums })
          }}
          aria-label={`${field.label} values`}
          placeholder={`${field.min}-${field.max}, comma separated`}
          className={`${TEXT_FIELD} flex-1 min-w-[120px] font-mono`}
        />
      )}

      <code className="ml-auto font-mono text-[10px] text-fg-secondary">{token}</code>
    </div>
  )
}
