import React, { useMemo, useState } from 'react'
import { decodeJwt, getTokenStatus, buildAnnotatedPayload, KNOWN_CLAIMS } from '../../../lib/tools/jwtDecoder'
import { MessageBox } from '../../nova/Feedback'
import { BUTTON } from '../../nova/button-classes'
import { CopyButton, OutputBlock, ToolSection, ToolTextarea, useCopy } from '../shared'

const SAMPLE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'

export function JwtPanel(): React.ReactElement {
  const [token, setToken] = useState('')
  const { copy } = useCopy()

  const decoded = useMemo(() => {
    const t = token.trim()
    if (!t) return { error: null as string | null, header: '', payload: '', signature: '', status: null as ReturnType<typeof getTokenStatus> }
    try {
      const d = decodeJwt(t)
      return {
        error: null,
        header: JSON.stringify(d.header, null, 2),
        payload: buildAnnotatedPayload(d.payload),
        signature: d.signature,
        status: getTokenStatus(d.payload)
      }
    } catch (e) {
      return { error: (e as Error).message, header: '', payload: '', signature: '', status: null }
    }
  }, [token])

  return (
    <div className="space-y-4">
      <ToolSection
        caption="Token"
        right={
          <button type="button" onClick={() => setToken(SAMPLE)} className={BUTTON}>
            Load sample
          </button>
        }
      >
        <ToolTextarea rows={4} value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste a JWT (header.payload.signature)" />
      </ToolSection>

      {decoded.error && <MessageBox kind="error" title="Couldn't decode token" detail={decoded.error} />}

      {!decoded.error && decoded.header && (
        <>
          {decoded.status && (
            <MessageBox
              kind={decoded.status.expired ? 'warning' : 'success'}
              title={decoded.status.expired ? 'Token expired' : 'Token valid'}
            />
          )}

          <ToolSection caption="Header" right={<CopyButton value={decoded.header} copy={copy} label="Copy header" toastLabel="Header" />}>
            <OutputBlock value={decoded.header} rows={5} label="Header" />
          </ToolSection>

          <ToolSection caption="Payload" right={<CopyButton value={decoded.payload} copy={copy} label="Copy payload" toastLabel="Payload" />}>
            <OutputBlock value={decoded.payload} rows={10} label="Payload" />
            <p className="text-xs text-fg-secondary">
              Standard claims: {Object.entries(KNOWN_CLAIMS).map(([k, v]) => `${k} (${v})`).join(', ')}
            </p>
          </ToolSection>

          <ToolSection caption="Signature" right={<CopyButton value={decoded.signature} copy={copy} label="Copy signature" toastLabel="Signature" />}>
            <OutputBlock value={decoded.signature} rows={2} label="Signature" />
            <p className="text-xs text-fg-secondary">This tool decodes only; it doesn't check the signature.</p>
          </ToolSection>
        </>
      )}
    </div>
  )
}
