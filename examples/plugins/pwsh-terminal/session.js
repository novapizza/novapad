'use strict'

// Place for the shell session (NOT-023). It will own the pty running pwsh (-NoProfile;
// -ExecutionPolicy Bypass on win32 only; UTF-8, as decided in NOT-005), started in the file
// browser's folder (api.workspace.getFolder()) or the home folder when that is empty or missing,
// plus its status and a bounded scrollback. A view port closing does not end the session; only
// an explicit kill from the view or dispose() on deactivate does.

function createSession() {
  return {
    // Every view mount brings a new port; the session replays its state into it.
    attach() {},
    // Called on deactivate: kills the shell and drops the attached ports.
    dispose() {}
  }
}

module.exports = { createSession }
