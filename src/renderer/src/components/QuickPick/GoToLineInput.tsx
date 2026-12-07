import React, { useState, useRef, useEffect, useCallback } from 'react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { ACCENT_BUTTON, TEXT_FIELD } from '../nova/button-classes'

interface GoToLineInputProps {
  /** The control that opens it (the status bar's Ln / Col). */
  children: React.ReactElement
  open: boolean
  onOpenChange: (open: boolean) => void
  currentLine: number
  currentCol: number
  onGo: (line: number, column: number) => void
}

/**
 * Go to line: a callout panel above the status bar's Ln / Col (Nova ›
 * Callouts and menus: the menu's box with 10px inside), one text field and
 * Go. Enter goes, Esc closes.
 */
export const GoToLineInput: React.FC<GoToLineInputProps> = ({
  children,
  open,
  onOpenChange,
  currentLine,
  currentCol,
  onGo
}) => {
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // Empty each time it opens; the field takes focus once Radix has focused
  // the box.
  useEffect(() => {
    if (!open) return
    setValue('')
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [open])

  const handleSubmit = useCallback(() => {
    onOpenChange(false)
    const trimmed = value.trim()
    if (!trimmed) return
    // Support "line" or "line:column" format
    const parts = trimmed.split(':')
    const line = parseInt(parts[0], 10)
    const col = parts[1] ? parseInt(parts[1], 10) : 1
    if (isNaN(line) || line < 1) return
    onGo(line, isNaN(col) || col < 1 ? 1 : col)
  }, [value, onGo, onOpenChange])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // Esc reaches Radix (it listens on the document) and closes the panel.
      if (e.key === 'Escape') return
      // Everything else stays in the field: Radix's menu would read letters
      // as typeahead.
      e.stopPropagation()
      if (e.key === 'Enter') {
        e.preventDefault()
        handleSubmit()
      }
    },
    [handleSubmit]
  )

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side="top" aria-label="Go to line" className="p-2.5 flex items-center gap-3"
        data-testid="gotoline"
        // Focus goes where the action sends it (the editor), not back to the
        // status bar button (Nova › Keyboard and focus).
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <input
          id="gotoline-input"
          ref={inputRef}
          type="text"
          inputMode="numeric"
          spellCheck={false}
          autoComplete="off"
          className={`${TEXT_FIELD} w-48`}
          placeholder="Line or line:column"
          aria-label={`Line or line:column, now ${currentLine}:${currentCol}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          data-testid="gotoline-input"
        />
        <button type="button" className={ACCENT_BUTTON} onClick={handleSubmit} disabled={!value.trim()}>
          Go
        </button>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
