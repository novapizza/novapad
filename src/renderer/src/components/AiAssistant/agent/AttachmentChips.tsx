import React from 'react'
import { File, FileText, X } from 'lucide-react'
import type { AgentAttachment } from '../../../../../shared/claudeAgent'
import { Icon } from '../../nova/Icon'
import { BARE_ROW_BUTTON } from '../../nova/button-classes'

const tipFor = (a: AgentAttachment): string =>
  a.kind === 'path' ? `Claude opens it from ${a.path}` : `Sent with your message: ${a.path ?? a.name}`

/** What goes with the message, each with its own remove button. */
export function AttachmentChips({ attachments, onRemove }: {
  attachments: AgentAttachment[]
  onRemove: (index: number) => void
}): React.ReactElement {
  return (
    <>
      {attachments.map((a, i) => (
        <span key={i} className="h-6 min-w-0 max-w-[180px] inline-flex items-center rounded-md border border-line overflow-hidden text-fg-secondary" data-testid="agent-attachment">
          {a.kind === 'image' ? (
            <img src={`data:${a.mediaType};base64,${a.data}`} alt="" className="h-6 w-6 shrink-0 object-cover" />
          ) : (
            <Icon icon={a.kind === 'path' ? File : FileText} size={14} className="ml-1.5 shrink-0" />
          )}
          <span className="pl-1.5 min-w-0 truncate" data-tip={tipFor(a)}>{a.name}</span>
          <button type="button" className={BARE_ROW_BUTTON} onClick={() => onRemove(i)} aria-label={`Remove ${a.name}`}>
            <Icon icon={X} size={14} />
          </button>
        </span>
      ))}
    </>
  )
}
