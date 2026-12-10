import { describe, it, expect, vi } from 'vitest'
import * as path from 'path'
import { handlePluginRequest, type PluginFileSource } from '../../src/main/plugins/pluginProtocol'

const ROOT = path.resolve('/userData/plugins/pwsh-terminal')

function fsError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code })
}

/** The filesystem boundary: a map of absolute paths to file contents. */
function makeSource(files: Record<string, string>, roots: Record<string, string> = { 'pwsh-terminal': ROOT }): PluginFileSource & { readFile: ReturnType<typeof vi.fn> } {
  return {
    getViewRoot: (name) => roots[name] ?? null,
    readFile: vi.fn(async (p: string) => {
      if (p in files) return Buffer.from(files[p])
      throw fsError('ENOENT')
    })
  }
}

const get = (url: string, method = 'GET') => new Request(url, { method })

describe('handlePluginRequest', () => {
  it('serves a file under the plugin folder with its MIME type', async () => {
    const source = makeSource({
      [path.join(ROOT, 'view', 'index.html')]: '<html></html>',
      [path.join(ROOT, 'view', 'main.js')]: 'console.log(1)'
    })

    const html = await handlePluginRequest(get('novapad-plugin://pwsh-terminal/view/index.html'), source)
    expect(html.status).toBe(200)
    expect(html.headers.get('content-type')).toMatch(/^text\/html/)
    expect(await html.text()).toBe('<html></html>')

    const js = await handlePluginRequest(get('novapad-plugin://pwsh-terminal/view/main.js'), source)
    expect(js.headers.get('content-type')).toMatch(/^text\/javascript/)
  })

  it('decodes percent-encoded path segments', async () => {
    const source = makeSource({ [path.join(ROOT, 'my view', 'index.html')]: 'ok' })
    const res = await handlePluginRequest(get('novapad-plugin://pwsh-terminal/my%20view/index.html'), source)
    expect(await res.text()).toBe('ok')
  })

  it('sends application/octet-stream for an unknown extension', async () => {
    const source = makeSource({ [path.join(ROOT, 'data.bin')]: 'x' })
    const res = await handlePluginRequest(get('novapad-plugin://pwsh-terminal/data.bin'), source)
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
  })

  it('answers 404 for a plugin with no served folder (unknown, disabled or no view)', async () => {
    const source = makeSource({})
    const res = await handlePluginRequest(get('novapad-plugin://other/view/index.html'), source)
    expect(res.status).toBe(404)
    expect(source.readFile).not.toHaveBeenCalled()
  })

  it.each([
    'novapad-plugin://pwsh-terminal/..%2f..%2fsecret.txt',
    'novapad-plugin://pwsh-terminal/view/..%2f..%2f..%2fsecret.txt',
    'novapad-plugin://pwsh-terminal/..%5c..%5csecret.txt',
    'novapad-plugin://pwsh-terminal/%2e%2e%2fsecret.txt',
    'novapad-plugin://pwsh-terminal/%E0%A4%A'
  ])('answers 404 without reading for a path outside the plugin folder: %s', async (url) => {
    const source = makeSource({})
    const res = await handlePluginRequest(get(url), source)
    expect(res.status).toBe(404)
    expect(source.readFile).not.toHaveBeenCalled()
  })

  it('answers 404 for the plugin folder itself', async () => {
    const source = makeSource({})
    const res = await handlePluginRequest(get('novapad-plugin://pwsh-terminal/'), source)
    expect(res.status).toBe(404)
    expect(source.readFile).not.toHaveBeenCalled()
  })

  it('answers 404 for a missing file or a folder', async () => {
    const source = makeSource({})
    expect((await handlePluginRequest(get('novapad-plugin://pwsh-terminal/nope.html'), source)).status).toBe(404)
    source.readFile.mockRejectedValueOnce(fsError('EISDIR'))
    expect((await handlePluginRequest(get('novapad-plugin://pwsh-terminal/view'), source)).status).toBe(404)
  })

  it('answers 500 when the file exists but cannot be read', async () => {
    const source = makeSource({})
    source.readFile.mockRejectedValueOnce(fsError('EACCES'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await handlePluginRequest(get('novapad-plugin://pwsh-terminal/view/index.html'), source)
    expect(res.status).toBe(500)
  })

  it('answers 405 to anything but GET', async () => {
    const source = makeSource({ [path.join(ROOT, 'view', 'index.html')]: 'x' })
    const res = await handlePluginRequest(get('novapad-plugin://pwsh-terminal/view/index.html', 'POST'), source)
    expect(res.status).toBe(405)
    expect(source.readFile).not.toHaveBeenCalled()
  })
})
