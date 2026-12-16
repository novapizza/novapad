import { MAX_TERMINALS, type TerminalEvent } from '../../shared/terminal'
import { defaultShellName } from './defaultShell'
import { createSession, type Session, type SessionDeps } from './session'

/**
 * The terminal's tabs: several sessions (session.ts, one shell each) talking to the one panel. Every
 * message carries the sessionId of its tab; {type:'added'} comes before any message of its session
 * and {type:'closed'} once it ended.
 */
export interface TerminalSessions {
  /** The panel (re)connected, as after a window reload: tell it every open session, or open one. */
  attach(): void
  /** A message from the renderer. It is untrusted: anything malformed is ignored. */
  handle(message: unknown): void
  /** Ends every shell. Nothing opens afterwards. */
  dispose(): void
}

export interface TerminalSessionsDeps {
  send: (event: TerminalEvent) => void
  getFolder: SessionDeps['getFolder']
  startShell?: SessionDeps['startShell']
  findShell?: SessionDeps['findShell']
  /** Names the tabs: "zsh 1". */
  shellName?: () => string
  makeSession?: (deps: SessionDeps) => Session
}

export function createTerminalSessions({
  send,
  getFolder,
  startShell,
  findShell,
  shellName = defaultShellName,
  makeSession = createSession
}: TerminalSessionsDeps): TerminalSessions {
  const sessions = new Map<string, { title: string; session: Session }>()
  let opened = 0
  let disposed = false

  function announce(sessionId: string, { title, session }: { title: string; session: Session }): void {
    send({ type: 'added', sessionId, title })
    session.replay()
  }

  function open(): void {
    if (sessions.size >= MAX_TERMINALS) return
    opened += 1
    const sessionId = `s${opened}`
    const entry = {
      title: `${shellName()} ${opened}`,
      session: makeSession({
        send: (event) => send({ ...event, sessionId }),
        onEnded: () => {
          sessions.delete(sessionId)
          send({ type: 'closed', sessionId })
        },
        getFolder,
        startShell,
        findShell
      })
    }
    sessions.set(sessionId, entry)
    announce(sessionId, entry)
  }

  return {
    attach() {
      if (disposed) return
      if (sessions.size === 0) open()
      else for (const [sessionId, entry] of sessions) announce(sessionId, entry)
    },
    handle(raw) {
      if (disposed || !raw || typeof raw !== 'object') return
      const message = raw as { type: unknown } & Record<string, unknown>
      if (message.type === 'new') {
        open()
        return
      }
      if (typeof message.sessionId === 'string') sessions.get(message.sessionId)?.session.handle(message)
    },
    dispose() {
      disposed = true
      for (const { session } of sessions.values()) session.dispose()
      sessions.clear()
    }
  }
}
