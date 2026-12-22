import { describe, it, expect } from 'vitest'
import { canShowAiPanel, folderName, relativeToFolder } from '../../src/renderer/src/utils/aiProjectContext'

describe('canShowAiPanel', () => {
  it('needs a file tab, or a folder that Claude Agent can work in', () => {
    expect(canShowAiPanel({ hasFileTab: true, hasFolder: false, provider: 'gemini' })).toBe(true)
    expect(canShowAiPanel({ hasFileTab: false, hasFolder: true, provider: 'claude-agent' })).toBe(true)
    expect(canShowAiPanel({ hasFileTab: false, hasFolder: true, provider: 'gemini' })).toBe(false)
    expect(canShowAiPanel({ hasFileTab: false, hasFolder: false, provider: 'claude-agent' })).toBe(false)
  })
})

describe('relativeToFolder', () => {
  it('returns the path inside the folder', () => {
    expect(relativeToFolder('/a/b/src/x.ts', '/a/b')).toBe('src/x.ts')
    expect(relativeToFolder('C:\\a\\src\\x.ts', 'C:\\a\\')).toBe('src/x.ts')
  })

  it('returns null outside the folder, including a sibling with the same prefix', () => {
    expect(relativeToFolder('/a/bc/x.ts', '/a/b')).toBeNull()
    expect(relativeToFolder(null, '/a/b')).toBeNull()
  })
})

describe('folderName', () => {
  it('takes the last segment on either platform', () => {
    expect(folderName('/a/novapad/')).toBe('novapad')
    expect(folderName('C:\\work\\app')).toBe('app')
  })
})
