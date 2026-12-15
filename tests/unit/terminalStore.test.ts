import { beforeEach, describe, expect, it } from 'vitest'
import { isPageOpen, useUIStore } from '../../src/renderer/src/store/uiStore'

const initial = useUIStore.getState()
const ui = () => useUIStore.getState()

beforeEach(() => useUIStore.setState(initial, true))

describe('toggleTerminal', () => {
  it('opens the terminal with the keyboard, then closes it', () => {
    ui().toggleTerminal()
    expect(ui()).toMatchObject({ terminalOpen: true, activeBottomPanel: 'terminal', terminalFocusNonce: 1 })

    ui().toggleTerminal()
    expect(ui()).toMatchObject({ terminalOpen: false, terminalFocusNonce: 1 })
  })

  it('brings a terminal docked behind Find results forward instead of closing it', () => {
    useUIStore.setState({ terminalOpen: true, showBottomPanel: true, activeBottomPanel: 'findResults' })

    ui().toggleTerminal()

    expect(ui()).toMatchObject({ terminalOpen: true, activeBottomPanel: 'terminal', terminalFocusNonce: 1 })
  })

  it.each(['right', 'floating'] as const)('closes a %s terminal while Find results show at the bottom', (placement) => {
    useUIStore.setState({
      terminalOpen: true,
      terminalPlacement: placement,
      showBottomPanel: true,
      activeBottomPanel: 'findResults'
    })

    ui().toggleTerminal()

    expect(ui().terminalOpen).toBe(false)
  })

  it.each([
    ['Settings', { settingsOpen: true }],
    ['full-screen preview', { showPreview: true, previewFullscreen: true }],
    ['Transform', { transformOpen: true }],
    ['Compare', { compareOpen: true }],
    ['the CSV table', { csvViewerOpen: true }]
  ])('does nothing under %s', (_page, page) => {
    for (const terminalOpen of [false, true]) {
      useUIStore.setState({ ...page, terminalOpen })
      const before = ui()

      ui().toggleTerminal()

      expect(ui()).toEqual(before)
      expect(isPageOpen(before)).toBe(true) // The palette leaves the command out by this.
    }
  })

  it('works beside a preview that is not full screen', () => {
    useUIStore.setState({ showPreview: true })

    ui().toggleTerminal()

    expect(ui().terminalOpen).toBe(true)
  })
})

describe('restoreTerminal', () => {
  const bounds = { x: 10, y: 60, width: 400, height: 300 }

  it('keeps a closed terminal closed, at its saved place', () => {
    ui().restoreTerminal({ open: false, placement: 'floating', bounds })

    expect(ui()).toMatchObject({ terminalOpen: false, terminalPlacement: 'floating', terminalBounds: bounds })
  })

  it('opens one that was open without taking the keyboard', () => {
    ui().restoreTerminal({ open: true, placement: 'right', bounds: null })

    expect(ui()).toMatchObject({ terminalOpen: true, terminalPlacement: 'right', terminalFocusNonce: 0 })
  })
})
