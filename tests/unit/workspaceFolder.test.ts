import { describe, it, expect, vi } from 'vitest'
import { WorkspaceFolder } from '../../src/main/plugins/workspaceFolder'

describe('WorkspaceFolder', () => {
  it('starts with no folder', () => {
    expect(new WorkspaceFolder().get()).toBeNull()
  })

  it('caches the pushed folder and tells listeners', () => {
    const folder = new WorkspaceFolder()
    const cb = vi.fn()
    folder.onDidChange('p', cb)

    folder.set('C:/work')
    expect(folder.get()).toBe('C:/work')
    expect(cb).toHaveBeenLastCalledWith('C:/work')

    folder.set(null)
    expect(folder.get()).toBeNull()
    expect(cb).toHaveBeenLastCalledWith(null)
  })

  it.each([42, {}, ['C:/x'], undefined, ''])('ignores the invalid push %j', (value) => {
    const folder = new WorkspaceFolder()
    folder.set('C:/work')
    const cb = vi.fn()
    folder.onDidChange('p', cb)

    folder.set(value)

    expect(folder.get()).toBe('C:/work')
    expect(cb).not.toHaveBeenCalled()
  })

  it('stops calling a listener after its unsubscribe', () => {
    const folder = new WorkspaceFolder()
    const cb = vi.fn()
    const unsubscribe = folder.onDidChange('p', cb)
    unsubscribe()
    folder.set('C:/work')
    expect(cb).not.toHaveBeenCalled()
  })

  it('drops only the listeners of a removed plugin', () => {
    const folder = new WorkspaceFolder()
    const gone = vi.fn()
    const kept = vi.fn()
    folder.onDidChange('gone', gone)
    folder.onDidChange('kept', kept)

    folder.removeOwner('gone')
    folder.set('C:/work')

    expect(gone).not.toHaveBeenCalled()
    expect(kept).toHaveBeenCalledWith('C:/work')
  })

  it('keeps calling other listeners when one throws', () => {
    const folder = new WorkspaceFolder()
    const kept = vi.fn()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    folder.onDidChange('bad', () => { throw new Error('boom') })
    folder.onDidChange('good', kept)

    folder.set('C:/work')

    expect(kept).toHaveBeenCalledWith('C:/work')
  })
})
