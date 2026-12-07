import React, { useEffect, useMemo, useState } from 'react'
import * as monaco from 'monaco-editor'
import { Database } from 'lucide-react'
import { editorRegistry } from '../../utils/editorRegistry'
import { detectDialect, analyzePlan } from '../../lib/plan/ExecutionPlanRouter'
import type { SupportedDialect } from '../../lib/plan/IExecutionPlanAnalyzer'
import type { PlanSummary, RedFlag } from '../../lib/plan/types'
import { PlanTreeRenderer } from './PlanTreeRenderer'
import { usePreviewFullscreen, PreviewHeader } from '../preview/previewFullscreen'
import { EmptyState, MessageBox } from '../nova/Feedback'

const DIALECT_NAME: Record<SupportedDialect, string> = {
  sqlserver: 'SQL Server',
  mysql: 'MySQL',
  postgresql: 'PostgreSQL',
}

const plural = (n: number, one: string, many: string): string => `${n.toLocaleString()} ${n === 1 ? one : many}`

/** Counts at the Meta rank: nodes and cost in fg-secondary, red flags in
 *  danger-text, missing indexes in warning-text. */
function Counts({ nodes, cost, flags, missing }: { nodes: number; cost: number; flags: number; missing?: number }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-medium text-fg-secondary tabular-nums">
      <span>{plural(nodes, 'node', 'nodes')}</span>
      <span>Cost {cost.toFixed(2)}</span>
      {flags > 0 && <span className="text-danger-text">{plural(flags, 'red flag', 'red flags')}</span>}
      {missing != null && missing > 0 && <span className="text-warning-text">{plural(missing, 'missing index', 'missing indexes')}</span>}
    </p>
  )
}

/** Red flags as messages of their kind (Nova › Dialogs › Messages inside):
 *  high an error, medium a warning, low info. */
function Flags({ flags }: { flags: RedFlag[] }) {
  if (flags.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      {flags.map((f, i) => (
        <MessageBox
          key={i}
          kind={f.severity === 'high' ? 'error' : f.severity === 'medium' ? 'warning' : 'info'}
          title={f.type}
          detail={f.description}
        />
      ))}
    </div>
  )
}

/**
 * Preview pane for SQL execution plans (.sqlplan or XML with ShowPlanXML
 * content). Modern tree view only; ported from exifmaster-pro minus the AI /
 * classic SSMS view paths.
 */
export const SqlPlanPreviewPane: React.FC = () => {
  const { sectionClass } = usePreviewFullscreen()
  const [xml, setXml] = useState('')

  // Live-subscribe to the active model so the plan re-parses as the user edits.
  useEffect(() => {
    const editor = editorRegistry.get()
    if (!editor) return

    let modelDisposer: monaco.IDisposable | null = null
    const attach = (model: monaco.editor.ITextModel | null) => {
      modelDisposer?.dispose()
      modelDisposer = null
      if (!model) { setXml(''); return }
      setXml(model.getValue())
      modelDisposer = model.onDidChangeContent(() => setXml(model.getValue()))
    }
    attach(editor.getModel())
    const modelChange = editor.onDidChangeModel(() => attach(editor.getModel()))
    return () => {
      modelChange.dispose()
      modelDisposer?.dispose()
    }
  }, [])

  // Detect dialect + parse on every text change. Memoized so non-content
  // state updates don't re-run the analyzer.
  const { summary, error, dialect } = useMemo<{
    summary: PlanSummary | null
    error: string | null
    dialect: SupportedDialect | null
  }>(() => {
    if (!xml.trim()) return { summary: null, error: null, dialect: null }
    try {
      const d = detectDialect(xml)
      if (d === 'unknown') {
        return {
          summary: null,
          dialect: null,
          error: 'NovaPad reads SQL Server plans (.sqlplan, ShowPlanXML), MySQL EXPLAIN JSON and PostgreSQL EXPLAIN JSON.',
        }
      }
      return { summary: analyzePlan(xml, d), error: null, dialect: d }
    } catch (err) {
      return { summary: null, error: err instanceof Error ? err.message : String(err), dialect: null }
    }
  }, [xml])

  return (
    <section className={sectionClass}>
      <PreviewHeader kind="SQL plan" meta={dialect ? DIALECT_NAME[dialect] : undefined} />

      {!xml.trim() ? (
        <div className="flex-1 flex items-center justify-center p-3">
          <EmptyState icon={Database} label="Open an .sqlplan or EXPLAIN JSON file" />
        </div>
      ) : (
        <div className="flex-1 overflow-auto p-3 flex flex-col gap-3">
          {error && <MessageBox kind="error" title="Couldn't read this plan" detail={error} />}
          {summary && (
            <>
              <Counts
                nodes={summary.totalNodes}
                cost={summary.totalCost}
                flags={summary.redFlags.length}
                missing={summary.missingIndexes.length}
              />

              {/* Multi-statement plans (batches): each statement is a card
                  with its own tree and red flags. One statement: the tree
                  sits straight on the content. */}
              {summary.statements && summary.statements.length > 1 ? (
                summary.statements.map((stmt, i) => (
                  <section key={i} className="rounded-lg bg-toolbar border border-line overflow-hidden">
                    <header className="px-2.5 py-2 flex flex-col gap-1">
                      <h3 className="text-[11px] font-semibold text-fg">
                        Statement {i + 1} of {summary.statements.length}
                      </h3>
                      <Counts nodes={stmt.totalNodes} cost={stmt.totalCost} flags={stmt.redFlags.length} />
                    </header>
                    {stmt.statementText && (
                      <pre className="px-2.5 py-2 border-t border-line bg-content font-mono text-[11px] text-fg-secondary whitespace-pre-wrap break-words max-h-24 overflow-y-auto select-text">
                        {stmt.statementText}
                      </pre>
                    )}
                    {stmt.redFlags.length > 0 && (
                      <div className="px-2.5 py-2 border-t border-line">
                        <Flags flags={stmt.redFlags} />
                      </div>
                    )}
                    {stmt.planTree && (
                      <div className="border-t border-line bg-content overflow-x-auto">
                        <PlanTreeRenderer root={stmt.planTree} redFlags={stmt.redFlags} />
                      </div>
                    )}
                  </section>
                ))
              ) : (
                <>
                  <Flags flags={summary.redFlags} />
                  {summary.planTree && (
                    <div className="overflow-x-auto">
                      <PlanTreeRenderer root={summary.planTree} redFlags={summary.redFlags} />
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
}
