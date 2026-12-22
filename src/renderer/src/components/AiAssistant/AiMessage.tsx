import React from 'react'
import { AiDiffCard } from './AiDiffCard'
import type { ChatMessage } from '../../store/aiStore'
import { MessageBox, Wait } from '../nova/Feedback'
import { AiMarkdown } from './AiMarkdown'

/** The context summary as NovaPad writes it: commas, not " · " dividers
 *  (Nova › Words). utils/aiContext.ts still joins with dots. */
export function contextSummary(label: string): string {
  return label.replace(/ · /g, ', ')
}

/**
 * One message in the transcript (design/STYLEGUIDE.md › Side panels): the
 * user's a bubble at the right, the answer bare and selectable.
 */
export function AiMessage({ message }: { message: ChatMessage }): React.ReactElement {
  const isUser = message.role === 'user'

  return (
    <div className="flex flex-col gap-2" data-testid={`ai-message-${message.role}`}>
      {isUser ? (
        <div className="pl-[52px] flex flex-col items-end gap-1">
          <p className="max-w-full px-3.5 py-2.5 rounded-xl whitespace-pre-wrap break-words text-xs bg-elevated text-fg">
            {message.text}
          </p>
          {/* What was sent, recorded at send time. */}
          {message.contextLabel && (
            <p className="px-1 text-[10px] font-medium text-fg-tertiary">Sent {contextSummary(message.contextLabel)}</p>
          )}
        </div>
      ) : (
        <>
          {message.text && <AiMarkdown text={message.text} />}
          {message.streaming && !message.text && <Wait label="Thinking…" className="!justify-start !py-0" />}
        </>
      )}

      {message.notice && <MessageBox kind="info" title={message.notice} />}

      {message.error && (
        <div data-testid="ai-message-error">
          <MessageBox kind="error" title="Couldn't get an answer" detail={message.error} />
        </div>
      )}

      {message.editId && <AiDiffCard editId={message.editId} />}
    </div>
  )
}
