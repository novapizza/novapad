import React, { useMemo, useState } from 'react'
import {
  parseColor,
  convertAll,
  relativeLuminance,
  contrastRatio,
  wcagGrade,
  toHex6
} from '../../../lib/tools/colorMath'
import { Check, X } from 'lucide-react'
import { Icon } from '../../nova/Icon'
import { MessageBox } from '../../nova/Feedback'
import { TEXT_FIELD } from '../../nova/button-classes'
import { swatchClass, swatchFill } from '../../../lib/swatch'
import { OutputField, ToolSection, useCopy } from '../shared'

/** A WCAG grade as a status tag: a bare 14px check or cross in its status
 *  colour beside the grade's name (Nova › Badges and tags). */
function Grade({ ok, label }: { ok: boolean; label: string }): React.ReactElement {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-fg-secondary">
      <Icon icon={ok ? Check : X} size={14} className={ok ? 'text-success-text' : 'text-danger-text'} label={ok ? 'Passes' : 'Fails'} />
      {label}
    </span>
  )
}

export function ColorPanel(): React.ReactElement {
  const [input, setInput] = useState('#3b82f6')
  const { copy } = useCopy()

  const rgba = useMemo(() => parseColor(input), [input])
  const converted = useMemo(() => (rgba ? convertAll(rgba) : null), [rgba])

  const contrast = useMemo(() => {
    if (!rgba) return null
    const lum = relativeLuminance(rgba.r, rgba.g, rgba.b)
    const onWhite = contrastRatio(lum, relativeLuminance(255, 255, 255))
    const onBlack = contrastRatio(lum, relativeLuminance(0, 0, 0))
    return { onWhite, onBlack }
  }, [rgba])

  const pickerHex = rgba ? toHex6(rgba.r, rgba.g, rgba.b) : '#000000'

  return (
    <div className="space-y-4">
      <ToolSection caption="Colour">
        <div className="flex items-center gap-3">
          {/* The colour itself (content) in Nova's swatch look; a click opens
              the system colour picker. */}
          <label className="relative shrink-0" data-tip="Pick">
            <input
              type="color"
              value={pickerHex}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Pick a colour"
              className="sr-only"
            />
            <span
              className={swatchClass(false, 'elevated')}
              style={{ background: swatchFill(rgba ? converted?.rgba ?? pickerHex : 'var(--color-elevated)') }}
            />
          </label>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            aria-label="Colour"
            placeholder="#3b82f6, rgb(59 130 246), hsl(217 91% 60%), oklch(…), rebeccapurple"
            className={`${TEXT_FIELD} flex-1 min-w-0 font-mono`}
          />
        </div>
        {!rgba && input.trim() && <MessageBox kind="error" title="Couldn't read this colour" detail="Try HEX, RGB, HSL, OKLCH or a CSS colour name." />}
      </ToolSection>

      {converted && (
        <ToolSection caption="Formats">
          <div className="space-y-2">
            <OutputField label="HEX" value={converted.hex} copy={copy} />
            <OutputField label="HEX8" value={converted.hex8} copy={copy} />
            <OutputField label="RGB" value={converted.rgb} copy={copy} />
            <OutputField label="RGBA" value={converted.rgba} copy={copy} />
            <OutputField label="HSL" value={converted.hsl} copy={copy} />
            <OutputField label="HSLA" value={converted.hsla} copy={copy} />
            <OutputField label="OKLCH" value={converted.oklch} copy={copy} />
          </div>
        </ToolSection>
      )}

      {contrast && (
        <ToolSection caption="WCAG contrast">
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ['On white', contrast.onWhite],
                ['On black', contrast.onBlack]
              ] as const
            ).map(([label, ratio]) => {
              const g = wcagGrade(ratio)
              return (
                <div key={label} className="rounded-lg bg-toolbar border border-line px-3 py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[11px] font-semibold text-fg">{label}</span>
                    <span className="text-[11px] font-semibold text-fg tabular-nums">{ratio.toFixed(2)}:1</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3">
                    <Grade ok={g.aa} label="AA" />
                    <Grade ok={g.aaLarge} label="AA large" />
                    <Grade ok={g.aaa} label="AAA" />
                  </div>
                </div>
              )
            })}
          </div>
        </ToolSection>
      )}
    </div>
  )
}
