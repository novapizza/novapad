import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { useConfigStore } from '../../store/configStore'
import {
  SHORTCUT_CATALOG,
  SHORTCUT_SECTIONS,
  captureBinding,
  formatBinding,
  resolveBinding,
  type ShortcutDef,
} from '../../utils/shortcutCatalog'
import { isMacOS } from '../../utils/platform'
import { Row } from '../nova/SettingsRows'
import { OnStrip } from '../nova/OnStrip'
import { Controls, FoldGroup, KEY_CAP, ResetButton } from './parts'

/**
 * Settings › Keyboard, built like Lumia's Hotkeys and NovaGitX's Keyboard
 * (copied from NovaGitX's HotkeysPanel): a folded group per menu, each
 * command's keys as key caps. A click on the caps records: they turn into a
 * framed button in the on state reading "Press keys" (tooltip "Esc
 * cancels"); Esc or a press anywhere else cancels, one row at a time. A key
 * already in use is refused with a red line under the groups. A changed row
 * gets Reset left of its keys.
 *
 * Edits persist to `config.shortcuts` and apply at once: commands/
 * useCommandKeys derives its binding map from that value.
 */

/** Combos the renderer can't take over: they belong to Electron `role:`
 *  items or to Electron itself, so a rebind onto one would never fire. */
const RESERVED_COMBOS: Record<string, string> = {
  'Mod+Z': 'Undo',
  'Mod+Y': 'Redo',
  'Mod+X': 'Cut',
  'Mod+C': 'Copy',
  'Mod+V': 'Paste',
  'Mod+A': 'Select all',
  'F12': 'Developer tools',
}

/** Names that keep their capitals in sentence case. */
const PROPER = new Set(['Markdown', 'Notepad++', 'Unix', 'Windows', 'Gemini', 'NovaPad', 'Lorem', 'Ipsum'])

/** The registry's Title Case labels (shared with the native menu) in
 *  NovaPad's sentence case: "Go to Line…" → "Go to line…". Words in capitals
 *  (JSON, UPPERCASE) and names stay. */
export function sentenceCase(label: string): string {
  return label
    .split(' ')
    .map((w, i) => (i > 0 && /^[A-Z][a-z]+[…)]?$/.test(w) && !PROPER.has(w.replace(/[…)]$/, '')) ? w.toLowerCase() : w))
    .join(' ')
}

const MAC_ORDER = ['Ctrl', 'Alt', 'Shift', 'Mod']
const PC_ORDER = ['Mod', 'Ctrl', 'Alt', 'Shift']

/** A binding as key caps: the modifiers in the platform's order (macOS:
 *  ⌃ ⌥ ⇧ ⌘; Windows and Linux: Ctrl, Alt, Shift), then the key. */
export function capsOf(binding: string): string[] {
  if (!binding) return []
  const parts = binding.split('+')
  // "Mod++": a plus key leaves an empty part at the end.
  if (binding.endsWith('++')) parts.splice(parts.length - 2, 2, '+')
  const order = isMacOS() ? MAC_ORDER : PC_ORDER
  const mods = parts.filter((p) => order.includes(p)).sort((a, b) => order.indexOf(a) - order.indexOf(b))
  const keys = parts.filter((p) => !order.includes(p))
  return [...mods.map((m) => formatBinding(m)), ...keys]
}

