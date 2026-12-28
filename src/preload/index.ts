import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { TerminalRequest } from '../shared/terminal'
import type {
  AgentEffort, AgentEvent, AgentMessageRequest, AgentMode, AgentNotice, AgentReply, AgentSessionSummary, AgentStartRequest, AgentStartResult, GitBranch
} from '../shared/claudeAgent'

// Expose safe IPC API to renderer via window.api
const api = {
  // Platform info
  platform: process.platform,
  appVersion: process.env['npm_package_version'] ?? '1.0.0',

  // File operations
  file: {
    read: (filePath: string) => ipcRenderer.invoke('file:read', filePath),
    write: (filePath: string, content: string, encoding?: string, eol?: string, hasBom?: boolean) =>
      ipcRenderer.invoke('file:write', filePath, content, encoding, eol, hasBom),
    saveDialog: (defaultPath?: string, suggestedExt?: string | null) =>
      ipcRenderer.invoke('file:save-dialog', defaultPath, suggestedExt),
    openDialog: () => ipcRenderer.invoke('file:open-dialog'),
    openDirDialog: () => ipcRenderer.invoke('file:open-dir-dialog'),
    checkMtime: (filePath: string, mtime: number) => ipcRenderer.invoke('file:check-mtime', filePath, mtime),
    stat: (filePath: string) => ipcRenderer.invoke('file:stat', filePath),
    statBatch: (filePaths: string[]) => ipcRenderer.invoke('file:stat-batch', filePaths),
    listDir: (dirPath: string) => ipcRenderer.invoke('file:list-dir', dirPath),
    listFilesRecursive: (dirPath: string, max?: number) =>
      ipcRenderer.invoke('file:list-files-recursive', dirPath, max),
    create: (filePath: string) => ipcRenderer.invoke('file:create', filePath),
    delete: (filePath: string) => ipcRenderer.invoke('file:delete', filePath),
    rename: (oldPath: string, newPath: string) => ipcRenderer.invoke('file:rename', oldPath, newPath),
    reveal: (filePath: string) => ipcRenderer.invoke('file:reveal', filePath),
    addRecent: (filePath: string) => ipcRenderer.send('file:add-recent', filePath),
    mkdir: (dirPath: string) => ipcRenderer.invoke('file:mkdir', dirPath),
    getRecents: () => ipcRenderer.invoke('file:get-recents'),
    // Resolve the absolute disk path of a File object obtained from a
    // drag-and-drop or <input type=file> in the renderer. Replaces the legacy
    // `File.path` property (removed in Electron 32+ when contextIsolation=true).
    pathForFile: (file: File): string => webUtils.getPathForFile(file)
  },

  // Modal prompts. These run in the main process on purpose — the renderer's
  // built-in window.confirm()/alert() block its message loop and leave Monaco
  // permanently frozen after the dialog closes.
  dialog: {
    /** Yes/No prompt. Resolves true when the user picks the confirm button. */
    confirm: (message: string, detail?: string, confirmLabel?: string): Promise<boolean> =>
      ipcRenderer.invoke('dialog:confirm', message, detail, confirmLabel),
    /** Informational prompt with a single OK button. */
    alert: (message: string, detail?: string): Promise<void> =>
      ipcRenderer.invoke('dialog:alert', message, detail)
  },

  // Config operations
  config: {
    getDir: () => ipcRenderer.invoke('config:get-dir'),
    read: (name: string) => ipcRenderer.invoke('config:read', name),
    write: (name: string, data: object) => ipcRenderer.invoke('config:write', name, data),
    readRaw: (name: string) => ipcRenderer.invoke('config:read-raw', name),
    writeRaw: (name: string, content: string) => ipcRenderer.invoke('config:write-raw', name, content),
    listUDL: () => ipcRenderer.invoke('config:list-udl'),
    readUDL: (filename: string) => ipcRenderer.invoke('config:read-udl', filename),
    writeUDL: (filename: string, data: object) => ipcRenderer.invoke('config:write-udl', filename, data)
  },

  // Plugin operations
  plugin: {
    list: () => ipcRenderer.invoke('plugin:list'),
    detail: (name: string) => ipcRenderer.invoke('plugin:detail', name),
    enable: (name: string) => ipcRenderer.invoke('plugin:enable', name),
    disable: (name: string) => ipcRenderer.invoke('plugin:disable', name),
    reloadOne: (name: string) => ipcRenderer.invoke('plugin:reload-one', name),
    install: () => ipcRenderer.invoke('plugin:install'),
    uninstall: (name: string) => ipcRenderer.invoke('plugin:uninstall', name),
    settingsSchemas: () => ipcRenderer.invoke('plugin:settings-schemas'),
    reload: () => ipcRenderer.invoke('plugin:reload'),
    /** Menu items plugins added, including those added during start-up loading: [{ pluginName, label }]. */
    menuItems: () => ipcRenderer.invoke('plugin:menu-items')
  },

  // Search operations
  search: {
    start: (opts: object) => ipcRenderer.invoke('search:find-in-files-start', opts),
    cancel: (searchId: string) => ipcRenderer.invoke('search:cancel', searchId)
  },

  // File watch operations
  watch: {
    add: (filePath: string) => ipcRenderer.invoke('watch:add', filePath),
    remove: (filePath: string) => ipcRenderer.invoke('watch:remove', filePath)
  },

  // Large JSON record viewer (files ≥ 50 MB). One worker per open document in
  // main; progress and streamed results arrive on 'largejson:progress' and
  // 'largejson:chunk'.
  largeJson: {
    open: (filePath: string) => ipcRenderer.invoke('largejson:open', filePath),
    getRecords: (docId: string, start: number, count: number) =>
      ipcRenderer.invoke('largejson:get-records', docId, start, count),
    search: (docId: string, opId: string, query: string, limit?: number) =>
      ipcRenderer.invoke('largejson:search', docId, opId, query, limit),
    extract: (docId: string, opId: string, path: string, limit?: number) =>
      ipcRenderer.invoke('largejson:extract', docId, opId, path, limit),
    extractToFile: (docId: string, path: string, outPath: string, format: 'plain' | 'json') =>
      ipcRenderer.invoke('largejson:extract-to-file', docId, path, outPath, format),
    save: (docId: string, overlay: Array<[number, string | null]>, targetPath: string | null) =>
      ipcRenderer.invoke('largejson:save', docId, overlay, targetPath),
    reindex: (docId: string) => ipcRenderer.invoke('largejson:reindex', docId),
    cancel: (docId: string, opId: string) => ipcRenderer.invoke('largejson:cancel', docId, opId),
    close: (docId: string) => ipcRenderer.invoke('largejson:close', docId)
  },

  // Backup operations (snapshot of dirty/untitled buffers)
  backup: {
    write: (filename: string, content: string) =>
      ipcRenderer.invoke('backup:write', filename, content),
    read: (filename: string) => ipcRenderer.invoke('backup:read', filename),
    delete: (filename: string) => ipcRenderer.invoke('backup:delete', filename),
    getDir: () => ipcRenderer.invoke('backup:get-dir'),
    list: () => ipcRenderer.invoke('backup:list'),
    cleanup: (keep: string[]) => ipcRenderer.invoke('backup:cleanup', keep)
  },

  // Developer tools (Tools menu)
  tools: {
    /** Hash a UTF-8 string with the given algorithm. Returns { hex, error }. */
    hash: (algo: string, text: string) => ipcRenderer.invoke('tools:hash', algo, text),
    /** Open a file picker and hash each chosen file. Returns { canceled, files, error }. */
    hashFiles: (algo: string) => ipcRenderer.invoke('tools:hash-files', algo)
  },

  // Settings › Editor colours › Import VS Code theme
  theme: {
    /** Pick a VS Code theme file. Returns { canceled, theme, error }. */
    importVscode: () => ipcRenderer.invoke('theme:import-vscode'),
    /** Browse Open VSX: theme extensions matching a query, most downloaded first. */
    searchOpenVsx: (query: string, offset: number) => ipcRenderer.invoke('theme:openvsx-search', query, offset),
    /** One Open VSX extension's colour themes (downloaded, checksum-checked). */
    openVsxThemes: (namespace: string, name: string) => ipcRenderer.invoke('theme:openvsx-themes', namespace, name)
  },

  // Printing / PDF — render trusted HTML in an offscreen window in main.
  print: {
    /** Build a PDF from `html` and save it via a Save dialog. */
    toPdf: (html: string, defaultPath?: string) =>
      ipcRenderer.invoke('print:to-pdf', { html, defaultPath }),
    /** Open the system print dialog for `html`. */
    document: (html: string) => ipcRenderer.invoke('print:document', { html })
  },

  // AI assistant. All provider HTTP happens in the main process — the renderer's
  // CSP blocks it, on purpose. Note there is deliberately NO getKey: the
  // plaintext API key never crosses this bridge in either direction. `status()`
  // returns only { available, hasKey, hint } with the hint computed in main.
  ai: {
    /** Encryption availability + whether a key is stored + last-4 hint. */
    status: (provider: string) => ipcRenderer.invoke('ai:status', provider),
    /** Store an API key (encrypted via safeStorage). Returns { error }. */
    setKey: (provider: string, key: string) => ipcRenderer.invoke('ai:set-key', provider, key),
    clearKey: (provider: string) => ipcRenderer.invoke('ai:clear-key', provider),
    providers: () => ipcRenderer.invoke('ai:providers'),
    /** Validate the stored key and list usable models. Returns { ok, models, error }. */
    test: (provider: string) => ipcRenderer.invoke('ai:test', provider),
    /** Begin a streamed completion. Returns { requestId, error }; chunks arrive
     *  on 'ai:stream-chunk' / 'ai:stream-done' / 'ai:stream-error'. */
    send: (provider: string, request: object) => ipcRenderer.invoke('ai:send', provider, request),
    cancel: (requestId: string) => ipcRenderer.invoke('ai:cancel', requestId)
  },

  // Claude agent panel: one Claude Code session per open conversation (chatId).
  // Everything it says arrives on 'agent:event' (src/shared/claudeAgent.ts).
  agent: {
    start: (chatId: string, request: AgentStartRequest): Promise<AgentStartResult> => ipcRenderer.invoke('agent:start', chatId, request),
    /** Returns the message's id, which `rewind` takes. */
    send: (chatId: string, message: AgentMessageRequest): Promise<{ id: string | null; error: string | null }> =>
      ipcRenderer.invoke('agent:send', chatId, message),
    reply: (chatId: string, askId: string, reply: AgentReply): Promise<void> => ipcRenderer.invoke('agent:reply', chatId, askId, reply),
    interrupt: (chatId: string): Promise<{ error: string | null }> => ipcRenderer.invoke('agent:interrupt', chatId),
    setMode: (chatId: string, mode: AgentMode): Promise<{ error: string | null }> => ipcRenderer.invoke('agent:set-mode', chatId, mode),
    setModel: (chatId: string, model: string): Promise<{ error: string | null }> => ipcRenderer.invoke('agent:set-model', chatId, model),
    setEffort: (chatId: string, effort: AgentEffort | null): Promise<{ error: string | null }> => ipcRenderer.invoke('agent:set-effort', chatId, effort),
    /** A system notification, shown only while the window isn't in front. */
    notify: (chatId: string, notice: AgentNotice): Promise<void> => ipcRenderer.invoke('agent:notify', chatId, notice),
    /** Put files back to how they were before the message was sent. */
    rewind: (chatId: string, messageId: string): Promise<{ files: string[]; error: string | null }> =>
      ipcRenderer.invoke('agent:rewind', chatId, messageId),
    sessions: (folder: string): Promise<AgentSessionSummary[]> => ipcRenderer.invoke('agent:sessions', folder),
    history: (folder: string, sessionId: string): Promise<AgentEvent[]> =>
      ipcRenderer.invoke('agent:history', folder, sessionId),
    renameSession: (folder: string, id: string, title: string): Promise<{ error: string | null }> =>
      ipcRenderer.invoke('agent:rename-session', folder, id, title),
    archiveSession: (folder: string, id: string, isArchived: boolean): Promise<{ error: string | null }> =>
      ipcRenderer.invoke('agent:archive-session', folder, id, isArchived),
    branch: (folder: string): Promise<GitBranch | null> => ipcRenderer.invoke('agent:branch', folder),
    stop: (chatId: string): Promise<void> => ipcRenderer.invoke('agent:stop', chatId)
  },

  // Terminal panel. Main owns the shells and answers on 'terminal:event'; the
  // messages are in src/shared/terminal.ts. The renderer can't choose what runs.
  terminal: {
    /** Announce every open session on 'terminal:event', opening the first if there is none. */
    attach: () => ipcRenderer.send('terminal:attach'),
    send: (message: TerminalRequest) => ipcRenderer.send('terminal:message', message)
  },

  // App-level metadata
  app: {
    /** Reliable app version from app.getVersion() (preferred over the legacy appVersion constant). */
    getVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version')
  },

  // Windows/Linux title bar: the native window controls (titleBarOverlay)
  // follow the theme. Colours are '#rrggbb'; main validates them.
  titleBar: {
    setOverlay: (colors: { color: string; symbolColor: string }): void =>
      ipcRenderer.send('window:set-title-bar-overlay', colors)
  },

  // Settings › Appearance › Choose interface size: the whole-window zoom
  // factor (1, 1.1, 1.25, 1.5). Main owns, saves and applies it; each call
  // resolves to the factor now in force. Changes arrive on
  // 'interface-size:changed'.
  interfaceSize: {
    get: (): Promise<number> => ipcRenderer.invoke('interface-size:get'),
    set: (factor: number): Promise<number> => ipcRenderer.invoke('interface-size:set', factor),
    step: (step: 'in' | 'out' | 'reset'): Promise<number> => ipcRenderer.invoke('interface-size:step', step)
  },

  // Auto-update operations
  update: {
    /** Trigger a manual update check. Renderer should show feedback toasts. */
    check: (): Promise<void> => ipcRenderer.invoke('update:check'),
    /** Download the version the last check found (Settings › About › Update). */
    download: (): Promise<void> => ipcRenderer.invoke('update:download'),
    /** Quit the app and install the downloaded update. */
    install: (): Promise<void> => ipcRenderer.invoke('update:install'),
    /** Settings › About › Auto-update NovaPad changed. */
    setAuto: (on: boolean): Promise<void> => ipcRenderer.invoke('update:set-auto', on),
    /** Query whether auto-update is capable (packaged + writable install dir). */
    capable: (): Promise<boolean> => ipcRenderer.invoke('update:capable')
  },

  // IPC event listeners (main -> renderer)
  // Returns an unsubscribe function — call it in useEffect cleanup to remove
  // exactly this listener without disturbing others on the same channel.
  on: (channel: string, callback: (...args: unknown[]) => void): (() => void) => {
    const allowedChannels = [
      'menu:file-new', 'menu:file-open', 'menu:file-save', 'menu:file-save-as',
      'menu:file-save-all', 'menu:file-close', 'menu:file-close-all', 'menu:file-reload',
      'menu:folder-open', 'menu:folder-add', 'menu:folder-close', 'menu:find', 'menu:replace', 'menu:find-in-files', 'menu:mark',
      'menu:goto-file', 'menu:command-palette',
      'menu:settings-open', 'menu:shortcuts-open',
      'menu:whats-new-open',
      'menu:plugin-manager', 'menu:about',
      'menu:tools-open', 'menu:tools-hash',
      'menu:ai-assistant',
      'ai:stream-chunk', 'ai:stream-done', 'ai:stream-error', 'agent:event',
      'editor:command', 'editor:set-option', 'editor:set-language',
      'editor:set-encoding', 'editor:set-eol', 'editor:set-eol-marker',
      'ui:toggle-toolbar', 'ui:toggle-statusbar', 'ui:toggle-sidebar',
      'ui:toggle-split-view', 'ui:toggle-theme', 'ui:show-toast',
      'ui:toggle-notes', 'ui:toggle-terminal', 'terminal:event',
      'tab:next', 'tab:prev',
      'session:restore', 'app:before-close',
      'plugin:add-menu-item', 'plugin:insert-text', 'plugin:state-changed',
      'plugin:editor-get-text', 'plugin:editor-get-selection', 'plugin:editor-get-path',
      'plugin:open-csv-viewer',
      'file:externally-changed', 'file:externally-deleted',
      'search:chunk', 'search:progress', 'search:done',
      'largejson:progress', 'largejson:chunk',
      'menu:check-for-updates',
      'update:checking', 'update:available', 'update:not-available',
      'update:downloading', 'update:downloaded', 'update:error', 'update:disabled',
      'deeplink:open', 'deeplink:new',
      'interface-size:changed'
    ]
    if (!allowedChannels.includes(channel)) return () => {}
    const listener = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => callback(...args)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  },

  off: (channel: string) => {
    const allowedChannels = [
      'menu:file-new', 'menu:file-open', 'menu:file-save', 'menu:file-save-as',
      'menu:file-save-all', 'menu:file-close', 'menu:file-close-all', 'menu:file-reload',
      'menu:folder-open', 'menu:folder-add', 'menu:folder-close', 'menu:find', 'menu:replace', 'menu:find-in-files', 'menu:mark',
      'menu:goto-file', 'menu:command-palette',
      'menu:settings-open', 'menu:shortcuts-open',
      'menu:whats-new-open',
      'menu:plugin-manager', 'menu:about',
      'menu:tools-open', 'menu:tools-hash',
      'menu:ai-assistant',
      'ai:stream-chunk', 'ai:stream-done', 'ai:stream-error', 'agent:event',
      'editor:command', 'editor:set-option', 'editor:set-language',
      'editor:set-encoding', 'editor:set-eol', 'editor:set-eol-marker',
      'ui:toggle-toolbar', 'ui:toggle-statusbar', 'ui:toggle-sidebar',
      'ui:toggle-split-view', 'ui:toggle-theme', 'ui:show-toast',
      'ui:toggle-notes', 'ui:toggle-terminal', 'terminal:event',
      'tab:next', 'tab:prev',
      'session:restore', 'app:before-close',
      'plugin:add-menu-item', 'plugin:insert-text', 'plugin:state-changed',
      'plugin:editor-get-text', 'plugin:editor-get-selection', 'plugin:editor-get-path',
      'plugin:open-csv-viewer',
      'file:externally-changed', 'file:externally-deleted',
      'search:chunk', 'search:progress', 'search:done',
      'largejson:progress', 'largejson:chunk',
      'menu:check-for-updates',
      'update:checking', 'update:available', 'update:not-available',
      'update:downloading', 'update:downloaded', 'update:error', 'update:disabled',
      'deeplink:open', 'deeplink:new',
      'interface-size:changed'
    ]
    if (allowedChannels.includes(channel)) {
      ipcRenderer.removeAllListeners(channel)
    }
  },

  // Renderer -> main replies
  send: (channel: string, ...args: unknown[]) => {
    const allowedChannels = [
      'app:close-confirmed',
      'app:close-cancelled',
      'app:renderer-ready',
      'plugin:editor-get-text:reply',
      'plugin:editor-get-selection:reply',
      'plugin:editor-get-path:reply',
      'plugin:invoke-menu-click',
      'dev:toggle-devtools',
      'session:save',
      'ui:state-changed',
      'window:minimize',
      'window:toggle-maximize',
      'workspace:folder-changed'
    ]
    if (allowedChannels.includes(channel)) {
      ipcRenderer.send(channel, ...args)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)

export type ElectronAPI = typeof api
