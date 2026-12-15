import * as fs from 'fs'
import * as path from 'path'

export interface PwshLookup {
  platform: NodeJS.Platform
  envPath: string | undefined
  exists: (candidate: string) => boolean
}

/** Where macOS installs pwsh (Homebrew on Apple silicon and Intel, the .pkg). An app opened from
 *  Finder or the Dock gets a PATH without them. */
const MAC_FOLDERS = ['/opt/homebrew/bin', '/usr/local/bin']

/** pwsh in the first folder on PATH that has it, or in one of macOS's usual folders. */
export function resolvePwsh({ platform, envPath, exists }: PwshLookup): string {
  const fileName = platform === 'win32' ? 'pwsh.exe' : 'pwsh'
  const folders = (envPath ?? '').split(path.delimiter).filter(Boolean)
  const found = [...folders, ...(platform === 'darwin' ? MAC_FOLDERS : [])]
    .map((dir) => path.join(dir, fileName))
    .find(exists)
  if (!found) {
    throw new Error(
      `PowerShell 7 (pwsh) not found: no ${fileName} on PATH.\n` +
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
// start-up command. Execution policy exists only on Windows; "Bypass" applies to this one
// process. -Command goes last: pwsh reads everything after it as the command.
export function pwshArgs(platform: NodeJS.Platform): string[] {
  const policy = platform === 'win32' ? ['-ExecutionPolicy', 'Bypass'] : []
  return ['-NoProfile', ...policy, '-NoExit', '-Command', STARTUP_COMMAND]
}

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
