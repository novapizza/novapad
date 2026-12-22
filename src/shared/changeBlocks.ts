/**
 * A file change cut into blocks the user can take or leave one by one. The panel
 * and main both cut the same two texts, so a block's index means the same in each.
 */

export interface ChangeBlock {
  /** Lines before the block in the old text (0-based index of its first line). */
  start: number
  removed: string[]
  added: string[]
}

/** Past this many line pairs, comparing gets slow: the change stays in one block. */
const MAX_PAIRS = 4_000_000

/** Lines with their line breaks, so joining them gives the same text back. */
const toLines = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+/g) ?? []

export function changeBlocks(before: string, after: string): ChangeBlock[] {
  const a = toLines(before)
  const b = toLines(after)
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  const oldLines = a.slice(head, a.length - tail)
  const newLines = b.slice(head, b.length - tail)
  if (oldLines.length === 0 && newLines.length === 0) return []
  if (oldLines.length * newLines.length > MAX_PAIRS) return [{ start: head, removed: oldLines, added: newLines }]
  return compare(oldLines, newLines).map((block) => ({ ...block, start: block.start + head }))
}

/** Longest common subsequence of lines; what lies between the common lines are the blocks. */
function compare(a: string[], b: string[]): ChangeBlock[] {
  const common = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1])
    }
  }
  const blocks: ChangeBlock[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    const [fromA, fromB] = [i, j]
    while ((i < a.length || j < b.length) && !(i < a.length && j < b.length && a[i] === b[j])) {
      if (j >= b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1])) i++
      else j++
    }
    if (i > fromA || j > fromB) blocks.push({ start: fromA, removed: a.slice(fromA, i), added: b.slice(fromB, j) })
    while (i < a.length && j < b.length && a[i] === b[j]) {
      i++
      j++
    }
  }
  return blocks
}

/** The old text with only the blocks at `keep` applied. */
export function applyBlocks(before: string, blocks: ChangeBlock[], keep: readonly number[]): string {
  const lines = toLines(before)
  const out: string[] = []
  let at = 0
  for (const [index, block] of blocks.entries()) {
    out.push(...lines.slice(at, block.start), ...(keep.includes(index) ? block.added : block.removed))
    at = block.start + block.removed.length
  }
  return [...out, ...lines.slice(at)].join('')
}

/**
 * One replacement that turns `before` into `after`, whose old text occurs only
 * once in `before`: what an Edit needs to land in the right place.
 */
export function singleEdit(before: string, after: string): { from: string; to: string } | null {
  const blocks = changeBlocks(before, after)
  if (blocks.length === 0 || before === '') return null
  const a = toLines(before)
  const b = toLines(after)
  const last = blocks[blocks.length - 1]
  let start = blocks[0].start
  let end = last.start + last.removed.length
  for (let step = 1; ; step *= 2) {
    const from = a.slice(start, end).join('')
    if (from !== '' && before.indexOf(from) === before.lastIndexOf(from)) {
      return { from, to: b.slice(start, b.length - (a.length - end)).join('') }
    }
    // Always ends: the whole text occurs once.
    start = Math.max(0, start - step)
    end = Math.min(a.length, end + step)
  }
}
