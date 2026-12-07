import React, { Suspense, lazy, startTransition, useEffect, useState } from 'react'
import { Network } from 'lucide-react'
import { ErrorRow } from './shared'
import { EmptyState, Wait } from '../nova/Feedback'

const JsonDiagram = lazy(() => import('./JsonDiagram'))

export function DiagramTab({ content }: { content: string }) {
  const [parsed, setParsed] = useState<unknown>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!content.trim()) {
      setParsed(null)
      setError(null)
      return
    }
    try {
      const p = JSON.parse(content)
      startTransition(() => {
        setParsed(p)
        setError(null)
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid JSON')
    }
  }, [content])

  if (error) {
    return (
      <ErrorRow title="Invalid JSON" detail={error} />
    )
  }
  if (parsed === null) {
    return (
      <EmptyState icon={Network} label="No JSON to draw" className="h-full" />
    )
  }
  return (
    <Suspense
      fallback={
        <Wait label="Loading diagram…" className="h-full" />
      }
    >
      <JsonDiagram data={parsed} />
    </Suspense>
  )
}

export default DiagramTab
