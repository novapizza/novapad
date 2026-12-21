import { net } from 'electron'
import { OPEN_VSX_HOSTS, type FetchBytes } from './openVsx'

/**
 * The network for main/openVsx.ts: an HTTPS GET through Electron's `net`
 * (so system proxies apply), only to Open VSX hosts, redirects included,
 * with a size cap and a timeout. No cookies or credentials are sent.
 */

const TIMEOUT_MS = 30_000
const MAX_REDIRECTS = 3

function allowed(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && OPEN_VSX_HOSTS.includes(u.hostname)
  } catch {
    return false
  }
}

export const openVsxFetch: FetchBytes = (url, maxBytes) =>
  new Promise((resolve, reject) => {
    if (!allowed(url)) {
      reject(new Error('Only Open VSX can be reached from here.'))
      return
    }
    const chunks: Buffer[] = []
    let received = 0
    let redirects = 0
    let settled = false

    const req = net.request({ url, method: 'GET', redirect: 'manual', credentials: 'omit', useSessionCookies: false })
    req.setHeader('Accept', 'application/json, application/octet-stream, text/plain')

    const fail = (msg: string): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      req.abort()
      reject(new Error(msg))
    }
    const timer = setTimeout(() => fail('Open VSX did not answer in time.'), TIMEOUT_MS)

    req.on('redirect', (_status, _method, redirectUrl) => {
      if (++redirects > MAX_REDIRECTS || !allowed(redirectUrl)) return fail('Open VSX sent the download somewhere unexpected.')
      req.followRedirect()
    })
    req.on('response', (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) return fail(`Open VSX answered ${res.statusCode}.`)
      const length = Number(res.headers['content-length'])
      if (length > maxBytes) return fail('The download is too large.')
      res.on('data', (chunk: Buffer) => {
        if (settled) return
        received += chunk.length
        if (received > maxBytes) return fail('The download is too large.')
        chunks.push(chunk)
      })
      res.on('end', () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(Buffer.concat(chunks))
      })
      res.on('error', () => fail('The download was cut off.'))
    })
    req.on('error', () => fail('Could not reach Open VSX. Check your connection.'))
    req.end()
  })
