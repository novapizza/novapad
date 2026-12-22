import { createHash } from 'crypto'
import AdmZip from 'adm-zip'
import { describe, expect, test } from 'vitest'
import {
  MAX_VSIX_BYTES, extensionThemes, readVsixThemes, searchThemes, type FetchBytes
} from '../../src/main/openVsx'

const json = (v: unknown) => Buffer.from(JSON.stringify(v))

/** A .vsix (a zip) with these files under extension/. */
function vsix(files: Record<string, string | Buffer>): Buffer {
  const zip = new AdmZip()
  for (const [name, body] of Object.entries(files)) zip.addFile(name, typeof body === 'string' ? Buffer.from(body) : body)
  return zip.toBuffer()
}

const PKG = {
  contributes: {
    themes: [
      { label: 'Night', uiTheme: 'vs-dark', path: './themes/night.json' },
      { label: 'Day', uiTheme: 'vs', path: './themes/day.json' },
    ],
  },
}
const NIGHT = '{ // comment\n "name": "Night", "include": "./base.json", "colors": { "editor.background": "#101010" }, }'
const BASE = JSON.stringify({ tokenColors: [{ scope: 'keyword', settings: { foreground: '#ff0088' } }] })
const DAY = JSON.stringify({ name: 'Day', colors: { 'editor.background': '#fafafa' } })

/** A fake network: URL → body; anything else is a 404. */
function fakeFetch(routes: Record<string, Buffer>): FetchBytes & { calls: string[] } {
  const calls: string[] = []
  const f = (async (url: string, maxBytes: number) => {
    calls.push(url)
    const body = routes[url]
    if (!body) throw new Error(`404 ${url}`)
    if (body.length > maxBytes) throw new Error('Response was too large.')
    return body
  }) as FetchBytes & { calls: string[] }
  f.calls = calls
  return f
}

describe('readVsixThemes', () => {
  test('reads each colour theme package.json lists, includes merged', () => {
    const themes = readVsixThemes(vsix({
      'extension/package.json': JSON.stringify(PKG),
      'extension/themes/night.json': NIGHT,
      'extension/themes/base.json': BASE,
      'extension/themes/day.json': DAY,
    }))
    expect(themes.map((t) => [t.label, t.uiTheme])).toEqual([['Night', 'vs-dark'], ['Day', 'vs']])
    expect(themes[0].theme).toMatchObject({ name: 'Night', colors: { 'editor.background': '#101010' } })
    expect(themes[0].theme.tokenColors).toEqual([{ scope: 'keyword', settings: { foreground: '#ff0088' } }])
  })

  test('skips .tmTheme themes and paths that leave the extension folder', () => {
    const themes = readVsixThemes(vsix({
      'extension/package.json': JSON.stringify({
        contributes: {
          themes: [
            { label: 'Old', uiTheme: 'vs-dark', path: './themes/old.tmTheme' },
            { label: 'Escape', uiTheme: 'vs-dark', path: '../../evil.json' },
            { label: 'Abs', uiTheme: 'vs-dark', path: '/etc/passwd.json' },
            { label: 'Day', uiTheme: 'vs', path: './themes/day.json' },
          ],
        },
      }),
      'extension/themes/old.tmTheme': '<plist/>',
      'evil.json': DAY,
      'extension/themes/day.json': DAY,
    }))
    expect(themes.map((t) => t.label)).toEqual(['Day'])
  })

  test('refuses an include outside the extension folder', () => {
    const themes = readVsixThemes(vsix({
      'extension/package.json': JSON.stringify({ contributes: { themes: [{ label: 'X', uiTheme: 'vs-dark', path: './t.json' }] } }),
      'extension/t.json': JSON.stringify({ include: '../outside.json' }),
      'outside.json': DAY,
    }))
    expect(themes).toEqual([])
  })

  test('a theme whose file inflates past the limit is skipped, not read into memory', () => {
    const bomb = Buffer.alloc(3 * 1024 * 1024, 0x20) // 3 MB of spaces compresses to a few KB
    const themes = readVsixThemes(vsix({
      'extension/package.json': JSON.stringify({ contributes: { themes: [{ label: 'Bomb', uiTheme: 'vs-dark', path: './b.json' }] } }),
      'extension/b.json': bomb,
    }))
    expect(themes).toEqual([])
  })

  test('says so when the extension has no colour themes (an icon theme)', () => {
    expect(() => readVsixThemes(vsix({ 'extension/package.json': JSON.stringify({ contributes: { iconThemes: [{}] } }) })))
      .toThrow(/no colour themes/)
    expect(() => readVsixThemes(vsix({ 'readme.md': 'hi' }))).toThrow(/package\.json/)
    expect(() => readVsixThemes(Buffer.from('not a zip'))).toThrow()
  })
})

