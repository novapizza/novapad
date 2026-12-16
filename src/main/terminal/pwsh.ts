import * as fs from 'fs'
import * as path from 'path'

// PowerShell 7, the terminal's shell on Windows.

export interface PwshLookup {
  envPath: string | undefined
  exists: (candidate: string) => boolean
}

/** pwsh.exe in the first folder on PATH that has it. */
export function resolvePwsh({ envPath, exists }: PwshLookup): string {
  const found = (envPath ?? '')
    .split(path.delimiter)
    .filter(Boolean)
    .map((dir) => path.join(dir, 'pwsh.exe'))
    .find(exists)
  if (!found) {
    throw new Error(
      'PowerShell 7 (pwsh) not found: no pwsh.exe on PATH.\n' +
        'Install it from https://github.com/PowerShell/PowerShell, then restart NovaPad.'
    )
  }
  return found
}

// Runs before the first prompt. A console started by a GUI app uses the system code page, so it
// sets UTF-8 without BOM both ways. pwsh hides its banner when it runs a command, so this prints
// the same "PowerShell <version>" line itself.
const STARTUP_COMMAND = [
  '$utf8 = [System.Text.UTF8Encoding]::new($false)',
  '[Console]::InputEncoding = $utf8',
  '[Console]::OutputEncoding = $utf8',
  '$OutputEncoding = $utf8',
  'Write-Host "PowerShell $($PSVersionTable.PSVersion)"'
].join('; ')

// An interactive shell: no -NonInteractive and no -File; -NoExit keeps it open after the
// start-up command. Execution policy "Bypass" applies to this one process. -Command goes last: pwsh
// reads everything after it as the command.
export const PWSH_ARGS = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-NoExit', '-Command', STARTUP_COMMAND]

// A Microsoft Store install puts pwsh.exe on PATH as an app execution alias (a link into
// C:\Program Files\WindowsApps). fs.existsSync reports it as missing because stat fails with
// EACCES, but lstat still sees the link, and the pty can start it.
export function executableExists(
  candidate: string,
  fsApi: { existsSync(p: string): boolean; lstatSync(p: string): { isSymbolicLink(): boolean } } = fs
): boolean {
  if (fsApi.existsSync(candidate)) return true
  try {
    return fsApi.lstatSync(candidate).isSymbolicLink()
  } catch {
    return false
  }
}
