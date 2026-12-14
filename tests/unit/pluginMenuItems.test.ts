import { describe, it, expect } from 'vitest'
import { mergeMenuItems } from '../../src/renderer/src/utils/pluginMenuItems'

// The renderer's plugin menu items come from two sources: the list fetched from main once the
// window is ready (items added during start-up loading) and 'plugin:add-menu-item' pushes for
// plugins activated later. Together they must list each item once.

const TERMINAL = { pluginName: 'pwsh-terminal', label: 'PowerShell Terminal' }
const SORT = { pluginName: 'pwsh-sort-lines', label: 'Sort Lines' }

describe('mergeMenuItems', () => {
  it('adds the items the menu does not have yet, keeping their order', () => {
    expect(mergeMenuItems([], [TERMINAL, SORT])).toEqual([TERMINAL, SORT])
  })

  it('lists an item once when it was both pushed and fetched', () => {
    expect(mergeMenuItems([TERMINAL], [{ ...TERMINAL }, SORT])).toEqual([TERMINAL, SORT])
  })

  it('keeps two plugins that use the same label apart', () => {
    const other = { pluginName: 'other', label: TERMINAL.label }
    expect(mergeMenuItems([TERMINAL], [other])).toEqual([TERMINAL, other])
  })
})
