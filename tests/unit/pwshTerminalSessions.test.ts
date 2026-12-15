import { describe, it, expect, vi } from 'vitest'
import { createSessionManager, MAX_SESSIONS } from '../../examples/plugins/pwsh-terminal/sessions'

// The pwsh-terminal plugin's tabs: several pwsh sessions over one view port. The manager tags
// every session message with its sessionId and routes view messages to the session they name.
// Each session (session.js, one pwsh) is faked here; it sees a port of its own per view port.

interface SessionPort {
  postMessage(msg: Record<string, unknown>): void
  on(event: string, cb: (...args: never[]) => void): void
  start(): void
  close(): void
}

function fakeSessionFactory() {
  const made: Array<{
    options: { getFolder: () => string | null; onEnded: () => void }
    ports: SessionPort[]
    received: unknown[]
    closed: number
    dispose: ReturnType<typeof vi.fn>
    end(): void
  }> = []
  const createSession = vi.fn((options: { getFolder: () => string | null; onEnded: () => void }) => {
    const entry = {
      options,
      ports: [] as SessionPort[],
      received: [] as unknown[],
      closed: 0,
      dispose: vi.fn(),
      end: () => options.onEnded()
    }
    made.push(entry)
    return {
      attach(port: SessionPort) {
        entry.ports.push(port)
        port.on('message', ((e: { data: unknown }) => entry.received.push(e.data)) as never)
        port.on('close', (() => (entry.closed += 1)) as never)
        port.start()
        port.postMessage({ type: 'state', status: 'idle', exitCode: null, error: null })
      },
      dispose: entry.dispose
    }
  })
  return { createSession, made }
}

// Models Electron's MessagePortMain: messages reach 'message' listeners only after start().
function fakePort() {
  const messageListeners: ((e: { data: unknown }) => void)[] = []
  const closeListeners: (() => void)[] = []
  let started = false
  const sent: Record<string, unknown>[] = []
  return {
    sent,
    postMessage: vi.fn((msg: Record<string, unknown>) => sent.push(msg)),
    start: vi.fn(() => {
      started = true
    }),
    close: vi.fn(),
    on: (event: string, cb: (...args: never[]) => void) => {
      if (event === 'message') messageListeners.push(cb as (e: { data: unknown }) => void)
      if (event === 'close') closeListeners.push(cb as () => void)
    },
    send(data: unknown) {
      if (started) messageListeners.forEach((cb) => cb({ data }))
    },
    emitClose() {
      closeListeners.forEach((cb) => cb())
    }
  }
}

function setup() {
  const { createSession, made } = fakeSessionFactory()
  const onEnded = vi.fn()
  const getFolder = vi.fn(() => '/work')
  const manager = createSessionManager({ getFolder, onEnded, createSession })
  const port = fakePort()
  manager.attach(port)
  return { manager, port, made, createSession, onEnded, getFolder }
}

const ofType = (port: ReturnType<typeof fakePort>, type: string) => port.sent.filter((m) => m.type === type)

describe('pwsh-terminal sessions', () => {
  it('opens a first session for a view that connects while none is open', () => {
    const { port, made } = setup()

    expect(made).toHaveLength(1)
    expect(port.sent).toEqual([
      { type: 'added', sessionId: 's1', title: 'pwsh 1' },
      { type: 'state', status: 'idle', exitCode: null, error: null, sessionId: 's1' }
    ])
  })

  it("gives each session the file browser's folder and starts the view port", () => {
    const { made, port, getFolder } = setup()

    made[0].options.getFolder()

    expect(getFolder).toHaveBeenCalledTimes(1)
    expect(port.start).toHaveBeenCalled()
  })

  it('opens another session, numbered on, when the view asks for a new one', () => {
    const { port, made } = setup()

    port.send({ type: 'new' })

    expect(made).toHaveLength(2)
    expect(ofType(port, 'added').at(-1)).toEqual({ type: 'added', sessionId: 's2', title: 'pwsh 2' })
  })

  it('routes a view message only to the session it names', () => {
    const { port, made } = setup()
    port.send({ type: 'new' })

    port.send({ type: 'input', sessionId: 's2', data: 'dir\r' })

    expect(made[0].received).toEqual([])
    expect(made[1].received).toEqual([{ type: 'input', sessionId: 's2', data: 'dir\r' }])
  })

  it('drops view messages for a session that does not exist, and other junk', () => {
    const { port, made } = setup()

    for (const msg of [null, 'x', { type: 'input', sessionId: 's9', data: 'a' }, { type: 'input', data: 'a' }]) {
      expect(() => port.send(msg)).not.toThrow()
    }

    expect(made).toHaveLength(1)
    expect(made[0].received).toEqual([])
  })

  it(`opens at most ${MAX_SESSIONS} sessions`, () => {
    const { port, made } = setup()

    for (let i = 0; i < MAX_SESSIONS + 3; i += 1) port.send({ type: 'new' })

    expect(made).toHaveLength(MAX_SESSIONS)
  })

  it('closes the tab of a session that ended, and keeps the panel while others are open', () => {
    const { port, made, onEnded } = setup()
    port.send({ type: 'new' })

    made[0].end()

    expect(made[0].dispose).toHaveBeenCalledTimes(1)
    expect(ofType(port, 'closed')).toEqual([{ type: 'closed', sessionId: 's1' }])
    expect(onEnded).not.toHaveBeenCalled()
    port.send({ type: 'input', sessionId: 's1', data: 'a' })
    expect(made[0].received).toEqual([])
  })

  it('tells the plugin when the last session ended, and opens a new one for the next view', () => {
    const { manager, port, made, onEnded } = setup()

    made[0].end()

    expect(onEnded).toHaveBeenCalledTimes(1)
    expect(made).toHaveLength(1)

    const next = fakePort()
    manager.attach(next)
    expect(made).toHaveLength(2)
    expect(ofType(next, 'added')).toEqual([{ type: 'added', sessionId: 's2', title: 'pwsh 2' }])
    expect(ofType(port, 'added')).toHaveLength(2)
  })

  it('lists every open session to a view that connects later, each before its own messages', () => {
    const { manager, port, made } = setup()
    port.send({ type: 'new' })

    const later = fakePort()
    manager.attach(later)

    expect(made).toHaveLength(2)
    expect(later.sent.map((m) => [m.type, m.sessionId])).toEqual([
      ['added', 's1'],
      ['state', 's1'],
      ['added', 's2'],
      ['state', 's2']
    ])
  })

  it("closes each session's link to a view port that closed, and leaves the sessions running", () => {
    const { port, made } = setup()

    port.emitClose()

    expect(made[0].closed).toBe(1)
    expect(made[0].dispose).not.toHaveBeenCalled()
  })

  it('stops sending to a view port after it closed', () => {
    const { port, made } = setup()
    const before = port.sent.length

    port.emitClose()
    made[0].ports[0].postMessage({ type: 'data', data: 'late' })
    made[0].end()

    expect(port.sent.length).toBe(before)
  })

  it('disposes every session and closes the view ports on dispose, and opens none afterwards', () => {
    const { manager, port, made, onEnded, createSession } = setup()
    port.send({ type: 'new' })

    manager.dispose()
    port.send({ type: 'new' })
    manager.attach(fakePort())

    expect(made.map((s) => s.dispose.mock.calls.length)).toEqual([1, 1])
    expect(port.close).toHaveBeenCalledTimes(1)
    expect(createSession).toHaveBeenCalledTimes(2)
    expect(onEnded).not.toHaveBeenCalled()
  })
})
