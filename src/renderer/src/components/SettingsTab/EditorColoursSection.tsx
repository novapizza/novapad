import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useUIStore } from '../../store/uiStore'
import { useConfigStore } from '../../store/configStore'
import { Group, Row } from '../nova/SettingsRows'
import { ColorPicker } from '../nova/ColorPicker'
import { swatchClass, swatchFill } from '../../lib/swatch'
import { applyEditorColours, useThemePicks } from '../../lib/themePicks'
import {
  EDITOR_PRESETS, MARK_CSS, contentFor, ensureContrast, modeOf, synFor,
  type EditorColours, type EditorRole, type MarkRole, type PresetId, type SynRole, type ThemeMode,
} from '../../utils/themes'
import { readRole } from '../../utils/monacoThemes'
import { EditorMock } from './ThemeMock'
import { Controls, ResetButton } from './parts'

/* Settings › Editor colours (design/STYLEGUIDE.md › Settings; Jasper,
   2026-12-05): for the mode on screen, a preset (a grid of framed option
   cards), then every text style and editor mark as a row with one swatch.
   Saved in config.json per mode (preset + changed roles); applied as the
   syn-* and mark roles, so Monaco, the JSON preview and Markdown code
   follow (lib/themePicks.ts applyEditorColours). */

const TEXT_STYLES: { role: SynRole; label: string; sample: string }[] = [
  { role: 'keyword', label: 'Keywords', sample: 'if else return' },
  { role: 'string', label: 'Strings', sample: '"hello"' },
  { role: 'number', label: 'Numbers', sample: '42 3.14' },
  { role: 'literal', label: 'Literals', sample: 'true false null' },
  { role: 'comment', label: 'Comments', sample: '// a note' },
  { role: 'type', label: 'Types', sample: 'string Date' },
  { role: 'function', label: 'Functions', sample: 'parse() print()' },
  { role: 'punctuation', label: 'Punctuation', sample: '{ } ( ) ; ,' },
]

const MARKS: { role: MarkRole; label: string }[] = [
  { role: 'selection', label: 'Selection' },
  { role: 'find-match', label: 'Find matches' },
  { role: 'find-match-current', label: 'Current match' },
  { role: 'line', label: 'Current line' },
  { role: 'bookmark', label: 'Bookmarks' },
]

export function EditorColoursSection() {
  const mode: ThemeMode = modeOf(useUIStore((s) => s.theme))
  const colours = useConfigStore((s) => s.editorColours)
  const setProp = useConfigStore((s) => s.setProp)
  const picks = useThemePicks()
  const m = colours[mode]

  const save = (next: EditorColours) => {
    setProp('editorColours', next)
    applyEditorColours(next)
  }
  const withMode = (patch: Partial<EditorColours[ThemeMode]>): EditorColours => ({ ...colours, [mode]: { ...m, ...patch } })
  const setPreset = (preset: PresetId) => save(withMode({ preset }))
  const setRole = (role: EditorRole, hex: string | null) => {
    const overrides = { ...m.overrides }
    if (hex) overrides[role] = hex
    else delete overrides[role]
    save(withMode({ overrides }))
  }
  // The picker being dragged: restyle live at most once a frame, no save.
  const frame = useRef<number | null>(null)
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current) }, [])
  const preview = (role: EditorRole, hex: string) => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      applyEditorColours(withMode({ overrides: { ...m.overrides, [role]: hex } }), false)
    })
  }
  const pick = (role: EditorRole) => (hex: string) => {
    if (frame.current !== null) { cancelAnimationFrame(frame.current); frame.current = null }
    setRole(role, hex)
  }

  // Text colours keep 4.5:1 on the editor's fill (Nova › Colour ›
  // Contrast minimums): the picker offers only those.
  const content = contentFor(mode, picks)
  const clampText = useCallback((hex: string) => ensureContrast(hex, content), [content])

  const presets = EDITOR_PRESETS[mode]
  const label = mode === 'dark' ? 'Choose dark editor colours' : 'Choose light editor colours'

  return (
    <div className="space-y-4">
      <Group>
        <div className="px-3 py-2.5 space-y-2.5">
          <div className="min-h-[30px] flex items-center justify-between gap-6">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-fg">{label}</p>
              <p className="mt-1 mb-0.5 text-[10px] font-medium text-fg-secondary">
                {mode === 'dark' ? 'Sets the text styles below for dark mode.' : 'Sets the text styles below for light mode.'}
              </p>
            </div>
            {m.preset !== 'novapad' && <ResetButton label={label} onClick={() => setPreset('novapad')} />}
          </div>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={label}>
            {presets.map((p) => (
              <PresetCard
                key={p.id}
                name={p.name}
                selected={m.preset === p.id}
                syn={synFor(mode, { preset: p.id, overrides: {} }, picks)}
                onPick={() => setPreset(p.id)}
              />
            ))}
          </div>
        </div>
      </Group>

      <Group title="Text styles">
        {TEXT_STYLES.map(({ role, label: title, sample }) => (
          <Row
            key={role}
            label={title}
            description={<span className="font-mono" style={{ color: `var(--color-syn-${role})` }}>{sample}</span>}
          >
            <Controls>
              {m.overrides[role] && <ResetButton label={title} onClick={() => setRole(role, null)} />}
              <RoleSwatch
                label={title}
                css={`var(--color-syn-${role})`}
                current={() => readRole(`syn-${role}`)}
                clamp={clampText}
                onPreview={(hex) => preview(role, hex)}
                onPick={pick(role)}
              />
            </Controls>
          </Row>
        ))}
      </Group>

      <Group title="Editor marks">
        {MARKS.map(({ role, label: title }) => (
          <Row key={role} label={title} description={<MarkSample role={role} />}>
            <Controls>
              {m.overrides[role] && <ResetButton label={title} onClick={() => setRole(role, null)} />}
              <RoleSwatch
                label={title}
                css={MARK_CSS[role]}
                current={() => readRole(markVar(role), markFallback(role))}
                onPreview={(hex) => preview(role, hex)}
                onPick={pick(role)}
              />
            </Controls>
          </Row>
        ))}
      </Group>
    </div>
  )
}

