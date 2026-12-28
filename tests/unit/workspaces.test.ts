import { describe, it, expect } from 'vitest'
import {
  addFolder,
  deleteWorkspace,
  isWorkspaceDirty,
  needsBackup,
  ownerRoot,
  parseWorkspaces,
  removeFolder,
  renameWorkspace,
  rootLabels,
  samePath,
  saveWorkspace,
  serializeWorkspaces,
  type SavedWorkspace
} from '../../src/renderer/src/utils/workspaces'

describe('samePath', () => {
  it('ignores slash style and trailing slash, case only when asked', () => {
    expect(samePath('C:\\a\\b', 'c:/a/b/', true)).toBe(true)
    expect(samePath('/a/B', '/a/b', false)).toBe(false)
    expect(samePath('/a/b/', '/a/b', false)).toBe(true)
  })
})

describe('parseWorkspaces', () => {
  it('treats missing or corrupt input as an empty list', () => {
    expect(parseWorkspaces(null)).toEqual([])
    expect(parseWorkspaces('{bad')).toEqual([])
    expect(parseWorkspaces('[]')).toEqual([])
    expect(parseWorkspaces('{"version":1}')).toEqual([])
  })

  it('drops invalid entries and keeps valid ones', () => {
    const raw =
      '{"version":1,"workspaces":[{"id":"a","name":"A","folders":["C:/x"]},{"name":1},{"id":"b","name":"B","folders":[1]}]}'
    expect(parseWorkspaces(raw)).toEqual([{ id: 'a', name: 'A', folders: ['C:/x'] }])
  })

  it('round-trips through serializeWorkspaces', () => {
    const list: SavedWorkspace[] = [
      { id: 'a', name: 'A', folders: ['C:\\x', 'C:\\y'] },
      { id: 'b', name: 'B', folders: ['/z'] }
    ]
    const text = serializeWorkspaces(list)
    expect(JSON.parse(text).version).toBe(1)
    expect(parseWorkspaces(text)).toEqual(list)
  })
})

describe('addFolder / removeFolder', () => {
  it('does not add the same folder twice', () => {
    expect(addFolder(['C:\\a'], 'c:/a/', true)).toEqual({ added: false, folders: ['C:\\a'] })
  })

  it('is case-sensitive when ci is false', () => {
    expect(addFolder(['/a'], '/A', false)).toEqual({ added: true, folders: ['/a', '/A'] })
  })

  it('removes a folder whatever its slash style', () => {
    expect(removeFolder(['C:/a', 'C:/b'], 'c:\\a', true)).toEqual(['C:/b'])
  })
})

describe('saveWorkspace', () => {
  it('adds a new workspace with a trimmed name', () => {
    const r = saveWorkspace([], { name: '  Proj ', folders: ['/a'] }, () => 'id1')
    expect(r).toEqual({ id: 'id1', list: [{ id: 'id1', name: 'Proj', folders: ['/a'] }] })
  })

  it('rejects an empty name', () => {
    expect(saveWorkspace([], { name: '   ', folders: ['/a'] }, () => 'id1')).toHaveProperty('error')
  })

  it('rejects a new workspace whose name is taken (case-insensitive)', () => {
    const list = [{ id: 'x', name: 'Proj', folders: ['/a'] }]
    expect(saveWorkspace(list, { name: 'proj', folders: ['/b'] }, () => 'id1')).toHaveProperty('error')
  })

  it('updates an existing workspace in place', () => {
    const list = [
      { id: 'x', name: 'Proj', folders: ['/a'] },
      { id: 'y', name: 'Other', folders: ['/o'] }
    ]
    const r = saveWorkspace(list, { id: 'x', name: 'Proj', folders: ['/a', '/b'] }, () => 'new')
    expect(r).toEqual({
      id: 'x',
      list: [
        { id: 'x', name: 'Proj', folders: ['/a', '/b'] },
        { id: 'y', name: 'Other', folders: ['/o'] }
      ]
    })
  })
})

describe('renameWorkspace / deleteWorkspace', () => {
  const list = [
    { id: 'x', name: 'Proj', folders: ['/a'] },
    { id: 'y', name: 'Other', folders: ['/o'] }
  ]

  it('rejects an empty name or a name another workspace has', () => {
    expect(renameWorkspace(list, 'x', '  ')).toHaveProperty('error')
    expect(renameWorkspace(list, 'x', 'other')).toHaveProperty('error')
  })

  it('accepts its own name and trims', () => {
    expect(renameWorkspace(list, 'x', ' proj ')).toEqual({
      list: [{ id: 'x', name: 'proj', folders: ['/a'] }, list[1]]
    })
  })

  it('deletes by id', () => {
    expect(deleteWorkspace(list, 'x')).toEqual([list[1]])
  })
})

describe('rootLabels', () => {
  it('uses the basename, adding the parent when two roots share it', () => {
    expect(rootLabels(['/x/a/src', '/y/b/src', '/z/lib'])).toEqual(['src — a', 'src — b', 'lib'])
  })

  it('handles Windows paths and drive roots', () => {
    expect(rootLabels(['C:\\a\\src', 'D:\\b\\src\\', 'C:\\'])).toEqual(['src — a', 'src — b', 'C:'])
  })
})

describe('isWorkspaceDirty', () => {
  const saved = { id: 'x', name: 'P', folders: ['/a', '/b'] }
  it('is dirty with no saved workspace', () => {
    expect(isWorkspaceDirty(undefined, ['/a'], false)).toBe(true)
  })
  it('is clean with the same folders', () => {
    expect(isWorkspaceDirty(saved, ['/a/', '/b'], false)).toBe(false)
  })
  it('is dirty when reordered or changed', () => {
    expect(isWorkspaceDirty(saved, ['/b', '/a'], false)).toBe(true)
    expect(isWorkspaceDirty(saved, ['/a'], false)).toBe(true)
  })
})

describe('needsBackup', () => {
  it('is false for a missing file or a fully valid one', () => {
    expect(needsBackup(null)).toBe(false)
    expect(needsBackup(serializeWorkspaces([{ id: 'a', name: 'A', folders: ['/a'] }]))).toBe(false)
  })
  it('is true when parsing would lose data', () => {
    expect(needsBackup('')).toBe(true)
    expect(needsBackup('{bad')).toBe(true)
    expect(needsBackup('[]')).toBe(true)
    expect(needsBackup('{"version":2,"workspaces":[]}')).toBe(true)
    expect(needsBackup('{"version":1,"workspaces":[{"id":"a","name":"A","folders":["/a"]},{"name":1}]}')).toBe(true)
  })
})

describe('ownerRoot', () => {
  it('picks the deepest root holding the path', () => {
    const roots = ['C:\\w', 'C:\\w\\inner', 'D:/other']
    expect(ownerRoot(roots, 'c:/w/inner/x/y.txt', true)).toBe('C:\\w\\inner')
    expect(ownerRoot(roots, 'C:\\w\\a', true)).toBe('C:\\w')
    expect(ownerRoot(roots, 'C:\\w', true)).toBe('C:\\w')
    expect(ownerRoot(roots, 'C:\\wx\\a', true)).toBeNull()
  })
})
