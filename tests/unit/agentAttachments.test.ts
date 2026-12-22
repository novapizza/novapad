import { describe, expect, test } from 'vitest'
import { decodeText, readAttachment } from '../../src/renderer/src/utils/agentAttachments'
import type { AgentAttachment } from '../../src/shared/claudeAgent'

const onDisk = { path: '/docs/a', isFolder: false }
const pasted = { path: null, isFolder: false }
const file = (body: BlobPart, type = '', name = 'a'): File => new File([body], name, { type })

describe('readAttachment', () => {
  test('sends pictures, PDFs and text itself', async () => {
    expect(await readAttachment(file('abc', 'image/png'), pasted, [])).toMatchObject({ kind: 'image', mediaType: 'image/png', data: 'YWJj' })
    expect(await readAttachment(file('abc', 'application/pdf'), onDisk, [])).toMatchObject({ kind: 'pdf', data: 'YWJj' })
    expect(await readAttachment(file('xin chào'), onDisk, [])).toMatchObject({ kind: 'text', text: 'xin chào', path: '/docs/a' })
  })
  test.each([
    ['a binary file', file(new Uint8Array([80, 75, 0, 1])), onDisk],
    ['long text', file('x'.repeat(300_000)), onDisk],
    ['a big picture', file('x'.repeat(5_000_001), 'image/png'), onDisk],
    ['an empty file', file(''), onDisk],
    ['a folder', file('x'), { path: '/docs/a', isFolder: true }]
  ])('names %s by its path', async (_name, f, source) => {
    expect(await readAttachment(f, source, [])).toEqual({ kind: 'path', name: 'a', path: '/docs/a' })
  })
  test('has nothing to send for a pasted file it cannot read', async () => {
    expect(await readAttachment(file(new Uint8Array([0, 1])), pasted, [])).toBeNull()
  })
  test('names a file once the message is full', async () => {
    const full: AgentAttachment = { kind: 'pdf', name: 'b', path: null, data: 'A'.repeat(26_999_999) }
    expect(await readAttachment(file('abc', 'image/png'), onDisk, [full])).toMatchObject({ kind: 'path' })
  })
})

test('decodeText refuses what is not UTF-8', () => {
  expect(decodeText(new Uint8Array([0xe9, 0x20]))).toBeNull()
})
