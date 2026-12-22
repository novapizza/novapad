import React, { useState } from 'react'
import { Check, TriangleAlert, X } from 'lucide-react'
import type { AgentAsk, AgentQuestion, AgentReply } from '../../../../../shared/claudeAgent'
import { relativeToFolder } from '../../../utils/aiProjectContext'
import { detectLanguage } from '../../../utils/languageDetect'
import { Icon } from '../../nova/Icon'
import { ACCENT_BUTTON, BUTTON, DANGER_BUTTON, TEXT_FIELD } from '../../nova/button-classes'
import { AiMarkdown } from '../AiMarkdown'
import { InlineDiff, type ChangeCount } from '../InlineDiff'

type OnReply = (reply: AgentReply) => void

/** Something Claude can't go on without: a permission, a question, or a plan. */
export function AgentAskCard({ ask, folder, onReply }: { ask: AgentAsk; folder: string; onReply: OnReply }): React.ReactElement {
  return (
    <section
      className="overflow-hidden rounded-lg bg-toolbar border border-accent"
      aria-label="Claude needs your answer"
      data-testid={`agent-ask-${ask.kind}`}
    >
      {ask.kind === 'permission' && <PermissionBody ask={ask} folder={folder} onReply={onReply} />}
      {ask.kind === 'question' && <QuestionBody questions={ask.questions} onReply={onReply} />}
      {ask.kind === 'plan' && <PlanBody plan={ask.plan} onReply={onReply} />}
    </section>
  )
}

/** Decline, optionally saying what to do instead. */
function Decline({ label, placeholder, onReply }: { label: string; placeholder: string; onReply: OnReply }): React.ReactElement {
  const [message, setMessage] = useState('')
  const decline = (): void => onReply({ action: 'deny', message: message.trim() || undefined })
  return (
    <div className="flex items-center gap-2 w-full">
      <input
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter' && !e.nativeEvent.isComposing && message.trim()) decline()
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`${TEXT_FIELD} flex-1 min-w-0`}
        data-testid="agent-deny-reason"
      />
      <button type="button" className={DANGER_BUTTON} onClick={decline} data-testid="agent-deny">
        <Icon icon={X} size={16} /> {label}
      </button>
    </div>
  )
}

type PermissionAsk = Extract<AgentAsk, { kind: 'permission' }>

function PermissionBody({ ask, folder, onReply }: { ask: PermissionAsk; folder: string; onReply: OnReply }): React.ReactElement {
  const { diff } = ask
  const [change, setChange] = useState<ChangeCount | null>(null)
  return (
    <>
      <div className="px-3 py-2.5 flex flex-col gap-1.5">
        <div className="flex items-baseline gap-2">
          <p className="min-w-0 text-xs font-semibold text-fg break-words">{ask.title}</p>
          {change && (
            <span className="shrink-0 text-[10px] font-medium tabular-nums">
              <span className="text-diff-add-text">+{change.added}</span> <span className="text-diff-del-text">−{change.removed}</span>
            </span>
          )}
        </div>
        {ask.claim && <p className="text-[11px] text-fg-secondary break-words">Claude says: {ask.claim}</p>}
        {/* The whole input with no scroll of its own: nobody can approve past text they never saw. */}
        {(diff || ask.detail) && (
          <pre className="whitespace-pre-wrap break-all font-mono text-[11px] leading-4 text-fg select-text" data-testid="agent-ask-detail">
            {diff ? relativeToFolder(diff.path, folder) ?? diff.path : ask.detail}
          </pre>
        )}
        {ask.warning && (
          <p className="flex items-start gap-1.5 text-[11px] font-medium text-warning-text break-all" data-testid="agent-ask-warning">
            <Icon icon={TriangleAlert} size={14} className="shrink-0 mt-px" /> {ask.warning}
          </p>
        )}
      </div>
      {diff && (
        <InlineDiff
          before={diff.before}
          after={diff.after}
          language={detectLanguage(diff.path)}
          forReview
          onCount={setChange}
          className="w-full min-h-[60px] border-t border-line"
          testId="agent-ask-diff"
        />
      )}
      <div className="p-2.5 flex flex-wrap items-center gap-2 border-t border-line">
        <button type="button" className={ACCENT_BUTTON} onClick={() => onReply({ action: 'allow' })} data-testid="agent-allow">
          <Icon icon={Check} size={16} /> Allow
        </button>
        {ask.alwaysLabel && (
          <button
            type="button"
            // Wraps instead of cutting: this is what is being allowed.
            className={`${BUTTON} !h-auto min-h-8 py-1.5 !flex-shrink !whitespace-normal min-w-0 text-left`}
            onClick={() => onReply({ action: 'always' })}
            data-testid="agent-always"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">Always allow {ask.alwaysLabel}</span>
          </button>
        )}
        <Decline label="Deny" placeholder="Tell Claude what to do instead" onReply={onReply} />
      </div>
    </>
  )
}

