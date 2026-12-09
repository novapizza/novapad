'use strict'

const childProcess = require('child_process')
const fs = require('fs')
const path = require('path')

function pwshFileName(platform) {
  return platform === 'win32' ? 'pwsh.exe' : 'pwsh'
}

// Execution policy exists only on Windows. "Bypass" applies to this one process and changes no
// machine or user setting. -File must stay last: pwsh passes anything after it to the script.
function pwshArgs(platform, scriptPath) {
  const policy = platform === 'win32' ? ['-ExecutionPolicy', 'Bypass'] : []
  return ['-NoProfile', '-NonInteractive', ...policy, '-File', scriptPath]
}

// The real boundaries. Tests replace any of them through createPwshRunner(overrides).
function defaultDeps() {
  return {
    platform: process.platform,
    arch: process.arch,
    envPath: process.env.PATH,
    existsSync: fs.existsSync,
    spawn: childProcess.spawn,
    setTimeout,
    clearTimeout
  }
}

function createPwshRunner(overrides) {
  const deps = { ...defaultDeps(), ...overrides }
  const { pluginDir, platform, arch, envPath, existsSync } = deps
  const running = new Set()

  function resolvePwsh() {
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

  function run(scriptPath, inputText, options = {}) {
    return new Promise((resolve, reject) => {
      const child = deps.spawn(resolvePwsh(), pwshArgs(platform, scriptPath), {
        stdio: 'pipe',
        windowsHide: true
      })
      const { timeoutMs } = options
      const timer = timeoutMs
        ? deps.setTimeout(() => {
            child.kill()
            reject(new Error(`pwsh timed out after ${timeoutMs} ms`))
          }, timeoutMs)
        : undefined
      const stdout = []
      const stderr = []
      child.stdout.on('data', (chunk) => stdout.push(chunk))
      child.stderr.on('data', (chunk) => stderr.push(chunk))
      child.on('error', reject)
      // EPIPE when pwsh exits before reading all input. The 'close' handler reports the real
      // cause (stderr or exit code), so this listener only keeps the error from crashing NovaPad.
      child.stdin.on('error', () => {})
      running.add(child)
      child.on('close', (code) => {
        running.delete(child)
        if (timer !== undefined) deps.clearTimeout(timer)
        const errorText = Buffer.concat(stderr).toString('utf8').trim()
        if (errorText) reject(new Error(errorText))
        else if (code !== 0) reject(new Error(`pwsh exited with code ${code}`))
        else resolve(Buffer.concat(stdout).toString('utf8'))
      })
      child.stdin.write(inputText)
      child.stdin.end()
    })
  }

  function stopAll() {
    for (const child of running) child.kill()
  }

  return { resolvePwsh, run, stopAll }
}

module.exports = { createPwshRunner }
