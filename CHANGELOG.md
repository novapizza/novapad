# Changelog

All notable, user-facing changes to NovaPad are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

This log starts at **1.5.8**; for earlier releases see the Git history and the
per-version notes in `src/renderer/src/components/WhatsNewTab/releaseNotes.tsx`.

## [Unreleased]

### Added
- **The pixel skirmish plays for Claude too.** It runs in the prompt box while Claude works and
  stops when Claude needs your answer. Settings › AI assistant › Animate while answering turns it
  off for both.
- **Ask Claude remembers your mode.** Ask before edits, Edit automatically, Auto-approve or Plan
  only: the one you picked last is chosen the next time you open NovaPad.
- **Workspaces.** The File browser holds several folders at once (Add folder to workspace, in its
  header or the File menu), each with its own tree. Save the set as a named workspace, then
  rename, load or delete it from the workspace menu. Go to file and Find in files search every
  folder; the terminal and Claude start in the first one.
- **Choose how Mermaid diagrams look.** Settings › Editor › Choose diagram style draws the Markdown
  preview's diagrams as Modern, Classic, Sketch, Technical or Presentation. A diagram that sets its
  own `look` keeps it.

### Changed
- **Mermaid diagrams use the Modern style**: pastel fills, strong outlines and bold labels. Pick
  Classic for the softer look they had before.
- **Mermaid diagrams follow dark mode** in the Markdown preview. Exported HTML and PDF keep light
  diagrams.

## [1.9.0]

### Added
- **Claude works in your project.** With Claude Agent chosen and a folder open, the panel is
  Claude Code at work there, even with no file open: Claude edits files, runs commands and uses your own skills,
  MCP servers and `CLAUDE.md`. Edits wait for you with a diff and commands are shown in full; you
  can allow, always allow, or decline and say what to do instead. Rules already in your Claude Code
  settings still apply. Type `/` for commands and `@` for files, switch to Plan only,
  Edit automatically or Auto-approve (Claude works without asking, and Claude Code's safety check
  blocks risky steps), reopen, rename or archive past conversations, and undo Claude's file edits
  back to any message. Choose how hard Claude thinks, see the git branch it works on and how full the
  conversation is, and get a notification when Claude is done or needs you while you're in another app. NovaPad asks once
  whether you trust a folder. Needs Claude Code 2.1.327 or later.
- **Take only part of an edit.** When Claude's edit has several changes, untick the ones you don't
  want: the diff shows what is left, and Claude is told what you left out.
- **Several Claude conversations at once.** New conversation opens a tab next to the ones that are
  still working, up to five. A tab shows when Claude is working, needs your answer or is done.
- **Attach files for Claude.** Use the paperclip in the prompt box, drop files on the panel or paste
  them, up to 10 a message. Pictures, PDFs and small text files are sent with the message; for
  anything else, a folder included, Claude gets the path and opens it itself.
- **Your own Claude Code.** Settings › AI assistant › Choose provider › Claude Agent runs the
  Claude Code installed on your computer, signed in with `claude auth login`; NovaPad stores no
  key. Test reads the account and its models without sending a message.
- **VS Code themes.** Settings › Appearance › Theme kind chooses between NovaPad's own colours and a
  VS Code theme. A VS Code theme sets every colour: the editor's background exactly, the window's
  close to it, the accent on buttons and selected items, the text styles with their italic, bold
  and underline, and the selection, find and current-line colours. Pick one for dark
  mode and one for light in Settings › Editor colours (or `VS Code theme › …` in the command
  palette); picking one switches to its mode. Ten are built in: One Dark Pro, Tokyo Night,
  Catppuccin Mocha, GitHub Dark, Nord and Gruvbox Dark; GitHub Light, Catppuccin Latte, Tokyo Night
  Light and Gruvbox Light.
- **Import a VS Code theme.** Editor colours › More themes › Import .json… (or `Import VS Code theme…`
  in the command palette) reads a theme `.json` (comments and `include`
  files allowed) and makes it the theme for its mode. Undo puts the previous theme back.
