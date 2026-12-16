import { afterAll, beforeAll, describe, it, expect } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  defaultShellName,
  findDefaultShell,
  isExecutableFile,
  type ShellSystem
} from '../../src/main/terminal/defaultShell'

// Which program a terminal tab runs, with which arguments and environment. The machine (platform,
// environment, account, files) is the faked boundary, except where a real file is the point.

/** A machine whose account uses bash and that has the given shells. */
const machine = (overrides: Partial<ShellSystem> = {}, shells = ['/bin/bash', '/bin/zsh', '/bin/sh']): ShellSystem => ({
  platform: 'linux',
  env: {},
  userInfo: () => ({ shell: '/bin/bash' }),
  isExecutable: (p) => shells.includes(p),
  ...overrides
})

let dir: string
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novapad-shell-'))
})
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('terminal default shell: macOS and Linux', () => {
  it('takes $SHELL before the login shell of the account', () => {
    const env = { SHELL: '/bin/zsh' }

    expect(findDefaultShell(machine({ env }))).toEqual({ shellPath: '/bin/zsh', args: [], env })
  })

  it.each([
    ['is not set', undefined],
    ['is empty', ''],
    ['is not a full path', 'zsh'],
    ['names a shell that is gone', '/opt/homebrew/bin/fish']
  ])("takes the account's login shell when $SHELL %s", (_case, SHELL) => {
    expect(findDefaultShell(machine({ env: { SHELL } })).shellPath).toBe('/bin/bash')
  })

  it.each<[string, ShellSystem['userInfo']]>([
    ['has none', () => ({ shell: null })],
    [
      'cannot be read',
      () => {
        throw new Error('ENOENT: no such file or directory, uv_os_get_passwd')
      }
    ]
  ])("falls back to the system's usual shell, then sh, when the account %s", (_case, userInfo) => {
    const shell = (platform: NodeJS.Platform, shells?: string[]) =>
      findDefaultShell(machine({ platform, userInfo }, shells)).shellPath

    expect(shell('darwin')).toBe('/bin/zsh')
    expect(shell('linux')).toBe('/bin/bash')
    expect(shell('darwin', ['/bin/sh'])).toBe('/bin/sh')
    expect(shell('linux', ['/bin/sh'])).toBe('/bin/sh')
  })

  it('says what to do when no shell can run', () => {
    expect(() => findDefaultShell(machine({}, []))).toThrow(/No shell found[^]*\/bin\/bash[^]*Set SHELL/)
  })

  it('starts a login shell on macOS only', () => {
    expect(findDefaultShell(machine({ platform: 'darwin' })).args).toEqual(['-l'])
    expect(findDefaultShell(machine({ platform: 'linux' })).args).toEqual([])
  })

  it('adds a UTF-8 locale on macOS when the app has none, and leaves its own environment alone', () => {
    const env = { HOME: '/Users/me', LANG: '' }

    expect(findDefaultShell(machine({ platform: 'darwin', env })).env).toEqual({ HOME: '/Users/me', LANG: 'en_US.UTF-8' })
    expect(env.LANG).toBe('')
    expect(findDefaultShell(machine({ platform: 'linux', env })).env).toBe(env)
  })

  it.each(['LC_ALL', 'LC_CTYPE', 'LANG'])('keeps the locale that %s sets on macOS', (name) => {
    const env = { [name]: 'vi_VN.UTF-8' }

    expect(findDefaultShell(machine({ platform: 'darwin', env })).env).toBe(env)
  })

  it("keeps an AppImage's folders and variables, and entries for the current folder, from the shell on Linux", () => {
    const env = {
      APPDIR: '/tmp/.mount_ab',
      APPIMAGE: '/home/me/NovaPad.AppImage',
      ARGV0: 'NovaPad',
      OWD: '/home/me',
      HOME: '/home/me',
      LD_LIBRARY_PATH: '/tmp/.mount_ab/usr/lib:',
      PATH: '/tmp/.mount_ab:/tmp/.mount_ab/usr/sbin:/tmp/.mount_abc/bin::/usr/bin',
      XDG_DATA_DIRS: '/tmp/.mount_ab/usr/share/:./share/:/usr/local/share/:/usr/share/:',
      GSETTINGS_SCHEMA_DIR: '/tmp/.mount_ab/usr/share/glib-2.0/schemas'
    }
    const before = { ...env }

    for (const APPDIR of [env.APPDIR, `${env.APPDIR}/`]) {
      expect(findDefaultShell(machine({ env: { ...env, APPDIR } })).env).toEqual({
        HOME: '/home/me',
        PATH: '/tmp/.mount_abc/bin:/usr/bin',
        XDG_DATA_DIRS: '/usr/local/share/:/usr/share/'
      })
    }
    findDefaultShell(machine({ env }))
    expect(env).toEqual(before)
  })

  it('leaves the environment of a Linux app that is no AppImage as it is', () => {
    const env = { LD_LIBRARY_PATH: '/opt/lib:', PATH: '/usr/bin', OWD: '/srv' }

    expect(findDefaultShell(machine({ env })).env).toBe(env)
  })

  it('counts only an executable file as a shell', () => {
    const file = path.join(dir, 'myshell')
    fs.writeFileSync(file, '', { mode: 0o755 })

    expect(isExecutableFile(file)).toBe(true)
    expect(isExecutableFile(dir)).toBe(false)
    expect(isExecutableFile(path.join(dir, 'missing'))).toBe(false)
  })

  it.skipIf(process.platform === 'win32')('does not count a file without the execute permission', () => {
    const file = path.join(dir, 'notes.txt')
    fs.writeFileSync(file, '', { mode: 0o644 })

    expect(isExecutableFile(file)).toBe(false)
  })
})

describe('terminal default shell: Windows', () => {
  it('runs pwsh.exe from PATH with its arguments and the environment as it is, whatever SHELL says', () => {
    const pwsh = path.join(dir, 'pwsh.exe')
    fs.writeFileSync(pwsh, '')
    const env = { PATH: dir, SHELL: '/bin/bash' }
    const program = findDefaultShell(machine({ platform: 'win32', env }))

    expect(program).toEqual({
      shellPath: pwsh,
      args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-NoExit', '-Command', expect.any(String)],
      env
    })
    expect(program.env).toBe(env)
  })
})

describe('terminal default shell: tab name', () => {
  it('is the file name of the shell, and pwsh on Windows even when it is missing', () => {
    expect(defaultShellName(machine({ env: { SHELL: '/bin/zsh' } }))).toBe('zsh')
    expect(defaultShellName(machine())).toBe('bash')
    expect(defaultShellName(machine({}, []))).toBe('shell')
    expect(defaultShellName(machine({ platform: 'win32' }, []))).toBe('pwsh')
  })
})
