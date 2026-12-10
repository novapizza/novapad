import * as path from 'path'

/**
 * The `novapad-plugin://<pluginName>/<path>` handler (NOT-020 › Scheme).
 * Serves files from the folder of an enabled plugin that has a registered
 * sidebar view, and nothing else: no path outside that folder, GET only.
 * The plugin's HTML sets its own CSP.
 *
 * Electron-free: `protocol.handle` in main/index.ts passes the Request in,
 * and the filesystem comes in through `PluginFileSource`.
 */

export interface PluginFileSource {
  /** The folder to serve for this plugin, or null when it must not be served. */
  getViewRoot(pluginName: string): string | null
  readFile(filePath: string): Promise<Buffer>
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
}
const DEFAULT_MIME_TYPE = 'application/octet-stream'

/** Read errors that mean "nothing to serve here" rather than a fault. */
const NOT_FOUND_CODES = new Set(['ENOENT', 'EISDIR', 'ENOTDIR'])

const status = (code: number): Response => new Response(null, { status: code })

/** The absolute file the URL path names, or null when it is not strictly inside root. */
function resolveInside(root: string, urlPath: string): string | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(urlPath)
  } catch {
    return null
  }
  const target = path.resolve(root, '.' + path.sep + decoded)
  const rel = path.relative(root, target)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null
  return target
}

export async function handlePluginRequest(request: Request, source: PluginFileSource): Promise<Response> {
  if (request.method !== 'GET') return status(405)

  const url = new URL(request.url)
  const root = source.getViewRoot(url.hostname)
  if (!root) return status(404)

  const filePath = resolveInside(root, url.pathname)
  if (!filePath) return status(404)

  let body: Buffer
  try {
    body = await source.readFile(filePath)
  } catch (err) {
    if (NOT_FOUND_CODES.has((err as NodeJS.ErrnoException)?.code ?? '')) return status(404)
    console.error(`[pluginProtocol] cannot read ${filePath}:`, err)
    return status(500)
  }

  const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] ?? DEFAULT_MIME_TYPE
  return new Response(new Uint8Array(body), { status: 200, headers: { 'Content-Type': contentType } })
}
