import { isImageType, type AgentAttachment } from '../../../shared/claudeAgent'

/**
 * Turns a picked, dropped or pasted file into something a message can carry.
 * No store or DOM imports beyond File, so vitest can load it.
 */

const MAX_IMAGE_BYTES = 5_000_000
const MAX_PDF_BYTES = 10_000_000
const MAX_TEXT_BYTES = 256_000
/** Everything in one message, as base64; main refuses more than 28 million. */
const MAX_MESSAGE_CHARS = 27_000_000
/** Base64 is a third longer than what it holds. */
const BASE64_RATIO = 4 / 3

const attachedChars = (a: AgentAttachment): number => (a.kind === 'path' ? 0 : a.kind === 'text' ? a.text.length : a.data.length)

/** The text of a UTF-8 file; null for anything else. */
export function decodeText(bytes: Uint8Array): string | null {
  if (bytes.length === 0 || bytes.includes(0)) return null
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

function toBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += CHUNK) parts.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)))
  return btoa(parts.join(''))
}

const read = async (file: File): Promise<Uint8Array> => new Uint8Array(await file.arrayBuffer())

/**
 * Pictures, PDFs and small text files go in the message. Anything else is named
 * by its path for Claude to open; null when it has none (pasted, not on disk).
 */
export async function readAttachment(
  file: File,
  source: { path: string | null; isFolder: boolean },
  already: AgentAttachment[]
): Promise<AgentAttachment | null> {
  const { path } = source
  const name = file.name || 'File'
  const byPath: AgentAttachment | null = path ? { kind: 'path', name, path } : null
  const room = MAX_MESSAGE_CHARS - already.reduce((sum, a) => sum + attachedChars(a), 0)
  if (source.isFolder || file.size === 0 || file.size * BASE64_RATIO > room) return byPath

  if (isImageType(file.type) && file.size <= MAX_IMAGE_BYTES) {
    return { kind: 'image', name, path, mediaType: file.type, data: toBase64(await read(file)) }
  }
  if (file.type === 'application/pdf' && file.size <= MAX_PDF_BYTES) {
    return { kind: 'pdf', name, path, data: toBase64(await read(file)) }
  }
  if (file.size > MAX_TEXT_BYTES) return byPath
  const text = decodeText(await read(file))
  return text ? { kind: 'text', name, path, text } : byPath
}
