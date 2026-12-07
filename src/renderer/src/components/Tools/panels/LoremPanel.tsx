import React, { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { generateText, type LoremLanguage } from '../../../lib/tools/loremGenerator'
import { Icon } from '../../nova/Icon'
import { ICON_BUTTON } from '../../nova/button-classes'
import { CopyButton, NumberField, OutputBlock, SegGroup, ToolSection, useCopy } from '../shared'

const LANGS: { id: LoremLanguage; label: string }[] = [
  { id: 'english', label: 'English' },
  { id: 'vietnamese', label: 'Tiếng Việt' },
  { id: 'spanish', label: 'Español' },
  { id: 'french', label: 'Français' },
  { id: 'german', label: 'Deutsch' },
  { id: 'japanese', label: '日本語' },
  { id: 'chinese', label: '中文' }
]

export function LoremPanel(): React.ReactElement {
  const [lang, setLang] = useState<LoremLanguage>('english')
  const [words, setWords] = useState(60)
  const [paragraphs, setParagraphs] = useState(3)
  const [text, setText] = useState('')
  const { copy } = useCopy()

  const generate = (): void => setText(generateText(lang, words, paragraphs))
  useEffect(generate, [lang, words, paragraphs]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <ToolSection caption="Language">
        <SegGroup options={LANGS} value={lang} onChange={setLang} />
      </ToolSection>

      <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <ToolSection caption="Words">
          <NumberField min={5} max={500} value={words} label="Words" onChange={(n) => setWords(Math.min(Math.max(n || 1, 1), 500))} />
        </ToolSection>
        <ToolSection caption="Paragraphs">
          <NumberField min={1} max={20} value={paragraphs} label="Paragraphs" onChange={(n) => setParagraphs(Math.min(Math.max(n || 1, 1), 20))} />
        </ToolSection>
      </div>

      <ToolSection
        caption="Output"
        right={
          <>
            <button type="button" onClick={generate} className={ICON_BUTTON} data-tip="Regenerate" aria-label="Regenerate">
              <Icon icon={RefreshCw} size={16} />
            </button>
            <CopyButton value={text} copy={copy} label="Copy text" toastLabel="Text" />
          </>
        }
      >
        <OutputBlock value={text} rows={12} />
      </ToolSection>
    </div>
  )
}
