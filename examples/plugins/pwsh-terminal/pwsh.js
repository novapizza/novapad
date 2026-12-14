'use strict'

// Finding pwsh and its arguments, ported from the pwsh-sort-lines runner (NOT-002/NOT-005).
const fs = require('fs')
const path = require('path')

function pwshFileName(platform) {
  return platform === 'win32' ? 'pwsh.exe' : 'pwsh'
}

// Looks in <pluginDir>/pwsh/<platform>-<arch>/ first, then in every folder on PATH.
function resolvePwsh({ pluginDir, platform, arch, envPath, existsSync }) {
  const fileName = pwshFileName(platform)
  const bundled = path.join(pluginDir, 'pwsh', `${platform}-${arch}`, fileName)
  const onPath = (envPath || '')
    .split(path.delimiter)
    .filter(Boolean)
    .map((dir) => path.join(dir, fileName))
  const found = [bundled, ...onPath].find((candidate) => existsSync(candidate))
  if (!found) {
    throw new Error(
      `PowerShell 7 (pwsh) not found. Looked for ${bundled} and for ${fileName} on PATH. ` +
        'Install PowerShell 7 from https://github.com/PowerShell/PowerShell or bundle it at that path.'
    )
  }
  return found
}

// Runs before the first prompt. A console started by a GUI app uses the system code page, so it
// sets UTF-8 without BOM both ways, as NOT-005 has every pwsh script do. pwsh hides its banner
// when it runs a command, so this prints the same "PowerShell <version>" line itself.
const STARTUP_COMMAND = [
  '$utf8 = [System.Text.UTF8Encoding]::new($false)',
  '[Console]::InputEncoding = $utf8',
  '[Console]::OutputEncoding = $utf8',
  '$OutputEncoding = $utf8',
  'Write-Host "PowerShell $($PSVersionTable.PSVersion)"'
].join('; ')

// An interactive shell: no -NonInteractive and no -File; -NoExit keeps it open after the
// start-up command. Execution policy exists only on Windows; "Bypass" applies to this one
// process. -Command goes last: pwsh reads everything after it as the command.
function pwshArgs(platform) {
  const policy = platform === 'win32' ? ['-ExecutionPolicy', 'Bypass'] : []
  return ['-NoProfile', ...policy, '-NoExit', '-Command', STARTUP_COMMAND]
}

// A Microsoft Store install puts pwsh.exe on PATH as an app execution alias (a link into
// C:\Program Files\WindowsApps). fs.existsSync reports it as missing because stat fails with
// EACCES, but lstat still sees the link, and the pty can start it.
function executableExists(candidate, fsApi = fs) {
  if (fsApi.existsSync(candidate)) return true
  try {
    return fsApi.lstatSync(candidate).isSymbolicLink()
  } catch {
    return false
  }
}

module.exports = { resolvePwsh, pwshArgs, executableExists }