function PlanBody({ plan, onReply }: { plan: string; onReply: OnReply }): React.ReactElement {
  return (
    <>
      <div className="px-3 py-2.5 flex flex-col gap-2">
        <p className="text-xs font-semibold text-fg">Claude has a plan</p>
        <div className="max-h-[360px] overflow-auto">
          <AiMarkdown text={plan || 'The plan is empty.'} />
        </div>
      </div>
      <div className="p-2.5 flex flex-wrap items-center gap-2 border-t border-line">
        <button type="button" className={ACCENT_BUTTON} onClick={() => onReply({ action: 'approve-plan', mode: 'default' })} data-testid="agent-plan-approve">
          <Icon icon={Check} size={16} /> Start, ask before edits
        </button>
        <button type="button" className={BUTTON} onClick={() => onReply({ action: 'approve-plan', mode: 'acceptEdits' })} data-testid="agent-plan-auto">
          Start, edit automatically
        </button>
        <button type="button" className={BUTTON} onClick={() => onReply({ action: 'approve-plan', mode: 'auto' })} data-testid="agent-plan-full-auto">
          Start, auto-approve
        </button>
        <Decline label="Keep planning" placeholder="What should change in the plan?" onReply={onReply} />
      </div>
    </>
  )
}

function QuestionBody({ questions, onReply }: { questions: AgentQuestion[]; onReply: OnReply }): React.ReactElement {
  const [picked, setPicked] = useState<Record<string, string[]>>({})
  const [other, setOther] = useState<Record<string, string>>({})

  const toggle = (q: AgentQuestion, label: string): void => {
    const current = picked[q.question] ?? []
    const isPicked = current.includes(label)
    const next = q.multiSelect
      ? isPicked ? current.filter((l) => l !== label) : [...current, label]
      : isPicked ? [] : [label]
    setPicked({ ...picked, [q.question]: next })
  }
  const answerTo = (q: AgentQuestion): string =>
    [...(picked[q.question] ?? []), other[q.question]?.trim() ?? ''].filter(Boolean).join(', ')
  const isComplete = questions.every((q) => answerTo(q))

  return (
    <>
      <div className="px-3 py-2.5 flex flex-col gap-4">
        {questions.map((q) => (
          <fieldset key={q.question} className="flex flex-col gap-1.5 min-w-0">
            <legend className="mb-1.5 text-xs font-semibold text-fg break-words">{q.question}</legend>
            {q.options.map((o) => {
              const isPicked = (picked[q.question] ?? []).includes(o.label)
              return (
                <button
                  key={o.label}
                  type="button"
                  role={q.multiSelect ? 'checkbox' : 'radio'}
                  aria-checked={isPicked}
                  onClick={() => toggle(q, o.label)}
                  className={`px-2.5 py-1.5 rounded-lg border text-left bg-elevated hover:bg-elevated-hover ${isPicked ? 'border-accent' : 'border-line'}`}
                  data-testid="agent-option"
                >
                  <span className="block text-xs font-medium text-fg">{o.label}</span>
                  {o.description && <span className="block text-[11px] text-fg-secondary">{o.description}</span>}
                </button>
              )
            })}
            <input
              value={other[q.question] ?? ''}
              onChange={(e) => {
                setOther({ ...other, [q.question]: e.target.value })
                // One answer only: typing replaces the pick.
                if (!q.multiSelect && e.target.value) setPicked({ ...picked, [q.question]: [] })
              }}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Something else"
              aria-label={`Another answer to: ${q.question}`}
              className={TEXT_FIELD}
            />
          </fieldset>
        ))}
      </div>
      <div className="p-2.5 flex items-center gap-2 border-t border-line">
        <button
          type="button"
          className={ACCENT_BUTTON}
          disabled={!isComplete}
          onClick={() => onReply({ action: 'answer', answers: Object.fromEntries(questions.map((q) => [q.question, answerTo(q)])) })}
          data-testid="agent-answer"
        >
          <Icon icon={Check} size={16} /> Send answer
        </button>
        <button type="button" className={DANGER_BUTTON} onClick={() => onReply({ action: 'deny' })}>
          <Icon icon={X} size={16} /> Skip and stop
        </button>
      </div>
    </>
  )
}