- **Browse Open VSX.** Settings › Editor colours › More themes searches the theme extensions on
  open-vsx.org, most downloaded first, and previews each one's themes; picking one uses it, the same
  as an import. The extension is downloaded, checked against its published SHA-256 and read in
  memory; nothing is installed or run.

### Changed
- **Ask Claude.** With Claude Agent chosen, Ask AI is called Ask Claude and has Claude's logo, and your
  messages in the panel are in Claude's colour.
- **One Ask AI button.** The floating button over the editor and its setting, Show provider badge,
  are gone. Ask AI on the toolbar opens and closes the panel, and is marked while it's open;
  `Ctrl+Shift+A` works as before. With AI on, the button is disabled while there is nothing to ask
  about, and its tooltip says what to open.
- **A tidier AI panel.** The prompt box now holds its own controls (mode, model, what is sent, Send)
  and grows as you type, and the panel opens about 450px wide instead of taking almost half the
  window. With Claude Agent and no folder open, it offers to open one.
- **Smoother answers from Claude.** Words appear at an even pace instead of in bursts, new steps fade in
  and the panel glides along with them, and long conversations take less work to draw. It keeps still
  while you read further up, and follows your system's reduced motion setting.
- **Links in AI answers show their full address** next to the label, and images in answers are not
  loaded.
- Each theme kind keeps its own choices: NovaPad's accent, bases, presets and changed colours wait
  untouched while a VS Code theme is on, and switching back restores them.
- Choosing an Editor colours preset takes the whole preset: colours you changed for that mode are
  reset.

### Fixed
- **Save and Open dialogs always appear.** If NovaPad's window had lost focus when you chose Save,
  Open or Install plugin, nothing happened. The dialog now opens anyway.

## [1.8.0]

