import { createHash } from 'crypto'
import path from 'path'
import zlib from 'zlib'
import AdmZip from 'adm-zip'
import { parse } from 'jsonc-parser'
import { readThemeFrom, MAX_THEME_BYTES, type ThemeFiles, type ThemeJson } from './vscodeThemeFile'

/**
 * Settings › Editor colours › Browse Open VSX: search open-vsx.org for theme
 * extensions, download one, check its SHA-256 and read its colour themes
 * from the .vsix in memory (nothing is written to disk or run).
 *
 * The network comes in as `FetchBytes` (main/openVsxHttp.ts in the app, a
 * fake in tests), which pins hosts, caps sizes and times out. Here: ids
 * and queries are checked, every download link must be on open-vsx.org,
 * and every zip entry is inflated with a hard output cap (zip bombs) under
 * `extension/` only (path traversal).
 */

export type FetchBytes = (url: string, maxBytes: number) => Promise<Buffer>

export const OPEN_VSX = 'https://open-vsx.org'
/** Hosts a download may come from: the API and its file CDN. */
export const OPEN_VSX_HOSTS = ['open-vsx.org', 'openvsx.eclipsecontent.org']
export const MAX_VSIX_BYTES = 20 * 1024 * 1024
const MAX_JSON_BYTES = 1024 * 1024
const MAX_SHA_BYTES = 4096
const MAX_INFLATED_TOTAL = 20 * 1024 * 1024
const MAX_THEMES = 40
const PAGE_SIZE = 24
const MAX_QUERY = 100
const MAX_OFFSET = 10_000
const ROOT = 'extension/'
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
/** Ids like material-icon-theme or vscode-icons: file-icon themes. */
const ICON_THEME_ID = /(^|[-.])icons?([-.]|$)/i

export interface OpenVsxExtension {
  namespace: string
  name: string
  displayName: string
  description: string
  version: string
  downloads: number
}

export interface OpenVsxPage {
  total: number
  offset: number
  items: OpenVsxExtension[]
}

export interface VsixTheme {
  label: string
  /** vs, vs-dark, hc-black or hc-light, as package.json gives it. */
  uiTheme: string
  theme: ThemeJson
}

export interface ExtensionThemes {
  displayName: string
  version: string
  themes: VsixTheme[]
}

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

