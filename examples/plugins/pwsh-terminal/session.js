'use strict'

// Place for the shell session (NOT-023). It will own the pty running pwsh (-NoProfile;
// -ExecutionPolicy Bypass on win32 only; UTF-8, as decided in NOT-005), started in the file
// browser's folder (api.workspace.getFolder()) or the home folder when that is empty or missing,
// plus its status and a bounded scrollback. A view port closing does not end the session; only
// an explicit kill from the view or dispose() on deactivate does.
//
// node-pty is this plugin's own copy in node_modules/node-pty, with one prebuilds/<platform>-<arch>
// folder each for win32-x64, darwin-x64, darwin-arm64 and linux-x64 (see
// scripts/stage-pwsh-terminal.mjs). NovaPad's zip install drops file modes, so on macOS the
// session must chmod prebuilds/darwin-*/spawn-helper to 0755 before its first spawn.

function createSession() {
  return {
    // Every view mount brings a new port; the session replays its state into it.
    attach() {},
    // Called on deactivate: kills the shell and drops the attached ports.
    dispose() {}
  }
}

module.exports = { createSession }
