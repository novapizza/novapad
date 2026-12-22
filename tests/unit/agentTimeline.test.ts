import { describe, expect, test } from 'vitest'
import type { AgentEvent } from '../../src/shared/claudeAgent'
import {
  applyAgentEvent, EMPTY_TIMELINE, mayHaveChangedFiles, timelineFromHistory, type AgentTimeline
} from '../../src/renderer/src/utils/agentTimeline'

const run = (events: AgentEvent[], from: AgentTimeline = EMPTY_TIMELINE): AgentTimeline => events.reduce(applyAgentEvent, from)
const user: AgentEvent = { type: 'user', id: 'u1', text: 'hi', imageCount: 0 }
const tool = (id: string, name = 'Bash', nested = false): AgentEvent => ({
  type: 'tool', id, tool: name, title: name, detail: '', path: null, nested
})
const end: AgentEvent = { type: 'turn-end', error: null }

describe('applyAgentEvent', () => {
  test('streams text into one item, and the whole block replaces it', () => {
    const s = run([user, { type: 'text-delta', text: 'Hel' }, { type: 'text-delta', text: 'lo' }, { type: 'text', text: 'Hello!' }])
    expect(s.items.slice(1)).toEqual([{ kind: 'text', id: 'text-1', text: 'Hello!', isStreaming: false }])
  })

  test("a sub-agent's tool call landing mid-text does not duplicate the text", () => {
    const s = run([{ type: 'text-delta', text: 'A' }, tool('t1', 'Read', true), { type: 'text-delta', text: 'B' }, { type: 'text', text: 'AB' }])
    expect(s.items.map((i) => i.kind)).toEqual(['text', 'tool'])
    expect(s.items[0]).toMatchObject({ text: 'AB', isStreaming: false })
  })

  test('context use outlives the turn', () => {
    const s = run([user, { type: 'context', percent: 12, usedTokens: 24_000, maxTokens: 200_000 }, end])
    expect(s.context).toEqual({ percent: 12, usedTokens: 24_000, maxTokens: 200_000 })
  })

  test('a result lands on its own tool', () => {
    const s = run([tool('t1'), tool('t2'), { type: 'tool-result', id: 't1', isError: true, text: 'no', patch: [] }])
    expect(s.items).toMatchObject([{ id: 't1', status: 'failed', result: 'no' }, { id: 't2', status: 'running' }])
  })

  test('the end of a turn leaves nothing running and no question open', () => {
    const s = run([user, tool('t1'), { type: 'ask', ask: { id: 'a', kind: 'plan', plan: '' } }, end])
    expect(s).toMatchObject({ isBusy: false, asks: [] })
    expect(s.items[1]).toMatchObject({ status: 'failed' })
  })

  test('an error shows, unless the user stopped the turn', () => {
    const failed: AgentEvent = { type: 'turn-end', error: 'boom' }
    expect(run([user, failed]).items.at(-1)).toMatchObject({ kind: 'error', text: 'boom' })
    const stopped = run([failed], { ...run([user]), isStopping: true })
    expect(stopped.items.at(-1)).toMatchObject({ kind: 'notice', text: 'Stopped' })
    expect(stopped.isStopping).toBe(false)
  })

  test('Claude Code ending says so only when it was working', () => {
    const closed: AgentEvent = { type: 'closed', error: null }
    expect(run([user, closed]).items.at(-1)).toMatchObject({ kind: 'error' })
    expect(run([user, end, closed]).items).toHaveLength(1)
  })
})

test('a stored conversation is never busy', () => {
  const s = timelineFromHistory([user, tool('t1')], 'plan', 's1')
  expect(s).toMatchObject({ isBusy: false, mode: 'plan', sessionId: 's1' })
  expect(s.items[1]).toMatchObject({ status: 'failed' })
})

test('only a tool that can write, and worked, refreshes the file tree', () => {
  const s = run([tool('w', 'Write'), tool('r', 'Read')])
  const result = (id: string, isError = false): AgentEvent => ({ type: 'tool-result', id, isError, text: '', patch: [] })
  expect([result('w'), result('r'), result('w', true)].map((e) => mayHaveChangedFiles(s, e))).toEqual([true, false, false])
})
