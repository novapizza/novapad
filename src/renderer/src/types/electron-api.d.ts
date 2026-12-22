// Mirror of the preload `api` shape exposed via contextBridge.
// Keep in sync with src/preload/index.ts — this file is a renderer-side
// type contract because tsconfig.web.json does not include the preload
// source directly.

import type {
  AgentEffort, AgentEvent, AgentMessageRequest, AgentMode, AgentNotice, AgentReply, AgentSessionSummary, AgentStartRequest, AgentStartResult, GitBranch
} from '../../../shared/claudeAgent'

/** How an AI provider signs in: a stored API key, or the user's local Claude Code login. */
export type AiProviderAuth = 'apiKey' | 'claudeCode'

interface ElectronAPI {
  platform: string
  appVersion: string

  file: {
    read: (filePath: string) => Promise<{
      content: string
      encoding: string
      eol: string
      mtime: number
      magikaSample: Uint8Array
      error: string | null
    }>
    write: (
      filePath: string,
      content: string,
      encoding?: string,
      eol?: string,
      hasBom?: boolean
    ) => Promise<{ error: string | null; magikaSample: Uint8Array; mtime: number }>
    saveDialog: (
      defaultPath?: string,
      suggestedExt?: string | null
    ) => Promise<{ canceled: boolean; filePath?: string }>
    openDialog: () => Promise<string[] | null>
    openDirDialog: () => Promise<string | null>
    checkMtime: (
      filePath: string,
      mtime: number
    ) => Promise<{ changed: boolean; mtime: number }>
    stat: (
      filePath: string
    ) => Promise<{ exists: boolean; size: number; mtime: number; isDir: boolean }>
    statBatch: (
      filePaths: string[]
    ) => Promise<Array<{ filePath: string; exists: boolean; mtime: number }>>
    listDir: (
      dirPath: string
    ) => Promise<Array<{ name: string; path: string; isDir: boolean }>>
    listFilesRecursive: (
      dirPath: string,
      max?: number
    ) => Promise<{ files: Array<{ path: string; name: string }>; truncated: boolean }>
    create: (filePath: string) => Promise<{ error: string | null }>
    delete: (filePath: string) => Promise<{ error: string | null }>
    rename: (oldPath: string, newPath: string) => Promise<{ error: string | null }>
    reveal: (filePath: string) => Promise<void>
    addRecent: (filePath: string) => void
    mkdir: (dirPath: string) => Promise<{ error: string | null }>
    getRecents: () => Promise<string[]>
    pathForFile: (file: File) => string
  }

  /**
   * Modal prompts served by the main process. Always use these instead of the
   * renderer's window.confirm()/alert(), which freeze Monaco permanently.
   */
  dialog: {
    confirm: (message: string, detail?: string, confirmLabel?: string) => Promise<boolean>
    alert: (message: string, detail?: string) => Promise<void>
  }

  config: {
    getDir: () => Promise<string>
    read: (name: string) => Promise<unknown>
    write: (name: string, data: object) => Promise<void>
    readRaw: (name: string) => Promise<string | null>
    writeRaw: (name: string, content: string) => Promise<void>
    listUDL: () => Promise<string[]>
    readUDL: (filename: string) => Promise<unknown>
    writeUDL: (filename: string, data: object) => Promise<void>
  }

  plugin: {
    list: () => Promise<unknown>
    detail: (name: string) => Promise<unknown>
    enable: (name: string) => Promise<unknown>
    disable: (name: string) => Promise<unknown>
    reloadOne: (name: string) => Promise<unknown>
    install: () => Promise<unknown>
    uninstall: (name: string) => Promise<unknown>
    settingsSchemas: () => Promise<unknown>
    reload: () => Promise<unknown>
    menuItems: () => Promise<Array<{ pluginName: string; label: string }>>
  }

  search: {
    start: (opts: object) => Promise<unknown>
    cancel: (searchId: string) => Promise<unknown>
  }

  watch: {
    add: (filePath: string) => Promise<void>
    remove: (filePath: string) => Promise<void>
  }

  /** Large JSON record viewer. See src/main/ipc/largeJsonHandlers.ts. */
  largeJson: {
    open: (filePath: string) => Promise<{ docId: string | null; size: number; encoding: string; error: string | null }>
    getRecords: (docId: string, start: number, count: number) => Promise<{ start: number; records: string[]; error?: string }>
    search: (docId: string, opId: string, query: string, limit?: number) => Promise<{ error: string | null }>
    extract: (docId: string, opId: string, path: string, limit?: number) => Promise<{ error: string | null }>
    extractToFile: (docId: string, path: string, outPath: string, format: 'plain' | 'json') => Promise<{ count: number; error: string | null }>
    save: (docId: string, overlay: Array<[number, string | null]>, targetPath: string | null) => Promise<{ mtime: number; size: number; error: string | null }>
    reindex: (docId: string) => Promise<{ error: string | null }>
    cancel: (docId: string, opId: string) => Promise<void>
    close: (docId: string) => Promise<void>
  }

  backup: {
    write: (filename: string, content: string) => Promise<unknown>
    read: (filename: string) => Promise<string | null>
    delete: (filename: string) => Promise<unknown>
    getDir: () => Promise<string>
    list: () => Promise<string[]>
    cleanup: (keep: string[]) => Promise<unknown>
  }