describe('searchThemes', () => {
  const page = {
    totalSize: 2,
    offset: 0,
    extensions: [
      { namespace: 'enkia', name: 'tokyo-night', displayName: 'Tokyo Night', version: '1.1.2', downloadCount: 100, description: 'A theme' },
      { namespace: 'bad ns', name: 'x' }, // dropped: not a valid id
      { namespace: 'PKief', name: 'material-icon-theme', displayName: 'Material Icon Theme' }, // dropped: icons
      { namespace: 'vscode-icons-team', name: 'vscode-icons' }, // dropped: icons
    ],
  }

  test('asks Open VSX for themes, most downloaded first, and keeps only well-formed entries', async () => {
    const url = 'https://open-vsx.org/api/-/search?query=tokyo%20night&category=Themes&size=24&offset=0&sortBy=downloadCount&sortOrder=desc'
    const f = fakeFetch({ [url]: json(page) })
    const res = await searchThemes(f, '  tokyo night ', 0)
    expect(f.calls).toEqual([url])
    expect(res.total).toBe(2)
    expect(res.items).toEqual([
      { namespace: 'enkia', name: 'tokyo-night', displayName: 'Tokyo Night', version: '1.1.2', downloads: 100, description: 'A theme' },
    ])
  })

  test('clamps the query and offset', async () => {
    const f = fakeFetch({})
    await expect(searchThemes(f, 'x'.repeat(500), -5)).rejects.toThrow()
    expect(f.calls[0]).toContain(`query=${'x'.repeat(100)}&`)
    expect(f.calls[0]).toContain('&offset=0&')
  })
})

describe('extensionThemes', () => {
  const file = vsix({
    'extension/package.json': JSON.stringify(PKG),
    'extension/themes/night.json': NIGHT,
    'extension/themes/base.json': BASE,
    'extension/themes/day.json': DAY,
  })
  const sha = createHash('sha256').update(file).digest('hex')
  const meta = (overrides: Record<string, unknown> = {}) => json({
    displayName: 'Night Pack',
    version: '1.0.0',
    files: {
      download: 'https://open-vsx.org/api/me/night/1.0.0/file/me.night-1.0.0.vsix',
      sha256: 'https://open-vsx.org/api/me/night/1.0.0/file/me.night-1.0.0.sha256',
    },
    ...overrides,
  })

  test('downloads the .vsix, checks its SHA-256 and returns its colour themes', async () => {
    const f = fakeFetch({
      'https://open-vsx.org/api/me/night': meta(),
      'https://open-vsx.org/api/me/night/1.0.0/file/me.night-1.0.0.sha256': Buffer.from(`${sha}  me.night-1.0.0.vsix\n`),
      'https://open-vsx.org/api/me/night/1.0.0/file/me.night-1.0.0.vsix': file,
    })
    const res = await extensionThemes(f, 'me', 'night')
    expect(res.displayName).toBe('Night Pack')
    expect(res.themes.map((t) => t.label)).toEqual(['Night', 'Day'])
  })

  test('refuses a download whose SHA-256 does not match', async () => {
    const f = fakeFetch({
      'https://open-vsx.org/api/me/night': meta(),
      'https://open-vsx.org/api/me/night/1.0.0/file/me.night-1.0.0.sha256': Buffer.from('0'.repeat(64)),
      'https://open-vsx.org/api/me/night/1.0.0/file/me.night-1.0.0.vsix': file,
    })
    await expect(extensionThemes(f, 'me', 'night')).rejects.toThrow(/checksum/)
  })

  test('refuses download links off Open VSX and malformed ids', async () => {
    const f = fakeFetch({
      'https://open-vsx.org/api/me/night': meta({ files: { download: 'https://evil.example/x.vsix', sha256: 'https://open-vsx.org/x.sha256' } }),
    })
    await expect(extensionThemes(f, 'me', 'night')).rejects.toThrow(/Open VSX/)
    await expect(extensionThemes(f, '../me', 'night')).rejects.toThrow(/not a valid/)
    expect(f.calls).toEqual(['https://open-vsx.org/api/me/night'])
  })

  test('caps the download size', async () => {
    const f = fakeFetch({
      'https://open-vsx.org/api/me/night': meta(),
      'https://open-vsx.org/api/me/night/1.0.0/file/me.night-1.0.0.sha256': Buffer.from(sha),
      'https://open-vsx.org/api/me/night/1.0.0/file/me.night-1.0.0.vsix': Buffer.alloc(MAX_VSIX_BYTES + 1),
    })
    await expect(extensionThemes(f, 'me', 'night')).rejects.toThrow(/too large/)
  })
})
