import { describe, it, expect, vi } from 'vitest'
import { createTerminalSessions } from '../../src/main/terminal/sessions'
import type { SessionDeps } from '../../src/main/terminal/session'
import { MAX_TERMINALS, type TerminalEvent } from '../../src/shared/terminal'

// The terminal's tabs: several sessions on one channel. Every session message is tagged with its
// sessionId, and each renderer message goes to the session it names. The sessions are faked here.

function setup() {
  const made: Array<{ deps: SessionDeps; received: unknown[]; dispose: ReturnType<typeof vi.fn> }> = []
  const sent: TerminalEvent[] = []
  const getFolder = () => '/work'
  const sessions = createTerminalSessions({
    send: (event) => sent.push(event),
    getFolder,
    shellName: () => 'zsh',
    makeSession: (deps) => {
      const entry = { deps, received: [] as unknown[], dispose: vi.fn() }
      made.push(entry)
      return {
        replay: () => deps.send({ type: 'replay', data: '' }),
        handle: (message) => entry.received.push(message),
        dispose: entry.dispose
      }
    }
  })
  sessions.attach()
  return { sessions, sent, made, getFolder }
}

const ofType = (sent: TerminalEvent[], type: string) => sent.filter((m) => m.type === type)

describe('terminal sessions', () => {
  it('opens a first session when the panel connects while none is open', () => {
    const { sent, made, getFolder } = setup()

    expect(made).toHaveLength(1)
    expect(made[0].deps.getFolder).toBe(getFolder)
    expect(sent).toEqual([
      { type: 'added', sessionId: 's1', title: 'zsh 1' },
      { type: 'replay', data: '', sessionId: 's1' }
    ])
  })

  it('opens another session, numbered on, when the panel asks for a new one', () => {
    const { sessions, sent, made } = setup()

    sessions.handle({ type: 'new' })

    expect(made).toHaveLength(2)
    expect(ofType(sent, 'added').at(-1)).toEqual({ type: 'added', sessionId: 's2', title: 'zsh 2' })
  })

  it('routes a message only to the session it names', () => {
    const { sessions, made } = setup()
    sessions.handle({ type: 'new' })

    sessions.handle({ type: 'input', sessionId: 's2', data: 'dir\r' })

    expect(made[0].received).toEqual([])
    expect(made[1].received).toEqual([{ type: 'input', sessionId: 's2', data: 'dir\r' }])
  })

  it('drops messages for a session that does not exist, and other junk', () => {
    const { sessions, made } = setup()

    for (const msg of [null, 'x', { type: 'input', sessionId: 's9', data: 'a' }, { type: 'input', data: 'a' }]) {
      expect(() => sessions.handle(msg)).not.toThrow()
    }

    expect(made).toHaveLength(1)
    expect(made[0].received).toEqual([])
  })

  it(`opens at most ${MAX_TERMINALS} sessions`, () => {
    const { sessions, made } = setup()

    for (let i = 0; i < MAX_TERMINALS + 3; i += 1) sessions.handle({ type: 'new' })

    expect(made).toHaveLength(MAX_TERMINALS)
  })

  it('closes the tab of a session that ended and forgets it', () => {
    const { sessions, sent, made } = setup()
    sessions.handle({ type: 'new' })

    made[0].deps.onEnded()
    sessions.handle({ type: 'input', sessionId: 's1', data: 'a' })

    expect(ofType(sent, 'closed')).toEqual([{ type: 'closed', sessionId: 's1' }])
    expect(made[0].received).toEqual([])
  })

  it('opens a new session when the panel opens after the last one ended', () => {
    const { sessions, sent, made } = setup()
    made[0].deps.onEnded()
    expect(made).toHaveLength(1)

    sessions.attach()

    expect(made).toHaveLength(2)
    expect(ofType(sent, 'added').at(-1)).toEqual({ type: 'added', sessionId: 's2', title: 'zsh 2' })
  })

  it('lists the open sessions to a reloaded window instead of opening more', () => {
    const { sessions, sent, made } = setup()
    sessions.handle({ type: 'new' })
    sent.length = 0

    sessions.attach()

    expect(made).toHaveLength(2)
    expect(sent.map((m) => [m.type, m.sessionId])).toEqual([
      ['added', 's1'],
      ['replay', 's1'],
      ['added', 's2'],
      ['replay', 's2']
    ])
  })

  it('disposes every session on dispose, and opens none afterwards', () => {
    const { sessions, made } = setup()
    sessions.handle({ type: 'new' })

    sessions.dispose()
    sessions.handle({ type: 'new' })
    sessions.attach()

    expect(made.map((s) => s.dispose.mock.calls.length)).toEqual([1, 1])
  })
})