export function ShortcutsSection({ recordingRef }: {
  /** Set while a row records, so Esc cancels the recording instead of
   *  closing Settings. */
  recordingRef?: MutableRefObject<boolean>
}) {
  const shortcuts = useConfigStore((s) => s.shortcuts)
  const setProp = useConfigStore((s) => s.setProp)
  const [recording, setRecording] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (recordingRef) recordingRef.current = recording !== null
  }, [recording, recordingRef])
  useEffect(() => () => { if (recordingRef) recordingRef.current = false }, [recordingRef])

  const groups = useMemo(
    () => SHORTCUT_SECTIONS.map((section) => ({ section, items: SHORTCUT_CATALOG.filter((s) => s.section === section) }))
      .filter((g) => g.items.length > 0),
    []
  )

  /** The other command holding a binding, if any. A native-key row holds
   *  its key too: the OS or Monaco takes it first. */
  const holderOf = (binding: string, except: string): ShortcutDef | undefined =>
    SHORTCUT_CATALOG.find((s) => s.id !== except && resolveBinding(s.id, shortcuts) === binding)

  const save = (id: string, binding: string | null) => {
    const next = { ...shortcuts }
    const def = SHORTCUT_CATALOG.find((s) => s.id === id)
    if (binding === null || binding === def?.defaultKey) delete next[id]
    else next[id] = binding
    setProp('shortcuts', next)
  }

  /** Bind, or refuse with a line under the groups. True when saved. */
  const tryBind = (id: string, binding: string): boolean => {
    const reserved = RESERVED_COMBOS[binding]
    if (reserved) {
      setError(`${formatBinding(binding)} is used by ${reserved}, which can't change.`)
      return false
    }
    const holder = holderOf(binding, id)
    if (holder) {
      setError(`${formatBinding(binding)} is used by ${sentenceCase(holder.label)}. Change that one first.`)
      return false
    }
    setError('')
    save(id, binding)
    return true
  }

  // While recording, the next key press becomes the shortcut. Captured
  // first, so the combo doesn't also run the command it's bound to. A press
  // anywhere else cancels.
  const recordBtn = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (!recording) return
    const id = recording
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        setRecording(null)
        return
      }
      // Backspace alone puts the default back, as before the restyle.
      if (e.key === 'Backspace' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        const def = SHORTCUT_CATALOG.find((s) => s.id === id)?.defaultKey ?? ''
        if (tryBind(id, def)) setRecording(null)
        return
      }
      const combo = captureBinding(e)
      if (!combo) return // a modifier alone: keep listening
      if (tryBind(id, combo)) setRecording(null)
    }
    const onDown = (e: PointerEvent) => {
      if (recordBtn.current?.contains(e.target as Node)) return
      setRecording(null)
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onDown, true)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, shortcuts])

  const resetOne = (s: ShortcutDef) => {
    setRecording(null)
    tryBind(s.id, s.defaultKey)
  }

  return (
    <div className="space-y-4">
      {groups.map(({ section, items }) => (
        <FoldGroup key={section} title={section}>
          {items.map((s) => {
            const label = sentenceCase(s.label)
            const binding = resolveBinding(s.id, shortcuts)
            const changed = !!shortcuts[s.id] && shortcuts[s.id] !== s.defaultKey
            const isRec = recording === s.id
            const caps = capsOf(s.nativeKey ? s.defaultKey : binding)
            return (
              <Row key={s.id} label={label}>
                <Controls>
                  {changed && !isRec && !s.nativeKey && <ResetButton label={label} onClick={() => resetOne(s)} />}
                  {s.nativeKey ? (
                    // The OS or the editor owns this key: shown, not changeable.
                    <span className="flex items-center gap-1" data-tip="Fixed" aria-label={`${label}: ${formatBinding(s.defaultKey)}, fixed`}>
                      {caps.map((c, i) => <span key={i} className={`${KEY_CAP} text-fg-disabled`}>{c}</span>)}
                    </span>
                  ) : isRec ? (
                    <button
                      ref={recordBtn}
                      type="button"
                      onClick={() => setRecording(null)}
                      className={`relative group/on h-8 px-2.5 inline-flex items-center rounded-lg bg-elevated border border-line text-xs font-medium text-fg hover:bg-elevated-hover`}
                      data-tip="Esc cancels"
                      aria-pressed
                      aria-label={`Recording a shortcut for ${label}`}
                    >
                      Press keys
                      <OnStrip />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => { setError(''); setRecording(s.id) }}
                      className="group/keys flex items-center gap-1 rounded-lg"
                      aria-label={`Change ${label}${binding ? `, now ${formatBinding(binding)}` : ''}`}
                    >
                      {caps.length
                        ? caps.map((c, i) => (
                            <span key={i} className={`${KEY_CAP} text-fg-secondary group-hover/keys:bg-elevated-hover group-hover/keys:text-fg`}>{c}</span>
                          ))
                        : <span className={`${KEY_CAP} text-fg-tertiary group-hover/keys:bg-elevated-hover group-hover/keys:text-fg`}>Not set</span>}
                    </button>
                  )}
                </Controls>
              </Row>
            )
          })}
        </FoldGroup>
      ))}
      {/* A refused key: Body size in danger-text (Nova › Settings › Status). */}
      {error && <p className="px-1 text-xs text-danger-text" role="alert">{error}</p>}
    </div>
  )
}
