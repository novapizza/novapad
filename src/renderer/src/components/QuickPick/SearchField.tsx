import React, { forwardRef } from 'react'
import { Search, X } from 'lucide-react'
import { Icon } from '../nova/Icon'
import { TEXT_FIELD } from '../nova/button-classes'

/**
 * Nova's search field (Nova › Buttons and controls › Text fields): the framed
 * text field, its 16px search icon 7px in, a bare 20px × that clears it.
 * The clear button copied from NovaGitX's GitHubReposDialog / BranchBar.
 */
export const SearchField = forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
    value: string
    onChange: (next: string) => void
    className?: string
  }
>(function SearchField({ value, onChange, className = '', ...props }, ref) {
  return (
    <div className={`relative shrink-0 ${className}`}>
      <Icon icon={Search} size={16} className="absolute left-[7px] top-1/2 -translate-y-1/2 text-fg-tertiary pointer-events-none" />
      <input
        ref={ref}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        autoComplete="off"
        className={`${TEXT_FIELD} w-full pl-[30px] ${value ? 'pr-8' : ''}`}
        {...props}
      />
      {value && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange('')}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 inline-flex items-center justify-center rounded-md text-fg-tertiary hover:text-fg"
          data-tip="Clear"
          aria-label="Clear"
        >
          <Icon icon={X} size={14} />
        </button>
      )}
    </div>
  )
})
