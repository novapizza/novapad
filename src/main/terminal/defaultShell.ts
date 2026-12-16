import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { executableExists, PWSH_ARGS, resolvePwsh } from './pwsh'

/** What a terminal tab runs: PowerShell 7 on Windows, the user's own shell on macOS and Linux. */
export interface ShellProgram {
  shellPath: string
  args: string[]
  env: NodeJS.ProcessEnv
}

/** The parts of the machine the choice depends on. */
export interface ShellSystem {
  platform: NodeJS.Platform
  env: NodeJS.ProcessEnv
  userInfo: () => { shell: string | null }
  isExecutable: (candidate: string) => boolean
}

export function isExecutableFile(candidate: string): boolean {
  try {
    fs.accessSync(candidate, fs.constants.X_OK)
    return fs.statSync(candidate).isFile()
  } catch {
    return false
  }
}

const thisSystem: ShellSystem = {
  platform: process.platform,
  env: process.env,
  userInfo: os.userInfo,
  isExecutable: isExecutableFile
}

/** The account's login shell. os.userInfo throws when the user has no passwd entry. */
function accountShell(userInfo: ShellSystem['userInfo']): string | null {
  try {
    return userInfo().shell
  } catch {
    return null
  }
}

/** $SHELL, the account's login shell, or the system's usual one: the first that can run. */
function resolveUserShell({ platform, env, userInfo, isExecutable }: ShellSystem): string {
  const usual = platform === 'darwin' ? '/bin/zsh' : '/bin/bash'
  const found = [env.SHELL, accountShell(userInfo), usual, '/bin/sh'].find(
    (candidate) => candidate && path.posix.isAbsolute(candidate) && isExecutable(candidate)
  )
  if (!found) {
    throw new Error(
      `No shell found: $SHELL, your account's login shell, ${usual} and /bin/sh cannot be run.\n` +
        'Set SHELL to the full path of your shell, then restart NovaPad.'
    )
  }
  return found
}

// A macOS app opened from Finder has no locale, which leaves the shell's programs without UTF-8.
function withLocale(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return env.LC_ALL || env.LC_CTYPE || env.LANG ? env : { ...env, LANG: 'en_US.UTF-8' }
}

const APPIMAGE_PATH_LISTS = ['LD_LIBRARY_PATH', 'PATH', 'XDG_DATA_DIRS', 'GSETTINGS_SCHEMA_DIR']
const APPIMAGE_VARIABLES = ['APPDIR', 'APPIMAGE', 'ARGV0', 'OWD']

/**
 * An AppImage starts NovaPad with its own mount folders in front of these lists, so the shell's
 * programs would load NovaPad's libraries. It also adds ./share/ and leaves an empty entry in a
 * list that was not set. Both mean the current folder, so an opened repository could have its own
 * files loaded. The copy keeps only full paths outside the mount. process.env stays as it is,
 * because electron-updater reads APPIMAGE.
 */
function withoutAppImage(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (!env.APPDIR) return env
  const mount = env.APPDIR.replace(/\/+$/, '')
  const clean = { ...env }
  for (const name of APPIMAGE_VARIABLES) delete clean[name]
  for (const name of APPIMAGE_PATH_LISTS) {
    const kept = (env[name] ?? '')
      .split(':')
      .filter((entry) => entry.startsWith('/') && entry !== mount && !entry.startsWith(`${mount}/`))
    if (kept.length > 0) clean[name] = kept.join(':')
    else delete clean[name]
  }
  return clean
}

/** Throws, with a message for the user, when there is no shell to run. */
export function findDefaultShell(system: ShellSystem = thisSystem): ShellProgram {
  const { platform, env } = system
  if (platform === 'win32') {
    return { shellPath: resolvePwsh({ envPath: env.PATH, exists: (p) => executableExists(p) }), args: PWSH_ARGS, env }
  }
  const shellPath = resolveUserShell(system)
  // A login shell on macOS: an app opened from Finder gets a minimal PATH, and the login files
  // complete it.
  if (platform === 'darwin') return { shellPath, args: ['-l'], env: withLocale(env) }
  return { shellPath, args: [], env: withoutAppImage(env) }
}

/** The shell's name for a tab title. A tab whose shell is missing has one too. */
export function defaultShellName(system: ShellSystem = thisSystem): string {
  if (system.platform === 'win32') return 'pwsh'
  try {
    return path.posix.basename(resolveUserShell(system))
  } catch {
    return 'shell'
  }
}
