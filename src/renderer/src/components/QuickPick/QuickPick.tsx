import React, { useState, useRef, useEffect, useMemo } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '../ui/dropdown-menu'
import { SearchField } from './SearchField'

export interface QuickPickItem {
  value: string
  label: string
  description?: string
}

export interface QuickPickProps {
  /** The control that opens it (a status bar button). */
  children: React.ReactElement
  open: boolean
  onOpenChange: (open: boolean) => void
  items: QuickPickItem[]
  activeValue: string | null
  /** What it picks, for assistive tech ("Line ending"). */
  label: string
  /** A long list: Nova's search field at the top, the rows scroll under it. */
  searchable?: boolean
  placeholder?: string
  onSelect: (value: string) => void
}

/**
 * A single-choice menu callout above the status bar button that opened it
 * (design/STYLEGUIDE.md › Status bar; Nova › Callouts and menus): elevated
 * box, inset line ring, 12px gap, triangle, centred on the button, kept 8px
 * inside the window. The current value carries the check. A pick closes it.
 */
export const QuickPick: React.FC<QuickPickProps> = ({
  children,
  open,
  onOpenChange,
  items,
  activeValue,
  label,
  searchable = false,
  placeholder = 'Search',
  onSelect
}) => {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const filtered = useMemo(() => {
    if (!query) return items
    const q = query.toLowerCase()
    return items.filter((item) => item.label.toLowerCase().includes(q))
  }, [items, query])

  // A fresh search each time it opens; the field takes focus once Radix has
  // focused the menu box.
  useEffect(() => {
    if (!open) return
    setQuery('')
    if (!searchable) return
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [open, searchable])

  const pick = (value: string): void => {
    onSelect(value)
    onOpenChange(false)
  }

  const firstRow = (): HTMLElement | null =>
    listRef.current?.querySelector<HTMLElement>('[role="menuitemradio"]') ?? null

  /** Keys typed in the search field stay there: Radix's menu would read them
   *  as typeahead and move focus to a row. Esc still closes (Radix listens
   *  on the document). */
  const onFieldKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Escape') return
    e.stopPropagation()
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      firstRow()?.focus()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (filtered[0]) pick(filtered[0].value)
    }
  }

  /** A letter typed while a row has focus goes back into the search field
   *  instead of Radix's typeahead. */
  const onBoxKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    // Esc closes the picker even right after another picker closed: Radix
    // then still counts the old menu's layer as the top one for a moment and
    // ignores the first Esc (found by the E2E run, 2026-12-05).
    if (e.key === 'Escape') {
      e.preventDefault()
      onOpenChange(false)
      return
    }
    if (!searchable || e.target === inputRef.current) return
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      setQuery((q) => q + e.key)
      inputRef.current?.focus()
    } else if (e.key === 'ArrowUp' && e.target === firstRow()) {
      e.preventDefault()
      inputRef.current?.focus()
    }
  }

  // With a search field, the pointer only paints the row (MENU_ROW's hover);
  // it doesn't move focus out of the field the way Radix's rows would.
  const keepFieldFocus = searchable
    ? { onPointerMove: (e: React.PointerEvent) => e.preventDefault(), onPointerLeave: (e: React.PointerEvent) => e.preventDefault() }
    : {}

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        aria-label={label}
        data-testid="quickpick"
        onKeyDown={onBoxKeyDown}
        // Focus doesn't come back to the status bar button (Nova › Keyboard
        // and focus: a click never leaves focus on a button).
        onCloseAutoFocus={(e) => e.preventDefault()}
        className={searchable ? 'w-56 flex flex-col gap-1 overflow-hidden' : undefined}
      >
        {searchable && (
          <SearchField
            ref={inputRef}
            value={query}
            onChange={(next) => {
              setQuery(next)
              inputRef.current?.focus()
            }}
            onKeyDown={onFieldKeyDown}
            placeholder={placeholder}
            aria-label={placeholder}
            data-testid="quickpick-input"
          />
        )}
        <div
          ref={listRef}
          className={searchable ? 'min-h-0 max-h-[296px] overflow-y-auto' : undefined}
          data-testid="quickpick-list"
        >
          {filtered.length === 0 ? (
            <p className="h-7 px-2.5 flex items-center text-xs font-medium text-fg-tertiary" data-testid="quickpick-empty">
              No matches
            </p>
          ) : (
            <DropdownMenuRadioGroup value={activeValue ?? ''} onValueChange={pick}>
              {filtered.map((item) => (
                <DropdownMenuRadioItem
                  key={item.value}
                  value={item.value}
                  // Radix closes the menu after onValueChange; keep that.
                  data-testid="quickpick-item"
                  {...keepFieldFocus}
                >
                  <span className="truncate">{item.label}</span>
                  {item.description && (
                    <span className="ml-auto pl-6 text-[10px] font-medium text-fg-tertiary">{item.description}</span>
                  )}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
