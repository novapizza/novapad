import { describe, it, expect } from 'vitest'
import path from 'path'
import { executableExists, resolvePwsh } from '../../src/main/terminal/pwsh'

// Finding pwsh on disk. The filesystem is the faked boundary. A Microsoft Store install puts
// pwsh.exe on PATH as an app execution alias in %LOCALAPPDATA%\Microsoft\WindowsApps: Node's
// fs.existsSync reports it as missing (stat fails with EACCES), while lstat sees a link.

const STORE_ALIAS = 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps\\pwsh.exe'

function fakeFs({ exists = false, link = false, missing = false } = {}) {
  return {
    existsSync: () => exists,
    lstatSync: () => {
      if (missing) throw Object.assign(new Error('ENOENT: no such file or directory'), { code: 'ENOENT' })
      return { isSymbolicLink: () => link }
    }
  }
}

describe('terminal pwsh lookup', () => {
  it('finds a pwsh that fs.existsSync sees', () => {
    expect(executableExists('/usr/bin/pwsh', fakeFs({ exists: true }))).toBe(true)
  })

  it('finds pwsh.exe installed from the Microsoft Store, an alias fs.existsSync cannot see', () => {
    expect(executableExists(STORE_ALIAS, fakeFs({ link: true }))).toBe(true)
  })

  it('does not find a path that is not there', () => {
    expect(executableExists('C:\\nowhere\\pwsh.exe', fakeFs({ missing: true }))).toBe(false)
  })

  it('takes the first folder on PATH that has pwsh', () => {
    const [first, second] = [path.join('/a', 'pwsh'), path.join('/b', 'pwsh')]
    const envPath = ['/empty', '', '/a', '/b'].join(path.delimiter)
    const exists = (p: string) => p === first || p === second

    expect(resolvePwsh({ platform: 'linux', envPath, exists })).toBe(first)
  })

  it("looks in Homebrew's folder on macOS, which an app opened from Finder has not on its PATH", () => {
    const brew = path.join('/opt/homebrew/bin', 'pwsh')
    const exists = (p: string) => p === brew

    expect(resolvePwsh({ platform: 'darwin', envPath: '/usr/bin', exists })).toBe(brew)
    expect(() => resolvePwsh({ platform: 'linux', envPath: '/usr/bin', exists })).toThrow()
  })

  it('says how to get pwsh when PATH has none, or is not set', () => {
    for (const envPath of ['/a', undefined]) {
      expect(() => resolvePwsh({ platform: 'linux', envPath, exists: () => false })).toThrow(
        /PowerShell 7 \(pwsh\) not found[\s\S]*Install it from https:/
      )
    }
  })
})
