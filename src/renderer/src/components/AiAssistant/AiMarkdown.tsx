import React, { memo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useConfigStore } from '../../store/configStore'
import { remarkMathPlugin, REHYPE_MATH_PLUGINS } from '../../lib/markdown/math'
import { UNTRUSTED_COMPONENTS } from './untrustedMarkdown'

// Stable plugin arrays so ReactMarkdown props don't change identity per render.
// KaTeX (trust off) is built for untrusted input, so model output is safe here.
const WITH_DOLLAR_MATH = [remarkGfm, remarkMathPlugin(true)]
const WITHOUT_DOLLAR_MATH = [remarkGfm, remarkMathPlugin(false)]

/**
 * Model output as Markdown, **without `rehype-raw`**, so HTML in it is escaped
 * rather than run. What the model read is untrusted, which makes its output
 * untrusted too: never route it through `dangerouslySetInnerHTML`.
 */
export const AiMarkdown = memo(function AiMarkdown({ text }: { text: string }): React.ReactElement {
  const singleDollarMath = useConfigStore((s) => s.mdMathSingleDollar)
  return (
    <div className="ai-markdown min-w-0 select-text text-xs text-fg-secondary">
      <ReactMarkdown
        remarkPlugins={singleDollarMath ? WITH_DOLLAR_MATH : WITHOUT_DOLLAR_MATH}
        rehypePlugins={REHYPE_MATH_PLUGINS}
        components={UNTRUSTED_COMPONENTS}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
})
