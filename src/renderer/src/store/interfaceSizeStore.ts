import { create } from 'zustand'

/** The interface size main keeps (Settings › Appearance › Choose interface
 *  size), mirrored for the Settings row and the View menu. Main is the owner:
 *  this only reads it and follows 'interface-size:changed'. */
interface InterfaceSizeState {
  size: number
}

export const useInterfaceSizeStore = create<InterfaceSizeState>(() => ({ size: 1 }))

let started = false

/** Start following main's value once per window. */
export function followInterfaceSize(): void {
  if (started) return
  started = true
  void window.api.interfaceSize.get().then((size) => useInterfaceSizeStore.setState({ size }))
  window.api.on('interface-size:changed', (size) => {
    if (typeof size === 'number') useInterfaceSizeStore.setState({ size })
  })
}
