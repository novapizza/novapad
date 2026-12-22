import { useConfigStore } from '../../store/configStore'
import { useUIStore } from '../../store/uiStore'
import { Group } from '../nova/SettingsRows'
import { chooseImported, choosePreset } from '../../lib/colourScheme'
import { useWindowPicks } from '../../lib/themePicks'
import { modeOf, presetsFor, synFor, type ThemeMode } from '../../utils/themes'
import { DEFAULTS } from '../../lib/theme-colors'
import { PresetCard } from './ThemeMock'
import { OpenVsxBrowser } from './OpenVsxBrowser'

/* Settings › Editor colours under Theme kind › VS Code theme: one theme for
   dark mode and one for light, each a grid of framed option cards (the
   bundled themes, plus the mode's import when there is one). Choosing a
   card switches to its mode; the top bar's theme button moves between the
   two. The theme sets every colour, so there are no role rows here. */

const GROUPS: { mode: ThemeMode; label: string }[] = [
  { mode: 'dark', label: 'Dark theme' },
  { mode: 'light', label: 'Light theme' },
]

export function VscodeThemeSection() {
  const onScreen: ThemeMode = modeOf(useUIStore((s) => s.theme))
  const colours = useConfigStore((s) => s.vscodeColours)
  const picks = useWindowPicks()

  return (
    <div className="space-y-4">
      {GROUPS.map(({ mode, label }) => {
        const m = colours[mode]
        const imported = m.preset === 'novapad' && Object.keys(m.overrides).length > 0
        return (
          <Group key={mode}>
            <div className="px-3 py-2.5 space-y-2.5">
              <div className="min-h-[30px] flex items-center justify-between gap-6">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-fg">{label}</p>
                  <p className="mt-1 mb-0.5 text-[10px] font-medium text-fg-secondary">
                    {mode === onScreen ? 'On screen now.' : `Shown when you switch to ${mode} mode.`}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={label}>
                {presetsFor('vscode', mode).map((p) => (
                  <PresetCard
                    key={p.id}
                    name={p.name}
                    selected={m.preset === p.id}
                    syn={synFor(mode, { preset: p.id, overrides: {} }, picks[mode])}
                    styles={p.styles}
                    background={p.marks?.background}
                    foreground={DEFAULTS[mode].fg}
                    onPick={() => choosePreset('vscode', mode, p.id)}
                  />
                ))}
                {imported && (
                  <PresetCard
                    name={m.name ?? 'Imported theme'}
                    selected
                    syn={synFor(mode, m, picks[mode])}
                    styles={m.styles}
                    background={m.overrides.background}
                    foreground={DEFAULTS[mode].fg}
                    onPick={() => chooseImported(mode)}
                  />
                )}
              </div>
            </div>
          </Group>
        )
      })}
      <OpenVsxBrowser />
    </div>
  )
}
