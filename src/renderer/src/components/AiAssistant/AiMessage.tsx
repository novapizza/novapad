import React from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { AiDiffCard } from './AiDiffCard'
import type { ChatMessage } from '../../store/aiStore'
import { useConfigStore } from '../../store/configStore'
import { remarkMathPlugin, REHYPE_MATH_PLUGINS } from '../../lib/markdown/math'
import { MessageBox, Wait } from '../nova/Feedback'
import { UNTRUSTED_COMPONENTS } from './untrustedMarkdown'
import { activityLines } from '../../utils/aiProjectContext'

// Stable plugin arrays so ReactMarkdown props don't change identity per render.
// KaTeX (trust off) is built for untrusted input, so model output is safe here.
const AI_REMARK_MATH_1 = [remarkGfm, remarkMathPlugin(true)]
const AI_REMARK_MATH_2 = [remarkGfm, remarkMathPlugin(false)]

/** The context summary as NovaPad writes it: commas, not " · " dividers
 *  (Nova › Words). utils/aiContext.ts still joins with dots. */
export function contextSummary(label: string): string {
  return label.replace(/ · /g, ', ')
}

/**
 * One message in the transcript (design/STYLEGUIDE.md › Side panels): the
 * user's on elevated with a line edge, the answer bare and selectable.
 *
 * Answers render through react-markdown **without `rehype-raw`**, so HTML in
 * model output is escaped rather than executed. The document being discussed
 * is untrusted input to the model, which makes its output untrusted too:
 * never route it through `dangerouslySetInnerHTML`.
 */
export function AiMessage({ message }: { message: ChatMessage }): React.ReactElement {
  const isUser = message.role === 'user'
  const singleDollarMath = useConfigStore((s) => s.mdMathSingleDollar)
  const lookups = activityLines(message.activity ?? [])

  return (
    <div className="flex flex-col gap-2" data-testid={`ai-message-${message.role}`}>
      {isUser ? (
        <div className="flex flex-col gap-1">
          <p className="px-3 py-2 rounded-lg bg-elevated border border-line whitespace-pre-wrap break-words text-xs text-fg">
            {message.text}
          </p>
          {/* What was sent, recorded at send time. */}
          {message.contextLabel && (
            <p className="px-1 text-[10px] font-medium text-fg-tertiary">Sent {contextSummary(message.contextLabel)}</p>
          )}
        </div>
      ) : (
        <>
          {message.text && (
            <div className="ai-markdown min-w-0 select-text text-xs text-fg-secondary">
              <ReactMarkdown
                remarkPlugins={singleDollarMath ? AI_REMARK_MATH_1 : AI_REMARK_MATH_2}
                rehypePlugins={REHYPE_MATH_PLUGINS}
                components={UNTRUSTED_COMPONENTS}
              >
                {message.text}
              </ReactMarkdown>
            </div>
          )}
          {message.streaming && !message.text && <Wait label={lookups.at(-1) ?? 'Thinking…'} className="!justify-start !py-0" />}
        </>
      )}

      {/* Project chats: each file Claude read and each search it ran. A search also
          sends the lines it matched. */}
      {lookups.length > 0 && (
        <details className="text-[10px] font-medium text-fg-tertiary" data-testid="ai-activity">
          <summary className="cursor-pointer select-none">
            Looked in the project {lookups.length} {lookups.length === 1 ? 'time' : 'times'}
          </summary>
          <ul className="mt-1 flex flex-col gap-0.5 select-text">
            {lookups.map((line) => (
              <li key={line} className="break-all font-mono">{line}</li>
            ))}
          </ul>
        </details>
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
