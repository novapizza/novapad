import { useState, useEffect, useCallback } from 'react'
import * as monaco from 'monaco-editor'
import {
  RefreshCw, FileText, Package, Box, SquareFunction, Tag, Variable, Hash, ListOrdered, Shapes,
  Quote, ToggleLeft, Brackets, Braces, CircleSlash, Type, ListTree,
} from 'lucide-react'
import { useEditorStore } from '../../store/editorStore'
import { editorRegistry } from '../../utils/editorRegistry'
import { Icon, type IconComponent } from '../nova/Icon'
import { PanelHeader } from '../nova/PanelHeader'
import { EmptyState } from '../nova/Feedback'
import { BARE_ICON_BUTTON } from '../nova/button-classes'

interface SymbolNode {
  name: string
  detail?: string
  kind: number
  range: monaco.IRange
  children: SymbolNode[]
}

/** Symbol kind to a 16px icon (the keys of the letter map this replaced).
 *  Kinds without an entry fall back to Tag. */
const SYMBOL_ICONS: Record<number, IconComponent> = {
  1:  FileText,       // File
  2:  Package,        // Module
  3:  Package,        // Namespace
  4:  Package,        // Package
  5:  Box,            // Class
  6:  SquareFunction, // Method
  7:  Tag,            // Property
  8:  Tag,            // Field
  9:  SquareFunction, // Constructor
  10: ListOrdered,    // Enum
  11: Shapes,         // Interface
  12: SquareFunction, // Function
  13: Variable,       // Variable
  14: Variable,       // Constant
  15: Quote,          // String
  16: Hash,           // Number
  17: ToggleLeft,     // Boolean
  18: Brackets,       // Array
  19: Braces,         // Object
  20: Tag,            // Key
  21: CircleSlash,    // Null
  22: ListOrdered,    // EnumMember
  23: Box,            // Struct
  24: Type,           // TypeParameter
}

function toSymbolNode(sym: monaco.languages.DocumentSymbol): SymbolNode {
  return {
    name: sym.name,
    detail: sym.detail,
    kind: sym.kind,
    range: sym.range,
    children: sym.children?.map(toSymbolNode) ?? []
  }
}

async function getSymbols(model: monaco.editor.ITextModel): Promise<SymbolNode[]> {
  try {
    const registry = (monaco.languages as unknown as Record<string, unknown>)['DocumentSymbolProviderRegistry']
    if (!registry || typeof (registry as Record<string, unknown>)['ordered'] !== 'function') return []
    const providers = (registry as { ordered: (model: monaco.editor.ITextModel) => unknown[] }).ordered(model)
    if (!providers.length) return []
    const cts = new monaco.CancellationTokenSource()
    const result = await (providers[0] as {
      provideDocumentSymbols: (
        model: monaco.editor.ITextModel,
        token: monaco.CancellationToken
      ) => Promise<monaco.languages.DocumentSymbol[] | null>
    }).provideDocumentSymbols(model, cts.token)
    cts.dispose()
    return result?.map(toSymbolNode) ?? []
  } catch {
    return []
  }
}

interface SymbolRowProps {
  node: SymbolNode
  depth: number
  onClick: (node: SymbolNode) => void
}

/** A symbol row (design/STYLEGUIDE.md › Sidebar › Tree rows, Nova › Dense
 *  lists): 28px, a 16px icon, the name at the List rank, its detail at the
 *  Meta rank, toolbar-hover under the pointer. Indent copied from the File
 *  browser: 10px, then 16px per level. */
function SymbolRow({ node, depth, onClick }: SymbolRowProps) {
  return (
    <>
      <button
        type="button"
        className="w-full h-7 pr-2.5 flex items-center gap-1.5 rounded-md text-left text-[11px] font-medium text-fg-secondary whitespace-nowrap hover:bg-toolbar-hover hover:text-fg"
        style={{ paddingLeft: 10 + depth * 16 }}
        onClick={() => onClick(node)}
        aria-label={`${node.name}, line ${node.range.startLineNumber}`}
      >
        <Icon icon={SYMBOL_ICONS[node.kind] ?? Tag} size={16} />
        <span className="truncate flex-1">{node.name}</span>
        {node.detail && <span className="shrink-0 max-w-[50%] truncate text-[10px] font-medium text-fg-tertiary">{node.detail}</span>}
      </button>
      {node.children.map((child, i) => (
        <SymbolRow key={i} node={child} depth={depth + 1} onClick={onClick} />
      ))}
    </>
  )
}

/** The Function list (design/STYLEGUIDE.md › Sidebar). */
export function FunctionListPanel({ onClose }: { onClose: () => void }) {
  const [symbols, setSymbols] = useState<SymbolNode[]>([])
  const { activeId, getBuffer } = useEditorStore()

  const refresh = useCallback(async () => {
    const buf = activeId ? getBuffer(activeId) : null
    if (!buf?.model) { setSymbols([]); return }
    const syms = await getSymbols(buf.model)
    setSymbols(syms)
  }, [activeId, getBuffer])

  // Refresh when active buffer changes
  useEffect(() => { refresh() }, [activeId, refresh])

  // Debounced refresh on content change
  useEffect(() => {
    const buf = activeId ? getBuffer(activeId) : null
    if (!buf?.model) return
    let timer: ReturnType<typeof setTimeout>
    const disposable = buf.model.onDidChangeContent(() => {
      clearTimeout(timer)
      timer = setTimeout(refresh, 500)
    })
    return () => {
      clearTimeout(timer)
      disposable.dispose()
    }
  }, [activeId, getBuffer, refresh])

  const handleClick = useCallback((node: SymbolNode) => {
    const editor = editorRegistry.get()
    if (!editor) return
    editor.revealLineInCenter(node.range.startLineNumber)
    editor.setPosition({ lineNumber: node.range.startLineNumber, column: node.range.startColumn })
    editor.focus()
  }, [])

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PanelHeader title="Function list" onClose={onClose}>
        <button type="button" className={BARE_ICON_BUTTON} onClick={() => void refresh()} data-tip="Refresh" aria-label="Refresh">
          <Icon icon={RefreshCw} size={16} />
        </button>
      </PanelHeader>
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-2.5">
        {symbols.length === 0 ? (
          <EmptyState icon={ListTree} label="No symbols" />
        ) : (
          symbols.map((s, i) => (
            <SymbolRow key={i} node={s} depth={0} onClick={handleClick} />
          ))
        )}
      </div>
    </div>
  )
}
