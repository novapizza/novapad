import React, { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { ErrorRow, TAB_BAR_STACK } from './shared'
import { Icon } from '../nova/Icon'
import { Select } from '../nova/SettingsRows'
import { MessageBox } from '../nova/Feedback'
import { ACCENT_BUTTON, TEXT_AREA } from '../nova/button-classes'

// ajv pulled lazily on first mount of this tab: adds ~120KB only when needed.
type AjvModule = typeof import('ajv')
type AddFormatsModule = typeof import('ajv-formats')

interface SchemaError {
  path: string
  message: string
  keyword: string
}

export function SchemaTab({ content }: { content: string }) {
  const [schemaText, setSchemaText] = useState('')
  const [result, setResult] = useState<{ valid: boolean; errors: SchemaError[]; schemas?: string[]; selected?: string } | null>(null)
  const [topError, setTopError] = useState<{ title: string; detail?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [ajvMod, setAjvMod] = useState<{ Ajv: AjvModule['default']; addFormats: AddFormatsModule['default'] } | null>(null)

  // Lazy-load ajv on first interaction with this tab.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [a, f] = await Promise.all([import('ajv'), import('ajv-formats')])
      if (cancelled) return
      setAjvMod({ Ajv: a.default, addFormats: f.default })
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const handleValidate = (overrideSchemaName?: string) => {
    setTopError(null)
    setResult(null)
    if (!ajvMod) {
      setTopError({ title: "Couldn't validate yet", detail: 'The validator is still loading' })
      return
    }
    let schemaParsed: unknown
    try {
      schemaParsed = JSON.parse(schemaText.trim())
    } catch {
      setTopError({ title: "Schema isn't valid JSON" })
      return
    }
    let payloadParsed: unknown
    try {
      payloadParsed = JSON.parse(content.trim())
    } catch {
      setTopError({ title: "File isn't valid JSON" })
      return
    }
    const sp = schemaParsed as Record<string, unknown>
    const isOpenApi = !!(sp.openapi || sp.swagger)
    const availableSchemas: string[] = []
    let resolvedSchema: unknown = schemaParsed

    if (isOpenApi) {
      const components = sp.components as { schemas?: Record<string, unknown> } | undefined
      const defs = components?.schemas ?? (sp.definitions as Record<string, unknown> | undefined) ?? {}
      availableSchemas.push(...Object.keys(defs))
      const chosen = overrideSchemaName ?? availableSchemas[0] ?? ''
      if (!chosen) {
        setTopError({ title: 'No schemas in the spec', detail: 'Looked in components.schemas and definitions' })
        return
      }
      const picked = (defs as Record<string, unknown>)[chosen]
      if (!picked) {
        setTopError({ title: `Couldn't find schema ${chosen}` })
        return
      }
      // Inline definitions so $refs in the picked schema can resolve.
      resolvedSchema = { ...(picked as object), components: sp.components, definitions: sp.definitions }
    }

    setBusy(true)
    try {
      const ajv = new ajvMod.Ajv({ allErrors: true, strict: false })
      ajvMod.addFormats(ajv)
      const validate = ajv.compile(resolvedSchema as object)
      const valid = validate(payloadParsed) as boolean
      const errors: SchemaError[] = (validate.errors ?? []).map((e) => ({
        path: e.instancePath || '(root)',
        message: e.message ?? 'Unknown error',
        keyword: e.keyword,
      }))
      setResult({
        valid,
        errors,
        schemas: isOpenApi ? availableSchemas : undefined,
        selected: isOpenApi ? overrideSchemaName ?? availableSchemas[0] : undefined,
      })
    } catch (e) {
      setTopError({ title: "Couldn't compile schema", detail: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className={TAB_BAR_STACK}>
        <textarea
          value={schemaText}
          onChange={(e) => setSchemaText(e.target.value)}
          placeholder="Paste a JSON Schema or an OpenAPI / Swagger spec"
          aria-label="Schema"
          spellCheck={false}
          className={`${TEXT_AREA} w-full h-24 font-mono`}
        />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => handleValidate()}
            disabled={busy || !ajvMod}
            className={ACCENT_BUTTON}
          >
            <Icon icon={ShieldCheck} size={16} />
            {busy ? 'Validating…' : 'Validate'}
          </button>
          {result?.schemas && result.schemas.length > 0 && (
            <Select<string>
              value={result.selected ?? ''}
              onChange={(v) => handleValidate(v)}
              label="Schema"
              options={result.schemas.map((s) => ({ value: s, label: s }))}
            />
          )}
        </div>
      </div>
      {topError && <ErrorRow title={topError.title} detail={topError.detail} />}
      <div className="flex-1 overflow-auto p-2.5 select-text">
        {!result ? (
          topError ? null : (
            <p className="text-xs text-fg-secondary">
              Paste a JSON Schema or OpenAPI spec, then Validate. The file is checked against it.
            </p>
          )
        ) : result.valid ? (
          <MessageBox kind="success" title="Valid" detail="The file matches the schema" />
        ) : (
          <div className="flex flex-col gap-2.5">
            <MessageBox
              kind="error"
              title={result.errors.length === 1 ? '1 error' : `${result.errors.length} errors`}
              detail="The file doesn't match the schema"
            />
            <div className="divide-y divide-line-subtle">
              {result.errors.map((e, i) => (
                <div key={i} className="min-h-7 py-1.5 px-1 text-[13px]">
                  <span className="font-mono text-danger-text">{e.path}</span>
                  <span className="ml-2 text-fg">{e.message}</span>
                  <span className="ml-1 text-[10px] font-medium text-fg-tertiary">({e.keyword})</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default SchemaTab
