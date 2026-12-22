import { describe, it, expect } from 'vitest'
import { activityLines, folderName, relativeToFolder, resolveContextMode } from '../../src/renderer/src/utils/aiProjectContext'

describe('resolveContextMode', () => {
  it('uses the panel choice, else the default', () => {
    expect(resolveContextMode(null, 'auto', true)).toBe('auto')
    expect(resolveContextMode('none', 'auto', true)).toBe('none')
  })

  it('uses Project only while a folder is open with a provider that can read it', () => {
    expect(resolveContextMode('project', 'auto', true)).toBe('project')
    expect(resolveContextMode('project', 'selection', false)).toBe('selection')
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

describe('activityLines', () => {
  it('lists each file and search once, in order', () => {
    expect(
      activityLines([
        { kind: 'list', target: '**/*' },
        { kind: 'read', target: 'a.ts' },
        { kind: 'read', target: 'a.ts' },
        { kind: 'search', target: 'foo' }
      ])
    ).toEqual(['Listed **/*', 'Read a.ts', 'Searched for foo'])
  })
})
