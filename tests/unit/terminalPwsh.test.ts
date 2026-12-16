import { describe, it, expect } from 'vitest'
import path from 'path'
import { executableExists, PWSH_ARGS, resolvePwsh } from '../../src/main/terminal/pwsh'

// Finding pwsh on disk, and its start-up command. The filesystem is the faked boundary. A Microsoft
// Store install puts pwsh.exe on PATH as an app execution alias in
// %LOCALAPPDATA%\Microsoft\WindowsApps: Node's fs.existsSync reports it as missing (stat fails with
// EACCES), while lstat sees a link.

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
    const [first, second] = [path.join('/a', 'pwsh.exe'), path.join('/b', 'pwsh.exe')]
    const envPath = ['/empty', '', '/a', '/b'].join(path.delimiter)
    const exists = (p: string) => p === first || p === second

    expect(resolvePwsh({ envPath, exists })).toBe(first)
  })

  it('says how to get pwsh when PATH has none, or is not set', () => {
    for (const envPath of ['/a', undefined]) {
      expect(() => resolvePwsh({ envPath, exists: () => false })).toThrow(
        /PowerShell 7 \(pwsh\) not found: no pwsh\.exe on PATH[\s\S]*Install it from https:/
      )
    }
  })

  // NOT-005 Q2 option A: UTF-8 without BOM both ways, set by the script itself. pwsh hides its
  // banner when it runs a command, so the start-up command prints the same "PowerShell <version>".
  it('sets UTF-8 for console input, output and pipes, and still shows the banner', () => {
    const command = PWSH_ARGS.at(-1)

    expect(command).toContain('$utf8 = [System.Text.UTF8Encoding]::new($false)')
    expect(command).toContain('[Console]::InputEncoding = $utf8')
    expect(command).toContain('[Console]::OutputEncoding = $utf8')
    expect(command).toContain('$OutputEncoding = $utf8')
    expect(command).toContain('Write-Host "PowerShell $($PSVersionTable.PSVersion)"')
  })
})
