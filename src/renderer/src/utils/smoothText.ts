/**
 * Showing an answer while it's being written: how much of it to reveal next,
 * and how to cut its Markdown so only the part being written is parsed again.
 * No React or DOM imports, so vitest can load it.
 */

/** How far behind the text the reveal runs. Longer is smoother but later. */
const CATCH_UP_MS = 150
/** The last few characters shouldn't trickle in. */
const MIN_CHARS_PER_MS = 0.06

const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff

/** How many characters to show after `elapsedMs` more. The further behind, the faster. */
export function nextShownLength(text: string, shown: number, elapsedMs: number): number {
  const behind = text.length - shown
  if (behind <= 0) return text.length
  const eased = behind * (1 - Math.exp(-elapsedMs / CATCH_UP_MS))
  const next = Math.min(text.length, shown + Math.ceil(Math.max(eased, elapsedMs * MIN_CHARS_PER_MS, 1)))
  // Half an emoji would show as a broken character.
  return isHighSurrogate(text.charCodeAt(next - 1)) ? Math.min(text.length, next + 1) : next
}

/** A code fence or a `$$` line: blank lines up to its end belong to it. */
const FENCE = /^\s*(?:(?:[-*+>]|\d{1,9}[.)])\s+)*(`{3,}|~{3,}|\${2,})(.*)$/
/** May continue the list or paragraph before the blank line. */
const CONTINUES = /^(?:\s|[-*+](?:\s|$)|\d{1,9}[.)](?:\s|$))/
/** A link target or footnote is used from anywhere in the text. */
const DEFINITION = /^ {0,3}\[[^\]\n]+\]:/m

/**
 * Cut Markdown at blank lines between top-level blocks. Rendered one after the
 * other the pieces look like the whole, and earlier ones stay as they are while
 * the text grows.
 */
export function splitMarkdown(text: string): string[] {
  if (DEFINITION.test(text)) return [text]
  const blocks: string[] = []
  let start = 0
  let position = 0
  let fence: string | null = null
  let isAfterBlank = false
  for (const line of text.split('\n')) {
    const isBlank = line.trim() === ''
    if (!fence && isAfterBlank && !isBlank && !CONTINUES.test(line)) {
      blocks.push(text.slice(start, position))
      start = position
    }
    const [, marker, rest] = FENCE.exec(line) ?? []
    if (fence) {
      if (marker?.startsWith(fence) && rest.trim() === '') fence = null
    } else if (marker && !rest.includes(marker[0])) {
      fence = marker
    }
    isAfterBlank = isBlank
    position += line.length + 1
  }
  return [...blocks, text.slice(start)]
}
