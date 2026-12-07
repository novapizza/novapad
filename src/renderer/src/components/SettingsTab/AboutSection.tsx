import { RefreshCw } from 'lucide-react'
import { useUpdateStore } from '../../store/updateStore'
import { useConfigStore } from '../../store/configStore'
import { RELEASE_NOTES } from '../WhatsNewTab/releaseNotes'
import { Group, Row } from '../nova/SettingsRows'
import { Icon } from '../nova/Icon'
import { BUTTON, ICON_BUTTON } from '../nova/button-classes'
import { Controls, NewDot, ToggleRow } from './parts'

/* Settings › About (Nova › Updates and release notes; design/STYLEGUIDE.md ›
   Settings › About), as Lumia's About section: the version with its release
   date, what the updater found, and step by step with the user's consent:
   Check checks, Update downloads, Restart installs. Replaces the About
   dialog. */

/** A link to a web page (Nova › Buttons and controls › Links). */
const LINK = 'text-fg underline decoration-line-strong underline-offset-2 hover:decoration-fg cursor-pointer'

export function AboutSection({ installed }: { installed: string }) {
  const status = useUpdateStore((s) => s.status)
  const version = useUpdateStore((s) => s.version)
  const capable = useUpdateStore((s) => s.capable)
  const autoUpdate = useConfigStore((s) => s.autoUpdate)
  const setProp = useConfigStore((s) => s.setProp)
  const date = RELEASE_NOTES.find((r) => r.version === installed)?.date

  // What the updater found, as the version row's description. Nothing until
  // a check has said so (none after a failed check, none in dev builds).
  const found = version && (status === 'available' || status === 'downloading' || status === 'downloaded')
  const description = !capable ? undefined
    : found ? `Version ${version} ${status === 'available' ? 'is available' : status === 'downloading' ? 'is downloading' : 'is ready'}`
    : status === 'checking' ? 'Checking for updates…'
    : status === 'latest' ? 'Latest version'
    : undefined

  const { check, download, install } = useUpdateStore.getState()

  return (
    <Group>
      <Row label={installed ? `Version ${installed}${date ? `, released ${date}` : ''}` : 'Version'} description={description}>
        <Controls>
          {/* Check now instead of waiting for the next 4-hourly check. Not
              while an update downloads or waits for Restart, and only in
              installed builds that can update themselves. */}
          {capable && status !== 'downloading' && status !== 'downloaded' && (
            <button
              type="button"
              onClick={check}
              disabled={status === 'checking'}
              className={ICON_BUTTON}
              data-tip="Check"
              aria-label="Check for updates"
            >
              <Icon icon={RefreshCw} size={16} className={status === 'checking' ? 'animate-spin' : ''} />
            </button>
          )}
          {capable && found && (status === 'downloading' ? (
            <button type="button" disabled className={BUTTON}>Updating…</button>
          ) : (
            <button type="button" onClick={status === 'downloaded' ? install : download} className={`${BUTTON} relative`}>
              {status === 'downloaded' ? 'Restart' : 'Update'}
              <NewDot className="absolute top-1 right-1" />
            </button>
          ))}
          {/* Latest version: Update shown disabled, so the button's place
              reads the same in every state. */}
          {capable && !found && status === 'latest' && (
            <button type="button" disabled className={BUTTON}>Update</button>
          )}
        </Controls>
      </Row>
      {capable && (
        <ToggleRow
          label="Auto-update NovaPad"
          description="Downloads updates by itself and installs them when you quit."
          checked={autoUpdate}
          def={false}
          onChange={(v) => {
            setProp('autoUpdate', v)
            void window.api.update.setAuto(v)
          }}
        />
      )}
      <Row
        label="Read licences"
        description={
          <span className="flex items-center gap-3">
            <a className={LINK} href="https://github.com/novapizza/novapad/blob/master/LICENSE" target="_blank" rel="noreferrer">NovaPad (MIT)</a>
            <a className={LINK} href="https://lucide.dev/license" target="_blank" rel="noreferrer">Lucide icons (ISC)</a>
          </span>
        }
      />
    </Group>
  )
}
