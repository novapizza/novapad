import { useEffect, useState } from 'react'
import { Puzzle } from 'lucide-react'
import { usePluginStore, type PluginInfo, type PluginSettingField } from '../../store/pluginStore'
import { useEditorStore } from '../../store/editorStore'
import { useUIStore } from '../../store/uiStore'
import { Group, Row, Select, Toggle } from '../nova/SettingsRows'
import { EmptyState } from '../nova/Feedback'
import { BUTTON, TEXT_FIELD } from '../nova/button-classes'
import { Controls, FoldCaption, NumberField, ResetButton } from './parts'

/* Settings › Plugins (design/STYLEGUIDE.md › Settings; Jasper, 2026-12-05),
   in place of the Plugin manager tab and the Extensions category: a row
   per plugin with its switch and Details, its own settings folded under
   it, then Reload plugins, Install plugin… and Open plugins folder. */

export function PluginsSection() {
  const plugins = usePluginStore((s) => s.plugins)
  const pluginSettings = usePluginStore((s) => s.pluginSettings)
  const fetchPlugins = usePluginStore((s) => s.fetchPlugins)
  const fetchPluginSettings = usePluginStore((s) => s.fetchPluginSettings)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    void fetchPlugins()
    void fetchPluginSettings()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (key: string, action: () => Promise<unknown>, failure: string) => {
    setBusy(key)
    try {
      await action()
    } catch (err) {
      useUIStore.getState().addToast(failure, 'error', { detail: err })
    } finally {
      setBusy(null)
    }
  }

  const reloadAll = () => run('__reload', async () => {
    await window.api.plugin.reload()
    await fetchPlugins()
    await fetchPluginSettings()
  }, "Couldn't reload plugins")

  const install = () => run('__install', async () => {
    const added = await usePluginStore.getState().installPlugin()
    if (added) {
      await fetchPluginSettings()
      useUIStore.getState().addToast(`${added.name} installed`, 'success')
    }
  }, "Couldn't install plugin")

  // The plugins folder sits in the app's data folder: show it in Finder or
  // Explorer (a plugin inside it, selected, when there is one).
  const openFolder = () => run('__folder', async () => {
    const first = plugins[0]?.dirPath
    if (first) { await window.api.file.reveal(first); return }
    const configDir = (await window.api.config.getDir()) as string
    const sep = configDir.includes('\\') ? '\\' : '/'
    await window.api.file.reveal(configDir.replace(/[\\/]config$/, '') + sep + 'plugins')
  }, "Couldn't open plugins folder")

  return (
    <div className="space-y-4" data-testid="plugin-manager-tab">
      {plugins.length === 0 ? (
        <Group>
          <div data-testid="plugin-empty-state"><EmptyState icon={Puzzle} label="No plugins yet" /></div>
        </Group>
      ) : (
        <Group>
          {plugins.map((p) => (
            <PluginRow
              key={p.name}
              plugin={p}
              fields={p.enabled ? pluginSettings[p.name]?.fields ?? [] : []}
              busy={busy === p.name}
              onToggle={(on) => run(p.name, () => (on ? usePluginStore.getState().enablePlugin(p.name) : usePluginStore.getState().disablePlugin(p.name)).then(() => fetchPluginSettings()), on ? `Couldn't turn on ${p.name}` : `Couldn't turn off ${p.name}`)}
            />
          ))}
        </Group>
      )}
      <div className="flex items-center gap-3">
        <button type="button" className={BUTTON} onClick={() => void reloadAll()} disabled={busy === '__reload'}>
          Reload plugins
        </button>
        <button type="button" className={BUTTON} onClick={() => void install()} disabled={busy === '__install'} data-testid="plugin-install-btn">
          Install plugin…
        </button>
        <button type="button" className={BUTTON} onClick={() => void openFolder()}>
          Open plugins folder
        </button>
      </div>
    </div>
  )
}

function PluginRow({ plugin, fields, busy, onToggle }: {
  plugin: PluginInfo
  fields: PluginSettingField[]
  busy: boolean
  onToggle: (on: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const meta = [plugin.version && `Version ${plugin.version}`, plugin.author].filter(Boolean).join(', ')
  return (
    <div data-testid={`plugin-row-${plugin.name}`}>
      <Row
        label={plugin.name}
        description={plugin.error ? <span className="text-danger-text">{plugin.error}</span> : meta || undefined}
      >
        <Controls>
          <button
            type="button"
            className={BUTTON}
            onClick={() => {
              // The tab opens under the Settings page: close the page to show it.
              useEditorStore.getState().openPluginDetailTab(plugin.name, plugin.name)
              useUIStore.getState().closeSettings()
            }}
          >
            Details
          </button>
          <Toggle label={`Use ${plugin.name}`} checked={plugin.enabled} disabled={busy} onChange={onToggle} />
        </Controls>
      </Row>
      {fields.length > 0 && (
        <div className="px-3 pb-2.5">
          <FoldCaption open={open} onToggle={() => setOpen((o) => !o)}>Settings</FoldCaption>
          {open && (
            <Group>
              {fields.map((f) => <PluginSettingRow key={f.key} pluginName={plugin.name} field={f} />)}
            </Group>
          )}
        </div>
      )}
    </div>
  )
}

/** A plugin's own setting, drawn with the same rows: toggle, text field,
 *  number field, select. */
function PluginSettingRow({ pluginName, field }: { pluginName: string; field: PluginSettingField }) {
  const value = usePluginStore((s) => s.pluginConfigs[pluginName]?.[field.key])
  const setPluginConfig = usePluginStore((s) => s.setPluginConfig)
  const current = value ?? field.default
  const set = (v: unknown) => setPluginConfig(pluginName, field.key, v)
  const changed = current !== field.default && field.default !== undefined
  const reset = changed ? <ResetButton label={field.label} onClick={() => set(field.default)} /> : null

  return (
    <Row label={field.label} description={field.description}>
      <Controls>
        {reset}
        {field.type === 'boolean' && (
          <Toggle label={field.label} checked={Boolean(current)} onChange={set} />
        )}
        {field.type === 'string' && (
          <input
            type="text"
            className={`${TEXT_FIELD} w-48`}
            value={String(current ?? '')}
            aria-label={field.label}
            onChange={(e) => set(e.target.value)}
          />
        )}
        {field.type === 'number' && (
          <NumberField
            label={field.label}
            value={Number(current ?? 0)}
            min={field.min ?? Number.MIN_SAFE_INTEGER}
            max={field.max ?? Number.MAX_SAFE_INTEGER}
            integer={false}
            onCommit={set}
          />
        )}
        {field.type === 'select' && (
          <Select
            label={field.label}
            value={String(current ?? '')}
            onChange={(v) => set(field.options?.find((o) => String(o.value) === v)?.value ?? v)}
            options={(field.options ?? []).map((o) => ({ value: String(o.value), label: o.label }))}
          />
        )}
      </Controls>
    </Row>
  )
}
