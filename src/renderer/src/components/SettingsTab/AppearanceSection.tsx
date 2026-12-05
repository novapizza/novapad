import { useEffect, useRef } from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { useConfigStore, type AppConfig } from '../../store/configStore'
import { Group, Row, Toggle } from '../nova/SettingsRows'
import { Segmented } from '../nova/Segmented'
import { ColorSwatches } from '../nova/ColorSwatches'
import { Icon } from '../nova/Icon'
import { ICON_BUTTON } from '../nova/button-classes'
import { ACCENT_PRESETS, DARK_BASE_PRESETS, DEFAULTS, LIGHT_BASE_PRESETS, clampAccent, clampBase, type ThemePicks } from '../../lib/theme-colors'
import { previewPick, setPick, useThemePicks } from '../../lib/themePicks'
import { modeOf, type ThemeMode } from '../../utils/themes'
import { runCommand } from '../../commands/registry'
import { Controls, ResetButton, ToggleRow } from './parts'

/* Settings › Appearance (design/STYLEGUIDE.md › Settings): Nova's custom
   themes as NovaFinder and NovaGitX built them (copied from NovaFinder's
   SettingsPage AppearancePage), then the window's own switches. */

const PRESET_NAMES = ['Blue', 'Cyan', 'Green', 'Orange', 'Pink']
const named = (values: string[]) => values.map((value, i) => ({ value, name: PRESET_NAMES[i] }))
const ACCENT_SWATCHES = named(ACCENT_PRESETS)
const LIGHT_BASE_SWATCHES = named(LIGHT_BASE_PRESETS)
const DARK_BASE_SWATCHES = named(DARK_BASE_PRESETS)
const clampLight = (hex: string) => clampBase(hex, 'light')
const clampDark = (hex: string) => clampBase(hex, 'dark')

/** Electron's zoom level as a percentage (each level is 20%). */
const zoomPercent = (level: number) => Math.round(Math.pow(1.2, level) * 100)

export function AppearanceSection() {
  const theme = useUIStore((s) => s.theme)
  const mode: ThemeMode = modeOf(theme)
  const showThemeButton = useUIStore((s) => s.showThemeButton)
  const setShowThemeButton = useUIStore((s) => s.setShowThemeButton)
  const showToolbar = useUIStore((s) => s.showToolbar)
  const showStatusBar = useUIStore((s) => s.showStatusBar)
  const renderWhitespace = useConfigStore((s) => s.renderWhitespace)
  const zoomLevel = useConfigStore((s) => s.windowZoomLevel)
  const setProp = useConfigStore((s) => s.setProp)
  const picks = useThemePicks()

  // The Custom picker's drag restyles live at most once a frame; the
  // release saves (NovaFinder's AppearancePage).
  const frame = useRef<number | null>(null)
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current) }, [])
  const preview = (key: keyof ThemePicks, hex: string) => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      previewPick(key, hex)
    })
  }
  const save = (key: keyof ThemePicks) => (value: string | null) => {
    if (frame.current !== null) { cancelAnimationFrame(frame.current); frame.current = null }
    setPick(key, value)
  }

  return (
    <Group>
      <Row label="Show theme button" description="Switches light and dark in the top bar.">
        <Controls>
          {!showThemeButton && <ResetButton label="Show theme button" onClick={() => setShowThemeButton(true)} />}
          <Toggle label="Show theme button" checked={showThemeButton} onChange={setShowThemeButton} />
        </Controls>
      </Row>
      {!showThemeButton && (
        <Row label="Choose theme">
          <Segmented<ThemeMode>
            value={mode}
            onChange={(m) => { if (m !== mode) runCommand('prefs.toggleTheme') }}
            options={[{ key: 'light', label: 'Light' }, { key: 'dark', label: 'Dark' }]}
          />
        </Row>
      )}
      <Row label="Choose accent" description="Selected items, on states and main buttons.">
        <Controls>
          {picks.accent !== null && <ResetButton label="Choose accent" onClick={() => setPick('accent', null)} />}
          <ColorSwatches
            kind="accent"
            label="accent"
            value={picks.accent}
            defaultColor={DEFAULTS.dark.accent}
            presets={ACCENT_SWATCHES}
            clamp={clampAccent}
            onChange={save('accent')}
            onPreview={(hex) => preview('accent', hex)}
          />
        </Controls>
      </Row>
      {mode === 'light' ? (
        <Row label="Choose light base" description="Tints the window in light mode.">
          <Controls>
            {picks.lightBase !== null && <ResetButton label="Choose light base" onClick={() => setPick('lightBase', null)} />}
            <ColorSwatches
              kind="light"
              label="light base"
              value={picks.lightBase}
              defaultColor={DEFAULTS.light.background}
              presets={LIGHT_BASE_SWATCHES}
              clamp={clampLight}
              onChange={save('lightBase')}
              onPreview={(hex) => preview('lightBase', hex)}
            />
          </Controls>
        </Row>
      ) : (
        <Row label="Choose dark base" description="Tints the window in dark mode.">
          <Controls>
            {picks.darkBase !== null && <ResetButton label="Choose dark base" onClick={() => setPick('darkBase', null)} />}
            <ColorSwatches
              kind="dark"
              label="dark base"
              value={picks.darkBase}
              defaultColor={DEFAULTS.dark.background}
              presets={DARK_BASE_SWATCHES}
              clamp={clampDark}
              onChange={save('darkBase')}
              onPreview={(hex) => preview('darkBase', hex)}
            />
          </Controls>
        </Row>
      )}
      <Row label="Show whitespace" description="Which spaces and tabs the editor marks.">
        <Controls>
          {renderWhitespace !== 'none' && <ResetButton label="Show whitespace" onClick={() => setProp('renderWhitespace', 'none')} />}
          <Segmented<AppConfig['renderWhitespace']>
            value={renderWhitespace}
            onChange={(v) => setProp('renderWhitespace', v)}
            options={[
              { key: 'none', label: 'None' },
              { key: 'boundary', label: 'Boundary' },
              { key: 'all', label: 'All' },
            ]}
          />
        </Controls>
      </Row>
      {/* The View menu's toggles: the store syncs them with the menu. */}
      <ToggleRow
        label="Show toolbar"
        checked={showToolbar}
        def
        onChange={(v) => useUIStore.getState().setShowToolbar(v)}
      />
      <ToggleRow
        label="Show status bar"
        checked={showStatusBar}
        def
        onChange={(v) => useUIStore.getState().setShowStatusBar(v)}
      />
      <Row label="Zoom window" description="Scales the whole window, editor included.">
        <Controls>
          {zoomLevel !== 0 && <ResetButton label="Zoom window" onClick={() => runCommand('view.zoomReset')} />}
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => runCommand('view.zoomOut')} className={ICON_BUTTON} data-tip="Zoom out" aria-label="Zoom out">
              <Icon icon={ZoomOut} size={16} />
            </button>
            <span className="min-w-8 text-center text-[10px] font-medium text-fg-secondary tabular-nums">{zoomPercent(zoomLevel)}%</span>
            <button type="button" onClick={() => runCommand('view.zoomIn')} className={ICON_BUTTON} data-tip="Zoom in" aria-label="Zoom in">
              <Icon icon={ZoomIn} size={16} />
            </button>
          </div>
        </Controls>
      </Row>
    </Group>
  )
}
