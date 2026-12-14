// Types of the terminal session/view contract (NOT-009 report, section 5).
export type TerminalErrorCode = 'PWSH_NOT_FOUND' | 'CWD_INVALID' | 'SPAWN_FAILED' | 'UNKNOWN_SESSION'
export interface TerminalError { code: TerminalErrorCode; message: string }

export interface TerminalStartRequest { cwd: string | null; cols: number; rows: number }
export type TerminalStartReply =
  | { ok: true; sessionId: string; pid: number; cwd: string; shellPath: string }
  | { ok: false; error: TerminalError }
export interface TerminalDataEvent { sessionId: string; data: string }
export interface TerminalExitEvent { sessionId: string; exitCode: number | null; signal: string | null }
export interface TerminalErrorEvent { sessionId: string; error: TerminalError }

export interface TerminalApi {
  start(req: TerminalStartRequest): Promise<TerminalStartReply>
  input(msg: { sessionId: string; data: string }): void
  resize(msg: { sessionId: string; cols: number; rows: number }): void
  dispose(msg: { sessionId: string }): Promise<void>
  onData(cb: (p: TerminalDataEvent) => void): () => void
  onExit(cb: (p: TerminalExitEvent) => void): () => void
  onError(cb: (p: TerminalErrorEvent) => void): () => void
}

export interface TerminalSize { cols: number; rows: number }
export interface TerminalView {
  readonly cols: number
  readonly rows: number
  write(data: string): void
  onInput(cb: (data: string) => void): () => void
  onResize(cb: (size: TerminalSize) => void): () => void
}

export type TerminalStatus = 'idle' | 'starting' | 'running' | 'exited' | 'error'

/** Raw output kept for replay when the panel re-mounts (the sidebar unmounts hidden panels). */
export const SCROLLBACK_MAX_CHARS = 1_000_000

export interface TerminalSessionState {
  status: TerminalStatus
  sessionId: string | null
  exitCode: number | null
  error: TerminalError | null
}

export interface TerminalSession {
  /** Connect a mounted view: replays scrollback, starts pwsh if none runs, wires input/resize. */
  attach(view: TerminalView): void
  /** Disconnect the view on unmount. The shell keeps running. */
  detach(): void
  /** Explicit close of the terminal: disposes the shell session. */
  close(): Promise<void>
  getState(): Readonly<TerminalSessionState>
}

const exitMessage = (exitCode: number | null, signal: string | null): string =>
  `\r\n[Process exited with ${exitCode !== null ? `code ${exitCode}` : `signal ${signal}`}]\r\n`

const errorMessage = (error: TerminalError): string => `\r\n${error.message}\r\n`

/**
 * The renderer half of the terminal session contract. Owns one pwsh session and its
 * scrollback, outliving the view: the view attaches on mount and detaches on unmount.
 * The IPC channel (`api`) and the terminal renderer (`TerminalView`) are injected.
 */
export function createTerminalSession(api: TerminalApi, getCwd: () => string | null): TerminalSession {
  const state: TerminalSessionState = { status: 'idle', sessionId: null, exitCode: null, error: null }
  let scrollback = ''
  let view: TerminalView | null = null
  let unsubscribeView: (() => void)[] = []
  /** Bumped by close(), so a start still in flight knows its session was closed. */
  let generation = 0

  const show = (data: string): void => {
    scrollback = (scrollback + data).slice(-SCROLLBACK_MAX_CHARS)
    view?.write(data)
  }
  const isMine = (sessionId: string): boolean => sessionId === state.sessionId

  const fail = (error: TerminalError): void => {
    state.status = 'error'
    state.error = error
    show(errorMessage(error))
  }

  api.onData((p) => { if (isMine(p.sessionId)) show(p.data) })
  api.onExit((p) => {
    if (!isMine(p.sessionId)) return
    state.status = 'exited'
    state.exitCode = p.exitCode
    show(exitMessage(p.exitCode, p.signal))
  })
  api.onError((p) => { if (isMine(p.sessionId)) fail(p.error) })

  const start = async (size: TerminalSize): Promise<void> => {
    state.status = 'starting'
    const startedIn = generation
    let reply: TerminalStartReply
    try {
      reply = await api.start({ cwd: getCwd(), cols: size.cols, rows: size.rows })
    } catch (err) {
      if (startedIn !== generation) return
      // The invoke itself failed (no handler in main, IPC error): not a contract reply,
      // so it is reported as a failed spawn with the IPC's own message.
      return fail({ code: 'SPAWN_FAILED', message: err instanceof Error ? err.message : String(err) })
    }
    if (startedIn !== generation) {
      // Closed while starting: end the shell that came up too late instead of orphaning it.
      if (reply.ok) await api.dispose({ sessionId: reply.sessionId })
      return
    }
    if (!reply.ok) return fail(reply.error)
    state.status = 'running'
    state.sessionId = reply.sessionId
  }

  const sendResize = (size: TerminalSize): void => {
    if (state.status === 'running' && state.sessionId) api.resize({ sessionId: state.sessionId, ...size })
  }

  return {
    attach(next) {
      this.detach()
      view = next
      if (scrollback) next.write(scrollback)
      unsubscribeView = [
        next.onInput((data) => {
          if (state.status === 'running' && state.sessionId) api.input({ sessionId: state.sessionId, data })
        }),
        next.onResize(sendResize)
      ]
      if (state.status === 'idle') void start({ cols: next.cols, rows: next.rows })
      else sendResize({ cols: next.cols, rows: next.rows })
    },
    detach() {
      unsubscribeView.forEach((off) => off())
      unsubscribeView = []
      view = null
    },
    async close() {
      generation++
      const sessionId = state.sessionId
      Object.assign(state, { status: 'idle', sessionId: null, exitCode: null, error: null })
      scrollback = ''
      if (sessionId) await api.dispose({ sessionId })
    },
    getState: () => state
  }
}
