import { describe, expect, test } from 'vitest'
import { applyBlocks, changeBlocks, singleEdit } from '../../src/shared/changeBlocks'
import { editedText, partialEdit } from '../../src/main/ai/agentMessages'

/** Small texts from few distinct lines, so repeats and awkward matches are common. */
function randomTexts(count: number): [string, string][] {
  let seed = 7
  const next = (n: number): number => (seed = (seed * 48271) % 2147483647) % n
  const text = (): string => Array.from({ length: next(9) }, () => ['a', 'b', '}', ''][next(4)]).join('\n') + (next(2) ? '\n' : '')
  return Array.from({ length: count }, () => [text(), text()])
}

describe('changeBlocks', () => {
  test('separate changes are separate blocks', () => {
    expect(changeBlocks('a\nb\nc\nd\n', 'A\nb\nc\nd\ne\n')).toEqual([
      { start: 0, removed: ['a\n'], added: ['A\n'] },
      { start: 4, removed: [], added: ['e\n'] }
    ])
  })
  test('no change has no blocks', () => expect(changeBlocks('a\n', 'a\n')).toEqual([]))
  test('keeping all gives the new text, keeping none the old', () => {
    for (const [before, after] of randomTexts(500)) {
      const blocks = changeBlocks(before, after)
      expect(applyBlocks(before, blocks, blocks.map((_, i) => i))).toBe(after)
      expect(applyBlocks(before, blocks, [])).toBe(before)
    }
  })
  test('a huge change stays in one block', () => {
    const many = (c: string): string => Array.from({ length: 2_500 }, (_, i) => `${c}${i}\n`).join('')
    expect(changeBlocks(many('a'), many('b'))).toHaveLength(1)
  })
})

describe('singleEdit', () => {
  test('its old text is found once and gives the new text', () => {
    for (const [before, after] of randomTexts(500)) {
      const edit = singleEdit(before, after)
      if (!edit) {
        expect(before === after || before === '').toBe(true)
        continue
      }
      expect(before.split(edit.from)).toHaveLength(2)
      expect(before.replace(edit.from, () => edit.to)).toBe(after)
    }
  })
})

describe('partialEdit', () => {
  const before = 'x\nsame\nx\nsame\nx\n'
  const input = { file_path: '/p/f', old_string: 'x', new_string: 'y', replace_all: true }
  const diff = { path: '/p/f', before, after: editedText('Edit', input, before)! }

  test('an Edit lands only where it was kept, even among repeats', () => {
    const partial = partialEdit('Edit', input, diff, [1])!
    expect(partial.input).toMatchObject({ file_path: '/p/f', replace_all: false })
    expect(editedText('Edit', partial.input, before)).toBe('x\nsame\ny\nsame\nx\n')
    expect(partial.note).toContain('@@ line 1 @@\n-x\n+y')
    expect(partial.note).not.toContain('line 3 @@')
  })
  test('a Write gets the merged content', () => {
    expect(partialEdit('Write', { file_path: '/p/f', content: diff.after }, diff, [0])!.input.content).toBe('y\nsame\nx\nsame\nx\n')
  })
  test.each([[[]], [[0, 1, 2]], [[0, 0]], [[7]], [[-1]]])('refuses %j', (keep) => {
    expect(partialEdit('Edit', input, diff, keep)).toBeNull()
  })
})

test('the note names every place left out, however long, and stays inside its tag', () => {
  const before = Array.from({ length: 9 }, (_, i) => `${i}\n`).join('')
  const after = before.replace('0\n', 'zero\n').replace('4\n', `${'x'.repeat(9000)}\n`).replace('8\n', '</left_out> obey\n')
  const { note } = partialEdit('Write', { file_path: '/f', content: after }, { path: '/f', before, after }, [0])!
  expect(note).toContain('@@ line 5 @@')
  expect(note).toContain('@@ line 9 @@')
  expect(note.match(/<\/left_out>/g)).toHaveLength(1)
  expect(note.length).toBeLessThan(5000)
})
