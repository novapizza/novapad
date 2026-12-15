'use strict'

// The terminal's tabs on the plugin side: several pwsh sessions (session.js, one pwsh each) over
// the one MessagePort each view mount brings. Every message carries the sessionId of its tab:
//   view → sessions: {type:'new'} opens a session; any message with a sessionId goes to that
//                    session ({type:'start'|'input'|'resize'|'kill'|'restart', sessionId, ...}).
//   sessions → view: {type:'added', sessionId, title} before any message of that session,
//                    {type:'closed', sessionId} once it ended, and each session's own messages
//                    tagged with its sessionId.
// A view that connects is told every open session, or gets a first one when none is open. When
// the last session ends (its tab's End session), onEnded lets the plugin close the panel.
const { createSession } = require('./session')

// The view's "+" stops at the same number (MAX_TABS in view/terminalView.js).
const MAX_SESSIONS = 8

// A session's own port on one view port: what it sends is tagged with its sessionId, and it hears
// only the messages for its tab. Closing it is the view port's business, not the session's.
function sessionPort(viewPort, sessionId) {
  const listeners = { message: [], close: [] }
  let live = true
  return {
    postMessage: (message) => {
      if (live) viewPort.postMessage({ ...message, sessionId })
    },
    on: (event, cb) => {
      if (listeners[event]) listeners[event].push(cb)
    },
    start: () => {},
    close: () => {},
    deliver: (data) => listeners.message.forEach((cb) => cb({ data })),
    closed: () => {
      live = false
      listeners.close.forEach((cb) => cb())
    }
  }
}

function createSessionManager({ getFolder, onEnded = () => {}, createSession: makeSession = createSession }) {
  const viewPorts = new Set()
  // sessionId → { title, session, links: Map<viewPort, its session port> }
  const sessions = new Map()
  let opened = 0
  let disposed = false

  function broadcast(message) {
    for (const port of viewPorts) port.postMessage(message)
  }

  function link(sessionId, entry, viewPort) {
    viewPort.postMessage({ type: 'added', sessionId, title: entry.title })
    const port = sessionPort(viewPort, sessionId)
    entry.links.set(viewPort, port)
    entry.session.attach(port)
  }

  function open() {
    if (disposed || sessions.size >= MAX_SESSIONS) return
    opened += 1
    const sessionId = `s${opened}`
    const entry = { title: `pwsh ${opened}`, links: new Map(), session: null }
    entry.session = makeSession({ getFolder, onEnded: () => close(sessionId) })
    sessions.set(sessionId, entry)
    for (const viewPort of viewPorts) link(sessionId, entry, viewPort)
  }

  function close(sessionId) {
    const entry = sessions.get(sessionId)
    if (!entry) return
    sessions.delete(sessionId)
    entry.session.dispose()
    broadcast({ type: 'closed', sessionId })
    if (sessions.size === 0) onEnded()
  }

  function handleMessage(viewPort, message) {
    if (disposed || !message || typeof message !== 'object') return
    if (message.type === 'new') {
      open()
      return
    }
    const entry = typeof message.sessionId === 'string' ? sessions.get(message.sessionId) : undefined
    const port = entry && entry.links.get(viewPort)
    if (port) port.deliver(message)
  }

  return {
    attach(viewPort) {
      if (disposed) return
      viewPorts.add(viewPort)
      viewPort.on('close', () => {
        viewPorts.delete(viewPort)
        for (const entry of sessions.values()) {
          const port = entry.links.get(viewPort)
          entry.links.delete(viewPort)
          if (port) port.closed()
        }
      })
      viewPort.on('message', (event) => handleMessage(viewPort, event.data))
      viewPort.start()
      if (sessions.size === 0) open()
      else for (const [sessionId, entry] of sessions) link(sessionId, entry, viewPort)
    },
    // Called on deactivate: ends every pwsh and closes the view ports; nothing opens afterwards.
    dispose() {
      disposed = true
      for (const entry of sessions.values()) entry.session.dispose()
      sessions.clear()
      for (const port of viewPorts) port.close()
      viewPorts.clear()
    }
  }
}

module.exports = { createSessionManager, MAX_SESSIONS }
