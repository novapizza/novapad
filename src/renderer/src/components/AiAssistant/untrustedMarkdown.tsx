import React from 'react'
import type { Components } from 'react-markdown'

/** The text inside a rendered label, whatever inline markup wraps it. */
function plainText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(plainText).join('')
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return plainText(node.props.children)
  return ''
}

/**
 * Links and images for model output. A file the model read can tell it to
 * answer with a link that carries file contents, so the address is always
 * shown next to its label, and images (fetched without a click) are never
 * loaded: only their alt text is.
 */
export const UNTRUSTED_COMPONENTS: Components = {
  a: ({ href, children }) => {
    const isHidden = !!href && !href.startsWith('#') && plainText(children) !== href
    return (
      <>
        <a href={href}>{children}</a>
        {isHidden && <span className="break-all text-fg-tertiary"> ({href})</span>}
      </>
    )
  },
  img: ({ alt }) => <>{alt}</>
}
