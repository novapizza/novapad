import { PanelBottom, PanelRight, PictureInPicture2 } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { Segmented } from '../nova/Segmented'

/** Where the terminal sits: docked at the bottom or the right, or floating in the window. */
export function TerminalPlacementControl() {
  const placement = useUIStore((s) => s.terminalPlacement)
  const setPlacement = useUIStore((s) => s.setTerminalPlacement)
  return (
    <Segmented
      value={placement}
      onChange={setPlacement}
      options={[
        { key: 'bottom', icon: PanelBottom, title: 'Dock bottom' },
        { key: 'right', icon: PanelRight, title: 'Dock right' },
        { key: 'floating', icon: PictureInPicture2, title: 'Float' }
      ]}
    />
  )
}
