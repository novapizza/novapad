import React, { useMemo, useState } from 'react'
import { evaluateCsp, severityLabel, Severity, DIRECTIVE_DESCRIPTIONS, type Finding } from '../../../lib/tools/cspEvaluator'
import { MessageBox } from '../../nova/Feedback'
import { BUTTON } from '../../nova/button-classes'
import { ToolSection, ToolTextarea } from '../shared'

const SAMPLE = "default-src 'self'; script-src 'self' 'unsafe-inline' https://apis.example.com; object-src 'none'"

/** A finding's look by severity: the status pairs (danger for high,
 *  warning for maybe and syntax, the info look for Strict CSP, quiet for the
 *  rest), like a message inside a dialog. */
function severityLook(s: Severity): { fill: string; text: string } {
  if (s <= Severity.HIGH) return { fill: 'bg-danger-subtle', text: 'text-danger-text' }
  if (s <= Severity.HIGH_MAYBE) return { fill: 'bg-warning-subtle', text: 'text-warning-text' }
  if (s <= Severity.STRICT_CSP) return { fill: 'bg-elevated', text: 'text-accent-text' }
  if (s <= Severity.MEDIUM_MAYBE) return { fill: 'bg-warning-subtle', text: 'text-warning-text' }
  return { fill: 'bg-toolbar', text: 'text-fg-secondary' }
}

/** The evaluator's labels in sentence case ("Possible High" → "Possible high"). */
function severityName(s: Severity): string {
  return severityLabel(s).replace(/ (High|Medium)$/, (m) => m.toLowerCase())
}

export function CspPanel(): React.ReactElement {
  const [input, setInput] = useState('')

  const result = useMemo(() => {
    if (!input.trim()) return null
    try {
      return evaluateCsp(input)
    } catch {
      return null
    }
  }, [input])

  const findings: Finding[] = result?.findings ?? []
  const highCount = findings.filter((f) => f.severity <= Severity.HIGH).length
  const directives = result ? Object.entries(result.csp.directives) : []

  return (
    <div className="space-y-4">
      <ToolSection
        caption="Policy"
        right={
          <button type="button" onClick={() => setInput(SAMPLE)} className={BUTTON}>
            Load sample
          </button>
        }
      >
        <ToolTextarea rows={4} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Paste a Content-Security-Policy header value" />
      </ToolSection>

      {result && (
        <>
          <MessageBox
            kind={highCount > 0 ? 'error' : findings.length > 0 ? 'warning' : 'success'}
            title={highCount > 0 ? `${highCount} high-severity issue${highCount !== 1 ? 's' : ''}` : findings.length > 0 ? 'Minor issues' : 'No issues found'}
            detail={findings.length > 0 ? `${findings.length} finding${findings.length !== 1 ? 's' : ''} in all` : undefined}
          />

          {findings.length > 0 && (
            <ToolSection caption="Findings">
              <div className="space-y-2">
                {findings.map((f, i) => {
                  const look = severityLook(f.severity)
                  return (
                    <div key={i} className={`rounded-lg border border-line px-3 py-2 ${look.fill}`}>
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className={`shrink-0 text-[11px] font-semibold ${look.text}`}>{severityName(f.severity)}</span>
                        <code className="shrink-0 font-mono text-[11px] text-fg">{f.directive}</code>
                        {f.value && <code className="truncate font-mono text-[11px] text-fg-secondary">{f.value}</code>}
                      </div>
                      <p className="mt-1 text-xs text-fg">{f.description}</p>
                    </div>
                  )
                })}
              </div>
            </ToolSection>
          )}

          <ToolSection caption="Directives">
            <div className="rounded-lg bg-toolbar border border-line divide-y divide-line-subtle">
              {directives.map(([name, values]) => (
                <div key={name} className="px-3 py-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-6">
                  <div className="min-w-0">
                    <code className="font-mono text-[11px] text-fg">{name}</code>
                    {DIRECTIVE_DESCRIPTIONS[name] && (
                      <p className="mt-1 text-[10px] font-medium text-fg-secondary">{DIRECTIVE_DESCRIPTIONS[name]}</p>
                    )}
                  </div>
                  <code className="font-mono text-[11px] text-fg-secondary break-all">{(values ?? []).join(' ')}</code>
                </div>
              ))}
            </div>
          </ToolSection>
        </>
      )}
    </div>
  )
}
