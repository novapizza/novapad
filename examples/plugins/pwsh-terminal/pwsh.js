'use strict'

// Finding pwsh and its arguments, ported from the pwsh-sort-lines runner (NOT-002/NOT-005).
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

// An interactive shell: no -NonInteractive, no -File, and no -NoLogo so the banner shows.
// Execution policy exists only on Windows; "Bypass" applies to this one process.
function pwshArgs(platform) {
  const policy = platform === 'win32' ? ['-ExecutionPolicy', 'Bypass'] : []
  return ['-NoProfile', ...policy]
}

module.exports = { resolvePwsh, pwshArgs }