/** The role name readRole takes, and the fallback for marks tailwind.css
 *  doesn't define. */
const markVar = (role: MarkRole) =>
  role === 'selection' ? 'editor-selection' : role === 'line' ? 'editor-line' : role === 'bookmark' ? 'editor-bookmark' : role
const markFallback = (role: MarkRole) =>
  role === 'line' ? 'var(--color-hover-overlay)' : role === 'bookmark' ? 'var(--color-accent)' : undefined

/** A mark as it shows in the editor: text on the mark's fill, or the
 *  bookmark's dot before a line number. */
function MarkSample({ role }: { role: MarkRole }) {
  if (role === 'bookmark') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono">
        <span className="w-2 h-2 rounded-full" style={{ background: MARK_CSS.bookmark }} />
        12
      </span>
    )
  }
  const text: Record<Exclude<MarkRole, 'bookmark'>, string> = {
    'selection': 'selected text',
    'find-match': 'match',
    'find-match-current': 'match',
    'line': 'the line with the cursor',
  }
  return <span className="font-mono text-fg rounded-sm px-0.5" style={{ background: MARK_CSS[role] }}>{text[role]}</span>
}

/** A preset as a framed option card (Nova › Cards): the picture on the
 *  editor's fill, the name under a line edge at the Item rank; the pick
 *  wears the selection ring. */
function PresetCard({ name, selected, syn, onPick }: { name: string; selected: boolean; syn: Record<SynRole, string>; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      className="group/card relative rounded-lg bg-toolbar overflow-hidden text-left"
    >
      <div className="h-[76px]"><EditorMock syn={syn} /></div>
      <div className="border-t border-line px-2.5 py-2 text-[11px] font-semibold text-fg truncate">{name}</div>
      {/* The edge over the picture, inside the card (Nova › Lines and depth). */}
      <span
        aria-hidden
        className={`absolute inset-0 rounded-lg pointer-events-none ${
          selected ? 'selection-ring' : 'ring-1 ring-inset ring-line group-hover/card:ring-line-strong'
        }`}
      />
    </button>
  )
}

/** One 24px swatch (Nova's swatch look) that opens Lumia's picker as a
 *  callout under it. */
function RoleSwatch({ label, css, current, clamp, onPreview, onPick }: {
  label: string
  /** The role in CSS: the swatch always shows what the editor uses. */
  css: string
  /** The role's colour now, as hex, for the picker to open on. */
  current: () => string
  clamp?: (hex: string) => string
  onPreview: (hex: string) => void
  onPick: (hex: string) => void
}): ReactNode {
  // The colour the open picker started on; null while closed.
  const [initial, setInitial] = useState<string | null>(null)
  // A press on the swatch closes the picker (its press-outside) before the
  // click lands here: that click mustn't open it again (Nova › Callouts ›
  // Closing: a second click on the control closes).
  const closedAt = useRef(0)
  const close = useCallback(() => { closedAt.current = performance.now(); setInitial(null) }, [])
  const open = initial !== null
  return (
    <div className="relative flex-shrink-0">
      <button
        type="button"
        onClick={() => {
          if (open || performance.now() - closedAt.current < 400) return
          setInitial(current().slice(0, 7))
        }}
        className={swatchClass(open)}
        style={{ background: swatchFill(css) }}
        data-tip="Change"
        aria-label={`Change ${label}`}
        aria-expanded={open}
      />
      {initial && (
        <ColorPicker
          kind="free"
          initial={initial}
          clamp={clamp}
          onPreview={onPreview}
          onPick={onPick}
          onClose={close}
          label={label}
        />
      )}
    </div>
  )
}
