import type { AgentEditorContext } from '../../../shared/claudeAgent'
import { useEditorStore } from '../store/editorStore'
import { editorRegistry } from './editorRegistry'

const MAX_TEXT_CHARS = 200_000

/**
 * What the active tab shows, for Claude. A file on disk is named, not copied:
 * Claude reads it itself. Only an untitled tab's text has to be sent.
 */
export function readEditorContext(): AgentEditorContext | null {
  const { buffers, activeId } = useEditorStore.getState()
  const buffer = buffers.find((b) => b.id === activeId)
  if (!buffer) return null
  const editor = editorRegistry.get()
  const model = editor?.getModel()
  const selection = editor?.getSelection()
  const hasSelection = !!selection && !selection.isEmpty()
  const text = !buffer.filePath && model ? (hasSelection ? model.getValueInRange(selection) : model.getValue()) : null
  if (!buffer.filePath && !text?.trim()) return null
  return {
    path: buffer.filePath,
    title: buffer.title,
    startLine: hasSelection ? selection.startLineNumber : null,
    endLine: hasSelection ? selection.endLineNumber : null,
    text: text === null ? null : text.slice(0, MAX_TEXT_CHARS)
  }
}

export function contextLabel(ctx: AgentEditorContext): string {
  if (ctx.startLine === null || ctx.endLine === null) return ctx.title
  return ctx.startLine === ctx.endLine
    ? `${ctx.title}, line ${ctx.startLine}`
    : `${ctx.title}, lines ${ctx.startLine}-${ctx.endLine}`
}
