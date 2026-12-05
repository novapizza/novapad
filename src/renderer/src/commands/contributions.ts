import { TOOLS } from '../components/Tools/tools'
import { EDITOR_PRESETS } from '../utils/themes'
import { applyEditorColours } from '../lib/themePicks'
import { useUIStore } from '../store/uiStore'
import { useConfigStore } from '../store/configStore'
import { usePluginStore } from '../store/pluginStore'
import { slugify } from './definitions'
import type { CommandDef } from './types'

/**
 * Commands generated at call time from metadata that already exists elsewhere:
 * the tool catalog, the editor-colour presets, the Settings sections, and
 * whatever menu items plugins have contributed.
 *
 * None of these carry a `defaultKey` (BR-009), so they never reach
 * `SHORTCUT_CATALOG` and never appear in the Shortcuts editor. Adding a tool or
 * a theme therefore needs no edit here.
 */

/** Settings sections (components/SettingsTab/SettingsTab.tsx). The ids
 *  `newDoc` and `shortcuts` predate the page; they stay so a saved command
 *  history still resolves. */
const SETTINGS_CATEGORIES: Array<{ id: string; section: string; label: string }> = [
  { id: 'general', section: 'general', label: 'General' },
  { id: 'editor', section: 'editor', label: 'Editor' },
  { id: 'appearance', section: 'appearance', label: 'Appearance' },
  { id: 'editor-colours', section: 'editor-colours', label: 'Editor colours' },
  { id: 'newDoc', section: 'new-files', label: 'New files' },
  { id: 'backup', section: 'backup', label: 'Backup and autosave' },
  { id: 'completion', section: 'completion', label: 'Auto-completion' },
  { id: 'shortcuts', section: 'keyboard', label: 'Keyboard' },
  { id: 'ai', section: 'ai', label: 'AI assistant' },
  { id: 'plugins', section: 'plugins', label: 'Plugins' },
  { id: 'release-notes', section: 'release-notes', label: 'Release notes' },
  { id: 'about', section: 'about', label: 'About' }
]

function toolCommands(): CommandDef[] {
  return TOOLS.map((t) => ({
    id: `tools.open.${t.id}`,
    label: t.label,
    section: 'Tools' as const,
    keywords: `${t.group} ${t.description}`,
    run: () => useUIStore.getState().openTool(t.id)
  }))
}

/** One command per editor-colour preset: switches to its mode and picks
 *  it (Settings › Editor colours). Light and dark alone are View › Toggle
 *  Theme. The ids keep the old theme ids where they existed. */
function themeCommands(): CommandDef[] {
  return (['dark', 'light'] as const).flatMap((mode) =>
    EDITOR_PRESETS[mode].map((p) => ({
      id: p.id === 'novapad' ? `theme.set.${mode}` : `theme.set.${p.id}`,
      label: p.id === 'novapad' ? `Editor colours › NovaPad (${mode === 'dark' ? 'dark' : 'light'})` : `Editor colours › ${p.name}`,
      section: 'Preferences' as const,
      keywords: `theme appearance colors colours syntax ${mode} ${p.name}`,
      run: () => {
        const cfg = useConfigStore.getState()
        const next = { ...cfg.editorColours, [mode]: { ...cfg.editorColours[mode], preset: p.id } }
        cfg.setProp('editorColours', next)
        applyEditorColours(next)
        cfg.setProp('theme', mode)
        useUIStore.getState().setTheme(mode)
      }
    }))
  )
}

function settingsCommands(): CommandDef[] {
  return SETTINGS_CATEGORIES.map((c) => ({
    id: `settings.open.${c.id}`,
    label: `Open Settings › ${c.label}`,
    section: 'Preferences' as const,
    keywords: `settings preferences ${c.label}`,
    run: () => useUIStore.getState().openSettings(c.section)
  }))
}

/**
 * Read from the store on every call, so entries appear and disappear with the
 * plugin's state. Both halves of the id are slugified: a plugin name or label
 * carrying spaces or punctuation must not produce a malformed or colliding id.
 * The `run` payload keeps the original strings — main-side validation of
 * `plugin:invoke-menu-click` is what decides whether they resolve.
 */
function pluginCommands(): CommandDef[] {
  const seen = new Set<string>()
  const out: CommandDef[] = []
  for (const { pluginName, label } of usePluginStore.getState().dynamicMenuItems) {
    const id = `plugin.${slugify(pluginName)}.${slugify(label)}`
    if (seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      label: `${pluginName} › ${label}`,
      section: 'Plugins',
      keywords: `plugin ${pluginName}`,
      run: () => window.api.send('plugin:invoke-menu-click', pluginName, label)
    })
  }
  return out
}

export function contributedCommands(): CommandDef[] {
  return [...toolCommands(), ...themeCommands(), ...settingsCommands(), ...pluginCommands()]
}
