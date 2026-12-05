import { useEffect, useState } from 'react'
import { File as FileIcon, FilePlus, FileText, FolderOpen, Settings } from 'lucide-react'
import { useConfigStore } from '../../store/configStore'
import { useUIStore } from '../../store/uiStore'
import { runCommand } from '../../commands/registry'
import { Icon } from '../nova/Icon'
import { ACCENT_BUTTON, BUTTON } from '../nova/button-classes'
import logoUrl from '../../assets/logo-mark.svg'

interface WelcomeScreenProps {
  onNewFile: () => void
  onOpenFile: () => void
  onOpenRecent: (paths: string[]) => void
}

/**
 * No tab open (design/STYLEGUIDE.md › Welcome): an empty state centred on
 * the content layer, the ways in as one row of buttons, recent files below as
 * Nova list rows. Copied from NovaGitX's pages/Welcome.tsx.
 */
export function WelcomeScreen({ onNewFile, onOpenFile, onOpenRecent }: WelcomeScreenProps) {
  const { maxRecentFiles } = useConfigStore()
  const [recents, setRecents] = useState<string[]>([])

  useEffect(() => {
    window.api.file.getRecents().then((files: string[]) => {
      setRecents(files.slice(0, Math.min(maxRecentFiles, 8)))
    })
  }, [maxRecentFiles])

  return (
    <div className="w-full h-full overflow-y-auto bg-content" data-testid="welcome-screen">
      <div className="min-h-full flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-[520px] flex flex-col items-center gap-10">
          <div className="flex flex-col items-center gap-3">
            <img src={logoUrl} alt="" className="w-12 h-12" draggable={false} />
            <h1 className="text-sm font-semibold text-fg">NovaPad</h1>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button type="button" onClick={onNewFile} className={ACCENT_BUTTON}>
                <Icon icon={FilePlus} size={16} />
                New file
              </button>
              <button type="button" onClick={onOpenFile} className={BUTTON}>
                <Icon icon={FileIcon} size={16} />
                Open file…
              </button>
              <button type="button" onClick={() => runCommand('file.openFolder')} className={BUTTON}>
                <Icon icon={FolderOpen} size={16} />
                Open folder…
              </button>
              <button type="button" onClick={() => useUIStore.getState().openSettings()} className={BUTTON}>
                <Icon icon={Settings} size={16} />
                Settings
              </button>
            </div>
          </div>

          {recents.length > 0 && (
            <div className="w-full">
              <p className="mb-1.5 px-1 text-xs font-medium text-fg-secondary">Recent files</p>
              <div className="flex flex-col gap-2">
                {recents.map((fp) => {
                  const parts = fp.replace(/\\/g, '/').split('/')
                  const name = parts[parts.length - 1]
                  const dir = parts.slice(0, -1).join('/')
                  return (
                    <button
                      key={fp}
                      type="button"
                      onClick={() => onOpenRecent([fp])}
                      className="hover-overlay h-[52px] px-2.5 flex items-center gap-3 rounded-lg bg-toolbar ring-1 ring-inset ring-line text-left"
                      aria-label={`Open ${fp}`}
                    >
                      {/* Nova › Thumbnail tile: 36px, content well, a line ring. */}
                      <span className="w-9 h-9 shrink-0 flex items-center justify-center rounded-md bg-content ring-1 ring-inset ring-line text-fg-tertiary">
                        <Icon icon={FileText} size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] font-semibold text-fg truncate">{name}</span>
                        {dir && <span className="block mt-1 text-[10px] font-medium text-fg-secondary truncate">{dir}</span>}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