function parseJson(buf: Buffer, what: string): Json {
  const value: unknown = parse(buf.toString('utf8').replace(/^\uFEFF/, ''), [], { allowTrailingComma: true })
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${what} is not valid JSON.`)
  return value as Json
}

// ── Search ──────────────────────────────────────────────────────────────────

/** Theme extensions matching `query`, most downloaded first. */
export async function searchThemes(fetch: FetchBytes, query: string, offset: number): Promise<OpenVsxPage> {
  const q = String(query ?? '').trim().slice(0, MAX_QUERY)
  const from = Math.min(Math.max(0, Math.floor(Number(offset) || 0)), MAX_OFFSET)
  const url = `${OPEN_VSX}/api/-/search?query=${encodeURIComponent(q)}&category=Themes&size=${PAGE_SIZE}` +
    `&offset=${from}&sortBy=downloadCount&sortOrder=desc`
  const body = parseJson(await fetch(url, MAX_JSON_BYTES), 'The Open VSX answer')
  const items = (Array.isArray(body.extensions) ? body.extensions : []).flatMap((raw): OpenVsxExtension[] => {
    const e = obj(raw)
    if (typeof e.namespace !== 'string' || typeof e.name !== 'string' || !ID.test(e.namespace) || !ID.test(e.name)) return []
    if (ICON_THEME_ID.test(e.name)) return [] // file-icon themes have no colours to use
    return [{
      namespace: e.namespace,
      name: e.name,
      displayName: str(e.displayName, 100) || e.name,
      description: str(e.description, 300),
      version: str(e.version, 40),
      downloads: typeof e.downloadCount === 'number' && e.downloadCount >= 0 ? Math.floor(e.downloadCount) : 0,
    }]
  })
  const total = typeof body.totalSize === 'number' ? body.totalSize : items.length
  return { total, offset: from, items }
}

// ── Download ────────────────────────────────────────────────────────────────

function onOpenVsx(link: unknown): string {
  try {
    const u = new URL(String(link))
    if (u.protocol === 'https:' && u.hostname === 'open-vsx.org') return u.toString()
  } catch { /* not a URL */ }
  throw new Error('The download link is not on Open VSX.')
}

/** One extension's colour themes: its .vsix downloaded and checked
 *  against the SHA-256 Open VSX publishes for it. */
export async function extensionThemes(fetch: FetchBytes, namespace: string, name: string): Promise<ExtensionThemes> {
  if (!ID.test(String(namespace)) || !ID.test(String(name))) throw new Error('That is not a valid extension id.')
  const meta = parseJson(
    await fetch(`${OPEN_VSX}/api/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`, MAX_JSON_BYTES),
    'The Open VSX answer',
  )
  const files = obj(meta.files)
  const download = onOpenVsx(files.download)
  const shaLink = onOpenVsx(files.sha256)

  const expected = /^[0-9a-f]{64}/i.exec((await fetch(shaLink, MAX_SHA_BYTES)).toString('utf8').trim())?.[0]
  if (!expected) throw new Error('Open VSX gave no checksum for this extension.')
  const vsix = await fetch(download, MAX_VSIX_BYTES)
  if (createHash('sha256').update(vsix).digest('hex') !== expected.toLowerCase()) {
    throw new Error('The download does not match its checksum.')
  }
  return {
    displayName: str(meta.displayName, 100) || name,
    version: str(meta.version, 40),
    themes: readVsixThemes(vsix),
  }
}

// ── The .vsix ───────────────────────────────────────────────────────────────

/** A path inside the extension folder, or null if it leaves it. */
function insideRoot(p: string): string | null {
  if (p.includes('\\') || p.includes('\0')) return null
  const n = path.posix.normalize(p)
  return n.startsWith(ROOT) && !n.split('/').includes('..') ? n : null
}

/** The .vsix's files, each inflated with a hard cap. */
function zipFiles(buf: Buffer): ThemeFiles & { text(p: string, max: number): string | null } {
  const zip = new AdmZip(buf)
  let inflated = 0
  const text = (p: string, max: number): string | null => {
    const entry = zip.getEntry(p)
    if (!entry || entry.isDirectory) return null
    const raw = entry.getCompressedData()
    let data: Buffer
    if (entry.header.method === 0) data = raw
    else if (entry.header.method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: max })
    else throw new Error(`${path.posix.basename(p)} uses an unsupported compression.`)
    if (data.length > max) throw new Error(`${path.posix.basename(p)} is too large.`)
    inflated += data.length
    if (inflated > MAX_INFLATED_TOTAL) throw new Error('The extension is too large.')
    return data.toString('utf8')
  }
  return {
    text,
    read(p) {
      const t = text(p, MAX_THEME_BYTES)
      if (t === null) throw new Error(`${path.posix.basename(p)} is missing from the extension.`)
      return t
    },
    resolve(include, fromFile) {
      const p = insideRoot(path.posix.join(path.posix.dirname(fromFile), include))
      if (!p) throw new Error(`The theme includes ${include}, outside the extension.`)
      return p
    },
  }
}

/** The colour themes a .vsix declares in package.json, each read with its
 *  includes. A theme that can't be read (.tmTheme, outside the extension,
 *  too large, broken) is skipped; none at all is an error. */
export function readVsixThemes(buf: Buffer): VsixTheme[] {
  let files: ReturnType<typeof zipFiles>
  let pkgText: string | null
  try {
    files = zipFiles(buf)
    pkgText = files.text(`${ROOT}package.json`, MAX_JSON_BYTES)
  } catch {
    throw new Error('The download is not a readable extension.')
  }
  if (pkgText === null) throw new Error('The extension has no package.json.')
  const pkg = parseJson(Buffer.from(pkgText), 'package.json')
  const declared = obj(pkg.contributes).themes
  const list = Array.isArray(declared) ? declared.slice(0, MAX_THEMES) : []
  if (list.length === 0) throw new Error('This extension has no colour themes (it may be an icon theme).')

  return list.flatMap((raw): VsixTheme[] => {
    const t = obj(raw)
    const rel = str(t.path, 300)
    if (!rel || rel.startsWith('/')) return []
    const p = insideRoot(path.posix.join(ROOT, rel))
    if (!p) return []
    try {
      return [{ label: str(t.label, 100) || path.posix.basename(p), uiTheme: str(t.uiTheme, 20), theme: readThemeFrom(files, p) }]
    } catch {
      return [] // .tmTheme, missing, too large, or broken: skip this one
    }
  })
}