### Added
- **Terminal.** View › Terminal (`` Ctrl+` ``) opens a shell in NovaPad, in up to eight tabs:
  PowerShell 7 on Windows (`pwsh`, which must be installed), your default shell on macOS and Linux.
  It docks at the bottom or to the right, or floats over the editor, next to the File Explorer and
  in its folder. Closing the panel keeps the shells running; moving it keeps them and what they
  printed. NovaPad remembers where it was.
- **A pixel skirmish while the AI answers.** Two small squads trade shots across the chat box, and
  a robot strolls between them, until the answer finishes. It fades back when you start typing and
  stays off when your system asks for reduced motion. Turn it off in Settings › AI assistant ›
  Animate while answering.

### Changed
- **Choose interface size** in Settings › Appearance replaces Zoom window: 100%, 110%, 125% or
  150% for text, icons and controls. View › Zoom In, Zoom Out and Reset Zoom move one size at a
  time and stop at the ends. An earlier zoom level carries over to the nearest size.

### Fixed
- **Ctrl/Cmd + scroll zooms the editor text again.** `Ctrl/Cmd+0` resets it together with the
  window zoom.
- **Plugin commands show up when NovaPad starts.** The command palette, and the in-window Plugins
  menu on Windows and Linux, now list the commands of plugins loaded at start-up; before, they
  appeared only after a plugin was installed or reloaded.

## [1.7.0]

### Added
- **Custom colours.** Settings › Appearance sets an accent and a window tint for light and dark.
  Settings › Editor colours starts from a preset (NovaPad, Paper, Solarized Light, Dracula) and
  sets the colour of each kind of text.
- **Auto-update NovaPad** setting, off by default: downloads updates by itself and installs them
  on quit.

### Changed
- **New look shared with the other Nova apps.** Manrope type, greys with one purple accent, Nova's
  buttons, menus, dialogs and toasts, a light/dark switch in the top bar, and a toolbar that folds
  into More when the window is narrow. On Windows and Linux the menus sit at the left of the top
  bar, followed by Back, Forward, theme and Settings, and all of them fold into one … button when
  the window is narrow.
- **Settings is one page.** The gear opens every setting on one page. Keyboard shortcuts, the AI
  assistant, plugins (was Plugin Manager), release notes (was the What's New tab) and About (was
  a dialog) are sections of it. A dot on the gear marks unread release notes; nothing opens by
  itself after an update.
- **Updates wait for you.** NovaPad checks for new versions but downloads one only after Update in
  Settings › About, and installs it on Restart. It no longer installs on quit unless Auto-update
  NovaPad is on.
- **Compare and Transform** open as pages with a Back arrow in the top bar.
- Toasts, menus and labels use sentence case and plain wording ("Couldn't save notes.txt", with the
  reason on a second line).

### Fixed
- **Go to line…** in the editor's right-click menu opens the line box again.
- **Check for Updates always answers.** On a copy that can't update itself (a portable copy in a
  read-only folder, a Linux rpm/deb install), it now says why instead of doing nothing.

## [1.6.18]

### Changed
- **Open dialogs show hidden files and folders.** File → Open File, Open Folder, plugin install
  and Tools → Hash → Generate from files now list hidden items (for example `.config` or `.env`),
  so you can pick them without typing the path.

## [1.6.17]

### Added
- **Split View now works like Notepad++'s two views.** The right-hand view has its own tabs, so
  you can put two different files side by side. Right-click a tab for **Move to Other View** or
  **Clone to Other View** (a clone is the same document in both views: edits show in both,
  cursor and scroll stay separate). Menus, shortcuts and Find act on the view you last clicked
  in, and new files open there. Closing a clone in one view keeps it open in the other. The
  views are restored with your session. View → Split View still clones the current file; the
  **×** at the end of the right-hand tab bar (or unticking the menu) moves its tabs back.
- **File → Close Folder.** Closes the open folder without closing your tabs. Also offered at the
  bottom of the file search (Ctrl+E), which now shows the folder it searches and a **Change…**
  link.

### Changed
- **File search (Ctrl+E) and Find in Files skip binary files and build output.** Images, compiled
  objects, archives, fonts, media and similar files are no longer indexed, and folders such as
  `node_modules`, `out`, `dist`, `target`, `obj`, `__pycache__` and `coverage` are not walked, so
  your source files reach the search instead of build output. Find in Files still includes a
  binary type when you name it in the file filter (for example `*.dat`).

## [1.6.16]

### Added
- **NovaPad Paper theme.** A calm, neutral light theme: pure-grey text and lines, a white frame
  around the editor, grey hover and selection, fuchsia kept only for emphasis, slightly larger
  interface text (14px) and rounder corners. Pick it in Settings → Appearance → Themes. NovaPad
  Light is unchanged.

## [1.6.15]

### Added
- **LaTeX formulas in the Markdown preview.** `$…$` inline, `$$…$$` and ```` ```math ```` blocks
  render as typeset math (KaTeX). Double-click a formula block to edit its source; HTML and PDF
  exports keep the formulas. AI Assistant replies render formulas too. Settings → Editor →
  "Treat $…$ as inline math" turns off single-dollar math for documents full of prices (`\$`
  always gives a literal dollar).

### Changed
- **Tools menu is shorter.** MD5, SHA-1, SHA-256 and SHA-512 now sit under one **Tools → Hash**
  submenu instead of four separate top-level entries.
- **Settings menu has an icon on every entry**, so General, Editor, Appearance, New Document,
  Backup, Auto-Completion and AI Assistant line up with the rest of the menu.

## [1.6.14]

### Fixed
- **macOS: "Restart & update" works on the first click.** Previously the app hid its window instead
  of quitting, so the update didn't install until you clicked several times.
- **Large UTF-8 files opened with garbled characters.** Encoding detection only sampled the first
  64 KB, so files whose first non-ASCII character came later (for example large CSV exports) were
  read as ISO-8859-1. A file that is valid UTF-8 throughout now always opens as UTF-8.

## [1.6.13]

### Added
- **Edit Markdown in the preview.** Double-click a heading, paragraph, list item, table row, quote
  or code block in the Markdown preview to edit its source in place: `Enter` saves (`Ctrl+Enter` in
  code blocks), `Esc` cancels, `Ctrl+S` saves the file. Each edit is one undo step in the editor.
  Turn it off under *Settings → Editor → Enable MD edit in preview mode*.

### Changed
- **Faster Markdown preview while typing.** The preview now re-renders after a short pause in
  typing instead of on every keystroke, so long documents no longer slow the editor down.

## [1.6.12]

### Changed
- Maintenance release to confirm Windows auto-update works from 1.6.11. No functional changes.

## [1.6.11]

### Fixed
- **Windows auto-update rejected new versions.** Builds 1.6.7 to 1.6.10 set the wrong publisher name
  in `app-update.yml`, so the updater refused correctly signed updates. The publisher name now matches
  the signing certificate (`Creativeforce.io, Inc.`). Users on 1.6.7 to 1.6.10 must install 1.6.11 by
  hand once.

## [1.6.10]

### Fixed
- **Windows app icon looked small.** The Windows icon (`icon.ico`) kept the macOS icon margin, so the
  tile filled only ~81% of its frame and looked smaller than other apps on the taskbar, Start menu
  and in Explorer. It now fills ~94%, as the pre-redesign icon did. macOS and Linux icons are
  unchanged.

## [1.6.9]

### Changed
- **Nova Suite redesign.** New default **NovaPad** theme (night surfaces, fuchsia accent, matching
  Monaco `novapad-dark` palette) and **NovaPad Light** (replaces the blue Light theme under the same
  `light` id). The previous dark theme is now the optional **Dracula** theme; Solarized Light is
  unchanged. Saved `dark` configs move to NovaPad.
- Toolbar icons are monochrome, in 32 px buttons, with **Ask AI** at the right end. The title strip
  (macOS) and menu bar (Windows/Linux) gain a centered search field that opens Go to File
  (`Ctrl+E`, `>` for commands). Status bar is a neutral strip; tabs and the side rail use a thin
  accent rule. The Welcome screen is redrawn in two columns with a "New in" card.
- New installs default the editor font to JetBrains Mono (bundled).
- **New app icon.** NovaPad uses the Nova Suite icon (dark tile, fuchsia glow, braces, gradient N
  with a white star) for the macOS, Windows and Linux app icons and in-app on the Welcome screen,
  About dialog, What's New tab and tab strip.

## [1.6.8]

### Added
- **Table Lens (CSV preview) catches up with devtool.** Multi-line cell editor (double-click,
  `Enter`, `F2` or start typing; arrows/`Tab` move the selection, `Delete` clears); Excel-style fill
  handle with series fill (codes like `A0001`, numbered text, ordinals, dates, weekdays, months,
  quarters) and *Copy cells / Fill series* options; paste ranges from Excel/Sheets with `Ctrl+V` and
  a *Paste values…* dialog that can target a new column; insert, rename (double-click the header)
  and duplicate columns; shift-click to select a range of rows; undo/redo, find & replace, a
  sum/average/count footer and multi-column sort.
- **Saving from Table Lens.** `Ctrl+S` in the table writes it into the tab's text and saves the
  file, keeping the original delimiter, line endings and encoding. Unsaved table edits mark the tab
  as modified (so Save All, AutoSave and the close/quit prompts include them) and move into the text
  when you switch tabs or close the preview. If the text was also edited by hand, NovaPad asks before
  replacing it.

## [1.6.7]

### Added
- **Large JSON record viewer.** `.json` / `.ndjson` / `.jsonl` files of 50 MB or more open in a
  record viewer instead of the text editor. The file is indexed in a worker (an array of records or
  NDJSON; ~7 s per GB) and browsed as a virtual list with per-record tree expansion, text filter,
  dot-path *Extract* across every record (inline preview + export to file), per-record edit (Monaco
  modal) and delete with undo/redo, and `Ctrl+S` / Save As that stream the changes to disk through
  a temp file. Files below the threshold are untouched. Deep single-object JSON and UTF-16 sources
  are refused with a clear message.
- **AI Assistant on the toolbar and in the Settings menu.** A sparkle button after Notes on the
  toolbar opens the assistant (or *Settings ▸ AI Assistant* while it is still off), and the
  *Settings* menu now links straight to the AI Assistant page — both were missing, so the feature
  was hard to find before a key was set up.

### Fixed
- **Opening a file from Explorer while NovaPad was closed did not focus it.** Restoring the last
  session could switch back to the previously active tab, and a file that was already in the
  session opened a second tab. The file you opened is now focused, in its existing tab. On Windows
  the already-open check also ignores path case and slash direction.
- Opening a file over ~512 MB no longer fails with the V8 internals message *Cannot create a string
  longer than 0x1fffffe8 characters*. Non-JSON files above 256 MB are refused up front with the file
  size and the limit in the message.
- Every file open and save shipped a second full copy of the file over IPC: the 16 KB Magika sample
  was a view onto the whole file buffer, and structured clone serialises the entire backing buffer.
  It is now a real 16 KB copy.

## [1.6.6]

### Added
- **Linux builds.** `pnpm run package:linux` produces an AppImage, an rpm, and a deb. The rpm/deb
  add an app-menu entry, icons, *Open With* for text/source files, and the `novapad://` link
  handler; tagged releases now publish Linux packages and `latest-linux.yml` so the AppImage can
  auto-update (rpm/deb installs update through a new package). On Linux the in-app menu bar is the
  only one (Alt no longer reveals a second native bar), Alt-key menu mnemonics work as on Windows,
  and files opened from GNOME-style file managers (passed as `file://` URIs) load correctly.
- **Search in Markdown Preview.** The preview pane has a search bar (magnifier button in the
  header, or `Ctrl/Cmd+F` while the preview is focused or fullscreen) with match count,
  Enter / Shift+Enter navigation, and live highlighting of every match in the rendered document.
- **Reload from Disk** in the tab right-click menu. Dirty buffers ask for confirmation before
  unsaved changes are discarded — the same confirmation now also guards *File ▸ Reload*.
- **Model picker for the AI assistant.** Settings ▸ AI Assistant lists every chat model the stored
  API key can use (all pages of the list, with display names), loaded automatically once a key
  exists and refreshable on demand. The AI chat panel header has a model dropdown backed by the
  same list. TTS, image, live-audio, embedding and Gemma models are filtered out; *Custom…* still
  accepts any model id, and *Test connection* no longer overwrites a custom id.

### Fixed
- Pasting a very long search term no longer breaks the Find & Replace dialog layout: status
  messages and result toasts now truncate the quoted pattern to 60 characters and wrap instead of
  overflowing the window.

## [1.6.5]

### Added
- **Command palette.** `Ctrl/Cmd+Shift+P` opens a fuzzy-searchable list of everything NovaPad can do —
  every menu command, all 9 developer tools, the 3 colour themes, the 8 Settings categories, and any
  plugin-contributed menu items. Matching runs over each command's label, section and keywords, so
  "enc" finds *Encode in UTF-8*; each row shows the command's current shortcut. Commands that can't
  run in the current context (no file open, no workspace folder, a read-only buffer) are omitted, and
  the five most recently run commands sort first on an empty query.
- **One palette, two modes.** A leading `>` searches commands and no prefix searches files; deleting or
  typing the `>` switches between them without closing the overlay. File mode is the former Quick Open,
  behaviour-for-behaviour.
- **Command registry** (`src/renderer/src/commands/`). A command's id, label, section, default binding,
  availability predicate and handler are now declared together in one module, which the palette, the
  keyboard dispatcher, the Shortcuts editor and both menus all read from. Adding a tool or a theme
  contributes a palette entry with no registry edit.
- *Search ▸ Command Palette* in both the native menu and the Windows menu bar; the latter also gains a
  *Go to File* entry it never had.
- Print, Export to PDF, Mark, Close All Files, Sort Lines, Title Case, Insert Date & Time, Trim Trailing
  Whitespace, Fold/Unfold All, Column Select Mode, encoding and EOL conversion, the Settings categories,
  the colour themes, What's New, About and Check for Updates are all reachable from the palette.

### Changed
- **`Ctrl/Cmd+Shift+P` now opens the Command Palette.** It previously opened *Go to File*, which moves to
  **`Ctrl/Cmd+E`** (VS Code's own alias for the file finder). `Ctrl/Cmd+P` still toggles Preview.
- Native menu accelerators for app commands are now **display-only** (`registerAccelerator: false`): the
  menu still shows each key, but the renderer owns dispatch. This is what makes rebinding take effect.
  OS roles (Undo, Redo, Cut, Copy, Paste, Select All, Minimize, Zoom, Quit) and `F12` keep their native
  accelerators and are not rebindable.
- *Settings ▸ Keyboard Shortcuts* now lists every bindable command in the app, grouped into more sections
  than the previous five, and no longer carries the "full runtime re-binding will land in a follow-up"
  caveat.

### Fixed
- **Rebinding a keyboard shortcut now works.** The Shortcuts editor saved the override and redrew the
  menu text, but nothing applied it at runtime — the new key did nothing while the old one kept working.
  Every binding now resolves through a single handler that reads `config.shortcuts`, so a rebind applies
  immediately, with no restart, and Reset restores the default just as fast.
- **Conflicting shortcuts are surfaced.** Two commands sharing a key now warn on both rows and name which
  one wins (the first in registry order). Combos that can't be captured — the OS `role:` accelerators and
  `F12` — are refused with an explanation instead of being silently accepted.
- ***Edit ▸ Indent Selection* and *Outdent Selection* did nothing.** Both menus dispatched a command with
  no handler anywhere. They now run Monaco's indent/outdent actions. Typing Tab in the editor is
  unaffected — that key is deliberately never claimed as a shortcut.
- **Undo and Redo did nothing from the Windows menu bar and the toolbar.** Both dispatched an event with
  no listener. (The native macOS menu was unaffected — it uses OS roles.)
- ***Edit ▸ Begin/End Select* was disabled in both menus** despite being fully implemented. Enabled.
- **A shortcut could fire twice.** `Ctrl/Cmd+Shift+A` (AI Assistant) and `Ctrl/Cmd+Shift+N` (Notes) were
  registered both as native accelerators and as renderer keydown handlers; with focus outside the editor
  both ran, so the panel toggled straight back shut. There is now exactly one path per keystroke.
- **Sticky Notes.** A new *Notes* view (`Ctrl/Cmd+Shift+N`, the sticky-note icon at the right end of the
  toolbar, or *Tools ▸ Notes*) holds short plain-text notes that save themselves as you type and
  persist across restarts. It stacks **below** the File Explorer with a draggable divider rather than
  replacing it, so opening Notes never costs you the file tree, and each view has its own ✕. Notes are never documents: they don't occupy a tab, never show a dirty
  indicator, and never raise a save prompt on quit. Create, edit, pin, tint (six theme-resolved colours),
  delete, and filter by title or body. Stored in `notes.json` in the app's config folder as **plain,
  unencrypted text**.
- **Send Selection to Note.** An editor context-menu action that copies the current selection into a new
  note, tagged with the buffer's language. The document is not modified.
- **Insert Note at Cursor.** Drops a note's body at the cursor, replacing the selection if there is one, as
  a single undoable edit. Disabled when no editable file buffer is active.
- **Open Note as Tab.** Graduates a note into an ordinary untitled buffer with the note's language applied.
  The note stays in the panel; the tab is a snapshot.
- `view.notes` is registered in *Settings ▸ Keyboard Shortcuts* under **View**.

### Fixed
- **The sidebar now reopens on the panel you left it on.** *Symbols* and *Document Map* silently fell back
  to *File Browser* after a restart because the session validator's panel allowlist had drifted from the
  set of panels that actually exist.
- **App config is written atomically.** `config.json` and `notes.json` are now written to a temp file in the
  same directory and renamed over the target, so a crash or power loss mid-write leaves the previous
  contents intact instead of a truncated file.

## [1.6.0]

### Added
- **AI Assistant (optional, off by default).** Register a Google Gemini API key in
  *Settings ▸ AI Assistant* and a Gemini badge appears at the bottom-right of the editor; clicking it
  (or `Ctrl/Cmd+Shift+A`, or *Tools ▸ AI Assistant*) opens a resizable chat panel docked beside the
  document. Ask questions about the open file, or use the quick actions to summarize, explain, remove
  duplicates, sort, clean up whitespace, convert between formats, or generate a regex.
- **AI edits are always reviewed before they land.** Any action that rewrites text produces a diff with
  *Apply* / *Discard* / *Open in new tab* rather than writing into the buffer. Applying is a single
  `Ctrl+Z` to undo, and an edit generated against a document you have since changed is refused instead
  of overwriting it.
- **"Build a regex" feeds Find & Replace** instead of rewriting the document — the generated pattern
  opens in the existing Find & Replace dialog.
- **The chat states what it sends, every turn.** A context chip above the input names the exact scope
  (selection or whole file), line count, and size before you press Send, and you can switch scope or
  send no document context at all. The file name and language are included; the full path is not.
  Files over the large-file threshold are restricted to an explicit selection.
- **API keys are stored in the OS credential store** (`safeStorage` — Keychain / DPAPI / libsecret),
  never in `config.json`. The key is handled only by the main process and is never readable from the
  editor UI; Settings shows just a last-4 hint plus *Replace* / *Remove*. A **Test connection** button
  validates the key and lists the models it can actually use. On systems with no credential store
  available, NovaPad refuses to store a key rather than writing a weakly-protected one.
- Conversations are kept in memory per tab and discarded when NovaPad closes, so document excerpts are
  never written to a second location on disk.

### Fixed
- **The editor no longer freezes after a confirmation prompt.** Every confirm/alert prompt (closing
  an unsaved tab, quitting with unsaved changes, deleting a file, switching workspace, uninstalling
  a plugin) is now a native OS dialog served by the main process. These previously used the
  renderer's `window.confirm()`/`alert()`, which stalled the editor's render scheduler — once the
  prompt was dismissed the editor stopped painting and ignored all keystrokes for the rest of the
  session, even though the tab bar kept responding.
- **Bulk actions prompt one file at a time.** *Close All*, *Close Others* and *Save All* now wait for
  each prompt before raising the next. Previously they fired every dialog at once, stacking N native
  windows on top of each other with no way to tell which file each one referred to.

## [1.5.9]

### Added
- **"Auto word wrap on long lines" setting** (Settings ▸ Editor, default **on**). Controls whether
  beautifying or pasting content with over-long lines auto-enables Word Wrap. Turn it off to keep
  the app from ever toggling Word Wrap for you.

### Fixed
- **Find & Replace no longer loses editor focus on close.** Closing the dialog (Esc or the ✕
  button) now returns keyboard focus to the editor, so typing and shortcuts work immediately
  without clicking back into the document.
- **Find & Replace no longer gets stuck behind other overlays.** The full-screen dialogs that
  share the top overlay layer (Find & Replace, About, Quick Open, Tools) are now mutually
  exclusive — opening one closes the others. Previously a second overlay's backdrop could sit on
  top of Find & Replace, leaving it visible but unclickable.

## [1.5.8]

### Added
- **Deeplinks (`novapad://`)** — open files in NovaPad from a link (e.g. posted in Slack).
  Three verbs:
  - `open?url=<https>[&line=N][&col=M]` — fetch a remote file into a **read-only** tab.
  - `preview?url=<https>[&line=N][&col=M]` — same as `open`, then open the preview pane.
  - `new?title=…&content=…&lang=…` (or `contentBase64=…`) — new **editable** tab from inline content.

  Targets are `https`-only and credential-free; unknown hosts require confirmation (with an
  "Always Allow" allowlist persisted to `deeplink.json`). Fetches are capped at 10 MB / 15 s and
  redirects are re-validated against the trusted hosts. See `.docs/features/deeplink/README.md`.
- **Preview toggle buttons on the tab bar** — for previewable files (Markdown, JSON, CSV, SQL plan),
  two buttons next to `+`: **Preview** (replaces the editor in the current tab) and
  **Open Preview to the Side** (same as `Ctrl/Cmd+P`).
- **Theme picker & Solarized Light.** Settings ▸ Appearance shows a **Current theme** row that
  opens a slide-in picker with visual theme cards; selecting one previews it live. A new
  **Solarized Light** theme joins **Dark** (Dracula) and **Light** (Blue). The gear menu's old
  "Toggle Dark Mode" entry is now **Themes**, which opens the picker.

### Changed
- **Rebrand — new logo & app icon.** New NovaPad "`{ N }`" mark (magenta/violet on a dark
  ground) replaces the old "N+" placeholder across the title bar, tab icons, Welcome screen,
  About dialog, and What's New. Regenerated the macOS/Windows/Linux app icons (`.icns` / `.ico`
  / PNG set). The Welcome / About / What's New logos use an animated (SMIL) SVG.
- **New dark theme derived from the logo.** Light mode keeps its familiar **blue** accent; dark
  mode adopts a **Dracula**-based palette (editor + surrounding chrome kept in one tone) with a
  **violet** accent. JSON preview syntax colors follow each theme.
- **What's New now activates on first launch of a new version** when the workspace is empty
  (it opens in the background when a session with files was restored, as before). Its header
  gained the app name and a larger logo.
- **Zoom now zooms the whole window** (UI + editor) via Zoom In / Out / Reset
  (`Ctrl/Cmd` `+` / `-` / `0`) and works everywhere, including the Welcome screen and
  virtual tabs. The level is remembered across launches. `Ctrl`+mouse-wheel no longer zooms
  the editor font, matching VS Code / Cursor defaults.

### Fixed
- **Zoom In / Out / Reset did nothing unless a file was open in the editor** — they only drove
  Monaco's per-editor font zoom. They now control whole-window zoom and always work.
- **Settings page reset its selected category** when you switched to another tab and back — the
  active category is now preserved.

[Unreleased]: https://github.com/novapizza/novapad/compare/v1.9.0...HEAD
[1.9.0]: https://github.com/novapizza/novapad/compare/v1.8.0...v1.9.0
[1.8.0]: https://github.com/novapizza/novapad/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/novapizza/novapad/compare/v1.6.18...v1.7.0
[1.6.18]: https://github.com/novapizza/novapad/compare/v1.6.17...v1.6.18
[1.6.17]: https://github.com/novapizza/novapad/compare/v1.6.16...v1.6.17
[1.6.16]: https://github.com/novapizza/novapad/compare/v1.6.15...v1.6.16
[1.6.15]: https://github.com/novapizza/novapad/compare/v1.6.14...v1.6.15
[1.6.14]: https://github.com/novapizza/novapad/compare/v1.6.13...v1.6.14
[1.6.13]: https://github.com/novapizza/novapad/compare/v1.6.12...v1.6.13
[1.6.12]: https://github.com/novapizza/novapad/compare/v1.6.11...v1.6.12
[1.6.11]: https://github.com/novapizza/novapad/compare/v1.6.10...v1.6.11
[1.6.10]: https://github.com/novapizza/novapad/compare/v1.6.9...v1.6.10
[1.6.9]: https://github.com/novapizza/novapad/compare/v1.6.8...v1.6.9
[1.6.8]: https://github.com/novapizza/novapad/compare/v1.6.7...v1.6.8
[1.6.7]: https://github.com/novapizza/novapad/compare/v1.6.6...v1.6.7
[1.6.6]: https://github.com/novapizza/novapad/compare/v1.6.5...v1.6.6
[1.6.5]: https://github.com/novapizza/novapad/compare/v1.6.0...v1.6.5
[1.6.0]: https://github.com/novapizza/novapad/compare/v1.5.9...v1.6.0
[1.5.9]: https://github.com/novapizza/novapad/compare/v1.5.8...v1.5.9
[1.5.8]: https://github.com/novapizza/novapad/releases/tag/v1.5.8