  tools: {
    hash: (algo: string, text: string) => Promise<{ hex: string | null; error: string | null }>
    hashFiles: (algo: string) => Promise<{
      canceled: boolean
      error: string | null
      files: Array<{ path: string; name: string; size: number; hex: string | null; error: string | null }>
    }>
  }

  theme: {
    importVscode: () => Promise<{ canceled: boolean; theme: Record<string, unknown> | null; error: string | null }>
    searchOpenVsx: (query: string, offset: number) => Promise<OpenVsxResult<OpenVsxPage>>
    openVsxThemes: (namespace: string, name: string) => Promise<OpenVsxResult<OpenVsxThemes>>
  }

  print: {
    toPdf: (
      html: string,
      defaultPath?: string
    ) => Promise<{ canceled: boolean; filePath?: string; error?: string }>
    document: (html: string) => Promise<{ success: boolean; error?: string }>
  }

  /** Claude agent panel: one Claude Code session per open conversation. See src/shared/claudeAgent.ts. */
  agent: {
    start: (chatId: string, request: AgentStartRequest) => Promise<AgentStartResult>
    send: (chatId: string, message: AgentMessageRequest) => Promise<{ id: string | null; error: string | null }>
    reply: (chatId: string, askId: string, reply: AgentReply) => Promise<void>
    interrupt: (chatId: string) => Promise<{ error: string | null }>
    setMode: (chatId: string, mode: AgentMode) => Promise<{ error: string | null }>
    setModel: (chatId: string, model: string) => Promise<{ error: string | null }>
    setEffort: (chatId: string, effort: AgentEffort | null) => Promise<{ error: string | null }>
    notify: (chatId: string, notice: AgentNotice) => Promise<void>
    rewind: (chatId: string, messageId: string) => Promise<{ files: string[]; error: string | null }>
    sessions: (folder: string) => Promise<AgentSessionSummary[]>
    history: (folder: string, sessionId: string) => Promise<{ events: AgentEvent[]; error: string | null }>
    renameSession: (folder: string, id: string, title: string) => Promise<{ error: string | null }>
    archiveSession: (folder: string, id: string, isArchived: boolean) => Promise<{ error: string | null }>
    /** Null outside a git repository. */
    branch: (folder: string) => Promise<GitBranch | null>
    stop: (chatId: string) => Promise<void>
  }

  /**
   * AI assistant. There is intentionally no `getKey` — the plaintext API key
   * never crosses the bridge. `status()` returns a last-4 hint only.
   */
  ai: {
    status: (provider: string) => Promise<{
      provider: string
      available: boolean
      hasKey: boolean
      hint: string | null
      /** 'apiKey' shows the key field; 'claudeCode' uses the local Claude Code sign-in. */
      auth: AiProviderAuth
      defaultModels: string[]
      error: string | null
    }>
    setKey: (provider: string, key: string) => Promise<{ error: string | null }>
    clearKey: (provider: string) => Promise<{ error: string | null }>
    providers: () => Promise<Array<{ id: string; label: string; auth: AiProviderAuth; defaultModels: string[] }>>
    test: (provider: string) => Promise<{
      ok: boolean
      models: Array<{ id: string; displayName: string; efforts?: string[] }>
      /** Claude Agent only: a short label for the signed-in account, e.g. "Claude Pro". */
      account?: string | null
      error: string | null
    }>
    send: (
      provider: string,
      request: object
    ) => Promise<{ requestId: string | null; error: string | null }>
    cancel: (requestId: string) => Promise<{ error: string | null }>
  }

  /** The terminal panel's shells; events arrive on 'terminal:event' as TerminalEvent. */
  terminal: {
    attach: () => void
    send: (message: import('../../../shared/terminal').TerminalRequest) => void
  }

  app: {
    getVersion: () => Promise<string>
  }

  /** Windows/Linux: recolour the native window controls (titleBarOverlay). */
  titleBar: {
    setOverlay: (colors: { color: string; symbolColor: string }) => void
  }

  interfaceSize: {
    get: () => Promise<number>
    set: (factor: number) => Promise<number>
    step: (step: 'in' | 'out' | 'reset') => Promise<number>
  }

  update: {
    check: () => Promise<void>
    download: () => Promise<void>
    install: () => Promise<void>
    setAuto: (on: boolean) => Promise<void>
    capable: () => Promise<boolean>
  }

  on: (channel: string, callback: (...args: unknown[]) => void) => () => void
  off: (channel: string) => void
  send: (channel: string, ...args: unknown[]) => void
}

declare global {
  interface Window {
    api: ElectronAPI
  }
}

export {}

export type OpenVsxResult<T> = { ok: true; value: T } | { ok: false; error: string }
export interface OpenVsxExtension {
  namespace: string
  name: string
  displayName: string
  description: string
  version: string
  downloads: number
}
export interface OpenVsxPage { total: number; offset: number; items: OpenVsxExtension[] }
export interface OpenVsxThemes {
  displayName: string
  version: string
  themes: { label: string; uiTheme: string; theme: Record<string, unknown> }[]
}
