import { useEffect, useState } from 'react'
import { Puzzle, RotateCw, Settings, Trash2 } from 'lucide-react'
import { usePluginStore, type PluginDetail } from '../../store/pluginStore'
import { useEditorStore } from '../../store/editorStore'
import { useUIStore } from '../../store/uiStore'
import { PanelHeader } from '../nova/PanelHeader'
import { Group, Row, Toggle } from '../nova/SettingsRows'
import { Segmented } from '../nova/Segmented'
import { EmptyState } from '../nova/Feedback'
import { Icon } from '../nova/Icon'
import { BUTTON, DANGER_ICON_BUTTON, ICON_BUTTON } from '../nova/button-classes'

type DetailTab = 'details' | 'changelog'

/** A link to a web page (Nova › Buttons and controls › Links). */
const LINK = 'text-fg underline decoration-line-strong underline-offset-2 hover:decoration-fg cursor-pointer'

/**
 * A plugin's details, a tab opened from Settings › Plugins (design/
 * STYLEGUIDE.md › Tab bar › Special tabs): a page with a 53px header (the
 * name at the Section rank, its version, then its switch and actions) and
 * the README or changelog in a centred column on content.
 */
export function PluginDetailTab({ pluginId }: { pluginId: string }) {
  const { plugins, fetchDetail, enablePlugin, disablePlugin, reloadPlugin, uninstallPlugin } = usePluginStore()
  const [detail, setDetail] = useState<PluginDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [activeTab, setActiveTab] = useState<DetailTab>('details')
  const [pendingAction, setPendingAction] = useState(false)

  const plugin = plugins.find((p) => p.name === pluginId)

  useEffect(() => {
    setLoading(true)
    setNotFound(false)
    fetchDetail(pluginId).then((d) => {
      if (d) setDetail(d)
      else setNotFound(true)
      setLoading(false)
    })
  }, [pluginId]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleAction = async (action: () => Promise<void>, failure: string) => {
    setPendingAction(true)
    try {
      await action()
      const d = await fetchDetail(pluginId)
      if (d) setDetail(d)
    } catch (err) {
      useUIStore.getState().addToast(failure, 'error', { detail: err })
    } finally {
      setPendingAction(false)
    }
  }

  const handleUninstall = async () => {
    const ok = await window.api.dialog.confirm(
      `Uninstall ${pluginId}?`,
      'Its files are deleted.',
      'Uninstall'
    )
    if (!ok) return
    setPendingAction(true)
    try {
      await uninstallPlugin(pluginId)
      // uninstallPlugin closes this tab (closePluginDetailTab).
    } catch (err) {
      useUIStore.getState().addToast(`Couldn't uninstall ${pluginId}`, 'error', { detail: err })
      setPendingAction(false)
    }
  }

  // A load of a few milliseconds shows nothing (Nova › Dialogs › Waits).
  if (loading) return <div className="flex-1 h-full bg-content" />

  if (notFound || !detail) {
    return (
      <div className="flex flex-col flex-1 h-full items-center justify-center gap-3 bg-content" data-testid="plugin-not-found">
        <EmptyState icon={Puzzle} label={`${pluginId} isn't installed`} className="py-0" />
        <button type="button" className={BUTTON} onClick={() => useEditorStore.getState().closePluginDetailTab(pluginId)}>
          Close tab
        </button>
      </div>
    )
  }

  const enabled = !!plugin?.enabled
  const meta = [`Version ${detail.version}`, detail.author].filter(Boolean).join(', ')

  return (
    <div className="flex flex-col flex-1 h-full overflow-hidden bg-content" data-testid="plugin-detail-tab">
      <PanelHeader title={detail.name} meta={meta}>
        {plugin?.hasSettings && (
          <button
            type="button"
            className={ICON_BUTTON}
            onClick={() => useUIStore.getState().openSettings('plugins')}
            data-tip="Settings"
            aria-label={`Settings for ${detail.name}`}
          >
            <Icon icon={Settings} size={16} />
          </button>
        )}
        <button
          type="button"
          className={ICON_BUTTON}
          onClick={() => handleAction(() => reloadPlugin(pluginId), `Couldn't reload ${pluginId}`)}
          disabled={pendingAction || !enabled}
          data-tip="Reload"
          aria-label={`Reload ${detail.name}`}
        >
          <Icon icon={RotateCw} size={16} />
        </button>
        <button
          type="button"
          className={DANGER_ICON_BUTTON}
          onClick={() => void handleUninstall()}
          disabled={pendingAction}
          data-tip="Uninstall"
          aria-label={`Uninstall ${detail.name}`}
        >
          <Icon icon={Trash2} size={16} />
        </button>
      </PanelHeader>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-xl mx-auto px-5 pt-5 pb-8 space-y-6">
          <Group>
            <Row label={`Use ${detail.name}`} description={detail.description}>
              <Toggle
                label={`Use ${detail.name}`}
                checked={enabled}
                disabled={pendingAction}
                onChange={(on) => handleAction(
                  () => (on ? enablePlugin(pluginId) : disablePlugin(pluginId)),
                  on ? `Couldn't turn on ${pluginId}` : `Couldn't turn off ${pluginId}`
                )}
              />
            </Row>
            {detail.homepage && (
              <Row
                label="Visit homepage"
                description={<a href={detail.homepage} target="_blank" rel="noreferrer" className={LINK}>{detail.homepage}</a>}
              />
            )}
            {detail.license && <Row label={`Licence ${detail.license}`} />}
          </Group>

          <div className="space-y-4">
            <Segmented<DetailTab>
              value={activeTab}
              onChange={setActiveTab}
              options={[{ key: 'details', label: 'Details' }, { key: 'changelog', label: 'Changelog' }]}
            />
            {(() => {
              const md = activeTab === 'details' ? detail.readme : detail.changelog
              if (!md) return <EmptyState icon={Puzzle} label={activeTab === 'details' ? 'No README' : 'No changelog'} />
              return <div className="markdown-body" dangerouslySetInnerHTML={{ __html: simpleMarkdownToHtml(md) }} />
            })()}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Simple markdown → HTML conversion (headings, bold, italic, code, links, lists, paragraphs). */
function simpleMarkdownToHtml(md: string): string {
  let html = md
    // Escape HTML entities
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Headings
    .replace(/^######\s+(.+)$/gm, '<h6>$1</h6>')
    .replace(/^#####\s+(.+)$/gm, '<h5>$1</h5>')
    .replace(/^####\s+(.+)$/gm, '<h4>$1</h4>')
    .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^##\s+(.+)$/gm, '<h2>$1</h2>')
    .replace(/^#\s+(.+)$/gm, '<h1>$1</h1>')
    // Bold
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    // Italic
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    // Inline code
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    // Links
    // Only web links; anything else stays text.
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    // Unordered lists
    .replace(/^[-*]\s+(.+)$/gm, '<li>$1</li>')
    // Paragraphs (double newline)
    .replace(/\n\n/g, '</p><p>')

  // Wrap loose <li> in <ul>
  html = html.replace(/((?:<li>.*<\/li>\s*)+)/g, '<ul>$1</ul>')
  // Wrap in paragraph
  html = `<p>${html}</p>`
  // Clean empty paragraphs
  html = html.replace(/<p>\s*<\/p>/g, '')

  return html
}
