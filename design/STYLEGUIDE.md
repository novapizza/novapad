# NovaPad Style Guide

NovaPad follows the Nova Style Guide (`~/Documents/SaaS/Nova/STYLEGUIDE.md`). This file holds only what that guide leaves to the app: NovaPad's screens, its words, its extra colours, its sign-off, and where it differs from Nova and why. Started 2026-12-05.

Where Nova has no rule for a screen (tabs, sidebar, editor, previews), the section copies the closest rule and names it. NovaFinder (`~/Documents/SaaS/Nova/NovaFinder/STYLEGUIDE.md`) and NovaGitX (`~/Documents/SaaS/Nova/novagitx/design/STYLEGUIDE.md`) already solved tabs, sidebars, side panels and status bars; NovaPad copies them where it can, so the apps match.

Jasper approved the decisions marked with his name on 2026-12-05. The [Survey](#survey-2026-12-05) at the end records the app as it was before the restyle and goes once the restyle lands.

## Screens

One main window. With no tab open it shows **Welcome**. With a tab open:

- **Top bar** across the whole window.
- **Toolbar** under it (hideable from View › Toggle Toolbar).
- **Sidebar** at the left: File browser, Search, Function list, Document map, Plugins, with Notes stacked under the open panel.
- **Main column:** the tab bar, then the editor (Monaco). Split view adds a second tab bar and editor at the right.
- **Side panels** at the right, one at a time: Preview (Markdown, JSON, CSV, SQL plan) and AI assistant. The terminal can dock to the right of them.
- **Bottom panel** under the editor: Find results and the terminal.
- **Status bar**, then the **bottom bar** with the sign-off.

Over these: Settings, the command palette (files, commands, go to line), the Find panel, the floating terminal, the Tools dialog, the Compare and Transform pages, full-screen preview, the Large JSON viewer, context menus, toasts and tooltips.

### Levels

| Level | Fill | Surfaces |
|---|---|---|
| Lowest | `content` | The tab bar, previews, Welcome, the Settings page |
| Bars | `toolbar` | Top bar, toolbar, sidebar, side panels, the bottom panel, status bar, and the editor (the `editor` role) |
| Top | `elevated` | Controls on the bars, tabs, menus, callouts, the Find panel, dialogs, toasts, the bottom bar |

Monaco's `editor.background` takes the `editor` role, which is `toolbar`: one layer above `content` (Jasper, 2026-12-05, after trying `content`). The selection and match tints mix into it, and text styles are held to 4.5:1 on it. Resize handles between panels are a 1px `line` with the resize pointer and no hover colour (today they turn purple and animate).

### Top bar

Nova's top bar, 53px, the traffic lights at (20, 19). Replaces today's 44px QuickStrip.

- **Left:** the logo at 30px and "NovaPad" at the Logo rank, from x 96. The logo is today's `{N}` mark, `assets/logo-mark.svg` (Jasper, 2026-12-05; see Differs).
- **Middle:** the search field that opens the command palette. Nova's text field box, its 16px search icon 7px in, placeholder "Search files, > for commands", the ⌘E key cap at its right (Nova › Key caps).
- **Right, the page's slot:** Back and Forward (`ICON_BUTTON`, disabled when there's nowhere to go), `gap-3`. The sidebar toggle went; the toolbar's Files button opens and closes the File browser (Jasper, 2026-12-05).
- **Right, the app's own:** theme (moon / sun, new) and Settings. Today's gear opens a two-item menu (Themes, Settings); the gear now opens Settings itself, shows the on state and closes it again (tooltip "Close").
- **Windows and Linux** (Jasper, 2026-12-05): Nova's mirrored top bar, 53px, with the native window controls at the right (`titleBarOverlay`). The menus (File, Edit, Search, View, Encoding, Tools, Plugins, Window, Help) sit at the left as text buttons at the Control rank (`h-8 px-2.5 rounded-lg`, `fg-secondary`, `toolbar-hover` and `fg` under the pointer, the open one in the on state), each opening a Nova menu. Alt mnemonics keep working. After them come the page's slot and the app's buttons in the macOS order: Back, Forward, theme, Settings (Jasper, 2026-12-08: Windows users expect the menus first). When the bar runs short, the search field folds to its icon button first; with no room left after that, the NovaPad name goes, then the logo, then the menus and the four buttons fold into one More button (`…`, framed like the other icon buttons, carrying Settings' new-things dot). Its menu holds File to Help as submenus, then Back, Forward, Dark theme and Settings; Alt+letter opens More and that submenu (Jasper, 2026-12-08). Measured, no breakpoints (`utils/topBarFit.ts`). The search field stays in the middle, the logo and name at the right before the window controls. Today's separate menu bar row goes.

### Toolbar

Nova has no second bar. Every one of today's 25 buttons stays (Jasper, 2026-12-05), in a reduced button style NovaPad tries out here (see Differs):

- **`TOOL_BUTTON`** (in NovaPad's `button-classes.ts`): `w-7 h-7 rounded-md`, no fill or edge at rest, a 14px icon in `fg-secondary`. Under the pointer the `toolbar-hover` fill and an `fg` icon, like Nova's bare row actions. On state: the on strip along its bottom edge. Disabled: `fg-disabled`, no hover.
- **Bar:** 33px including its `edge-b` (the 28px buttons 2px from each edge), `bg-toolbar` (Jasper, 2026-12-05: thinner). Buttons in a group touch, so their hover fills meet; groups `gap-3` (Jasper, 2026-12-05), no divider lines.
- **Groups:** Files (the File browser, first at the left so it folds last; Jasper, 2026-12-05), File (New, Open, Save, Save all, Close), Edit (Undo, Redo), Clipboard (Cut, Copy, Paste), Search (Find, Replace), Zoom (In, Out, Reset), Format (Indent, Outdent, Comment), Lines (Sort, Trim), Panels (Symbols, Map, Notes). All of them fit from about 830px.
- **Folding:** below that, groups fold into a More button (`TOOL_BUTTON`, the `ellipsis` icon) from the right, measured at every width, never by breakpoints. More opens a menu callout, one section per folded group, so every action stays one click away at the window's 600px minimum.
- **Panels group:** each button shows the on strip while its panel is open.
- **Ask AI** at the right end: `TOOL_BUTTON`'s look with a label (`h-7 px-2`), the 14px sparkles icon and "Ask AI" at the Control rank (with Claude Agent, "Ask Claude" and Claude's logo in `claude`), with the on strip while the panel is open. It is the only AI button on screen. Disabled (`fg-disabled`) when AI is on but there is no file tab, or folder for Claude Agent, to work on; the tooltip says what to open. With AI off it stays enabled and opens Settings › AI assistant. Today it's accent text on the bar, which Nova keeps for "selected".

### Tab bar

NovaFinder's tab look at the toolbar's compact size (Jasper, 2026-12-05: thinner).

- 41px including its `edge-b`, `bg-content` (Jasper, 2026-12-05: a layer below the editor, so the tabs stand out), `px-2.5`, tabs `gap-2`.
- **A tab** is a framed button on a div: 28px (`h-7`), `rounded-md`, `bg-elevated border-line`, Control rank, up to 220px, the name truncated. The current tab: name in `fg` and the on strip. Others: `fg-secondary`, `fg` under the pointer.
- **Close:** a bare 20px × inside the tab, shown on the current tab and under the pointer.
- **Unsaved:** a 6px `fg-secondary` dot where the × sits; the × replaces it under the pointer. Today's red "*" goes: red means danger.
- **Missing on disk:** the tab's edge turns `warning-line` and the name `warning-text`, tooltip "Deleted from disk". Today's strike-through at 50% goes.
- **New tab:** a `TOOL_BUTTON` with a 14px plus after the tabs; the preview toggles, scroll chevrons and Close view use `TOOL_BUTTON` too.
- **Overflow:** the tabs scroll sideways; an `ICON_BUTTON` with a chevron sits at each end while there's more that way. Today's blurred arrow overlays go.
- **Context menu:** Nova's menu.
- **Special tabs:** Settings leaves the tab bar (see [Settings](#settings)). What's New and Plugin manager leave too (Jasper, 2026-12-05). Plugin details and the Large JSON viewer stay tabs.

### Sidebar

Copies NovaGitX's side panels and NovaFinder's sidebar.

- `bg-toolbar`, a `line` edge at its right, resizable as today.
- **Header:** 53px with its `edge-b`, the panel's name at the Section rank, a bare close button at the right. Today's 36px uppercase header goes.
- **The open folder's row** carries its own actions, Collapse and Refresh, as 24px bare buttons (`BARE_ROW_BUTTON`), so the header keeps room for its title at the default width.
- **Tree rows** (File browser, Function list, Document map): Nova › Dense lists, 28px (`h-7 px-2.5 rounded-md`), a 16px icon in `fg-secondary`, the name at the List rank, `toolbar-hover` under the pointer. The file open in the editor is `bg-accent text-on-accent` (a list of places). Folder chevrons 14px.
- **Search panel:** Nova's text fields and toggles; results as dense rows like Find results.
- **Plugins panel:** dense rows, name and version; a toggle per plugin.
- **Notes:** a list of note cards (Nova › Cards), each in its own tint (content colour, see Extra colours), title at the Item rank, text at the Body rank. The search field is Nova's.

### Editor

Monaco keeps its own drawing. NovaPad sets its theme from the roles at runtime (Nova › One source per app: code outside CSS reads the roles).

- **Fills:** background and gutter the `editor` role (`toolbar`), current line `hover-overlay`, line numbers `fg-tertiary` (the current one `fg-secondary`), indentation guides `line-subtle`, the active guide `line`.
- **Cursor** `accent`. **Selection** an accent tint, solid, derived like the status pairs (see Extra colours).
- **Syntax colours:** content colours, one set per mode (see Extra colours).
- **Monaco's own widgets** (suggestions, hover, parameter hints, peek): `elevated`, `line` edges, no shadow (`widget.shadow` transparent). Their layout stays Monaco's (see Differs).
- **Monaco's find widget** stays off; ⌘F opens NovaPad's Find panel as today.
- **Waits** inside the editor ("Loading…" over a large file): the grey spinner with its label, centred.

### Previews

Preview, full-screen preview and the inline preview show the user's file. Their content keeps its own sizes and syntax colours; the frame follows the roles (as in NovaFinder's preview panel).

- **Header:** 53px, `bg-toolbar`, `edge-b`, the kind at the Section rank ("Markdown", "JSON"), then its controls: layout (Side | Inline | Full screen, segmented), close.
- **JSON preview tabs** (Format, Repair, Diff, Extract, Schema, TS, Unescape, Diagram): one segmented control. Output areas in the editor font on `content`.
- **Markdown:** `.markdown-body` keeps its document type; links use Nova's link look; code blocks sit on `toolbar` with a `line` edge; quotes get a `line-strong` left edge instead of today's purple.
- **CSV (TableLens) and Large JSON:** tables per Nova › Dense lists: the header on `toolbar` at the Meta rank, rows 28px, `line-subtle` between them, the selected cell or row the selection ring.
- **Diagrams** (JSON diagram, schema diagram, SQL plan tree): nodes as cards on `toolbar` with a `line` edge, edges in `line-strong`, type colours from the syntax set.

### Side panels

Preview (when docked) and AI assistant. As NovaGitX's: `bg-toolbar`, a `line` edge at their left, a 53px header with the title at the Section rank and a bare close button.

- **AI assistant:** the messages on `content`. The user's message is a bubble at the right, set in at least 52px from the left and as wide as its text, no edge, padded 14px and 10px: `claude-fill` with `on-accent` text when it goes to Claude, else `elevated`. Undo sits to its left on hover; the answer bare. The diff card follows Compare's diff roles.
  - **Prompt box** (`ComposerParts.tsx`, shared by Claude and Gemini): one `elevated` box with a `line` edge that turns accent while typing. The git branch (plain text with its icon, not a button) and what Claude sees sit at its top, with what is only read (loaded tools, how full the conversation is) at that row's right, the text in the middle (two lines, growing to 200px), the controls at the bottom: 28px selects with a `line` edge, as wide as their value, then Send, the accent icon button at 28px. A narrow panel wraps the controls; labels are never cut. Auto-approve is `warning-text`. Quick actions are `TOOL_TEXT_BUTTON`s over the box.
  - **Width:** starts at about 450px, enough for the prompt box's controls on one line, whatever the window's width (at most 45% of the editor row); dragging the edge changes it.
  - **Attachments** (Claude): a paperclip button, 28px with a `line` edge, starts the controls. Each file is a 24px chip with a `line` edge after what Claude sees: a thumbnail for a picture, else a file icon, the name (cut at 180px) and a bare remove button. Sent, they are lines with a paperclip under the message's text. While files are dragged over the panel the drop message says they will be attached.
  - **No folder** (Claude): the empty state says Claude works in a folder, with an Open folder… button.
  - **Steps** (Claude): 24px rows, 2px apart, with the tool's own icon in `fg-tertiary`; only running (spinner) and failed (red cross) look different. File names are links, in Nova's link look. Edits show their lines on `diff-add` / `diff-del`.
  - **Motion** (Claude): an answer is revealed at an even pace about 30 times a second, new entries fade in and rise 4px (180ms), and the transcript glides to its new bottom. A reader who scrolled up isn't moved. An opened conversation shows at once, and so does everything under reduced motion. Entries out of sight aren't laid out or painted; the panel's own width and folds don't animate, as they would lay out the editor.
  - **Cards that wait for an answer:** an accent edge, the buttons in one row with declining last, and a bare line under them to say what to do instead.

### Bottom panel

Find results. `bg-toolbar`, a 53px header with its `edge-b`: the results' name at the Section rank, a count at the Meta rank, then a bare close button. Rows per Nova › Dense lists: the file as a 28px group row at the Item rank, each match a 28px row in the editor font with the match marked in `find-match`. `hover-overlay` under the pointer, the selected match the selection ring.

With the terminal docked here too, a segmented control in the header picks between them, and the close button closes the one in view.

### Terminal

Docked in the bottom panel, docked right of the editors, or floating over them; never in the sidebar, which stays with the file browser. The same parts everywhere:

- **Header:** the 53px panel header, "Terminal" at the Section rank, then the placement as a segmented control of icons (Dock bottom, Dock right, Float) and the bare close button. Close hides the panel; its shells keep running.
- **Session row** under it: one 28px tab per session (the current one `elevated` with a `line` edge), a bare + for a new session, and a bare trash at the right that ends the current one.
- **Screen:** on the `editor` fill in the editor font at 13px. Text, cursor and selection follow `fg` and `editor-selection`; the shell's own ANSI colours are kept at 4.5:1. On Windows and Linux, Ctrl+C copies the selection if there is one, and otherwise goes to the shell.
- **Floating:** `bg-toolbar`, a `line` edge, `rounded-lg`, no shadow. Dragged by its header, resized from its right and bottom edges, kept within the window. Layer `z-30`, under Compare, the Find panel and dialogs.

### Status bar and bottom bar

As NovaFinder and NovaGitX. The status bar: 24px including its `edge-t` (Jasper, 2026-12-05: thinner than NovaFinder's 28px), `bg-toolbar`, Meta rank, `tabular-nums`; its picker buttons 18px.

- **Left:** the file's path (or the link it came from), truncated, `fg-secondary`.
- **Right:** Ln / Col, line ending, encoding, language, state. The first four open a picker, so they're controls: bare text buttons at the Meta rank with the `toolbar-hover` fill and `fg` under the pointer. Their pickers open as menu callouts above the button instead of today's palette at the top of the window. Go to line opens the palette's line mode, as today.
- **State:** "Read-only", "Unsaved", "Saved" or "New file", `fg-tertiary`.
- The purple dot before the language goes.
- **Bottom bar** (new): 15px, `bg-elevated`, the sign-off centred in 8px `fg-faint`.

### Find panel

Floats over the editor and stays open while you type in it, like Notepad++ (see Differs). Nova's callout panel without a triangle: `bg-elevated`, `ring-1 ring-inset ring-line`, `rounded-lg`, `p-2.5`, no shadow. Draggable by its header as today, placed 10px under the tab bar at the right.

- **Modes:** Find | Replace | Find in files | Mark, segmented.
- **Fields:** Nova's text fields; the history list as a menu callout under the field.
- **Options** (Match case, Whole word, Regex, Wrap around, In selection): toggles in a row group, or icon buttons with the on strip where space is short.
- **Buttons:** Find next (accent), Find previous, Count, Find all; Replace, Replace all. `BUTTON`, `gap-3`.
- **Results** of a count or a failed search: a message line under the fields in the kind's text colour ("12 matches", "No matches"). Switching mode clears it.
- **Close:** a bare × at the header's right (Esc closes it too). Layer `z-[60]`, like a dialog.

### Command palette

⌘E for files, ⇧⌘P for commands, ⌘G for a line. As NovaGitX's: Nova's dialog box near the top of the window, the search field, then menu rows (28px, Control rank) grouped with captions at the Caption rank in `fg-tertiary`. The row under the pointer or the arrow keys is `elevated-hover` with `fg` text. Each row's key at its right as key caps.

### Pages over the editor

Compare and Transform take the whole window under the top bar today, with their own headers. They become pages that open over another (Nova › Window chrome): the gear turns into a Back arrow that closes them, and their header is a 53px `toolbar` bar with the title at the Section rank and their controls at the right (Jasper, 2026-12-05). Compare's two sides use the diff roles.

### Dialogs

Nova's dialog as written. Today's dialogs carry a title bar with an uppercase label, an X, a shadow and `bg-black/50`: all four go.

- **About** moves into Settings › About.
- **Tools** (Hash, URL, JWT, CSP, Epoch, Color, Cron, UUID, Lorem): a dialog with nothing to cancel, so it ends with Done. Its tool list at the left is a list of pages (32px rows, the current one `bg-accent text-on-accent`). Each tool's fields are Nova's text fields and segmented controls; results are read-only fields with a Copy `ICON_BUTTON`.
- **TableLens paste:** Nova's dialog; its options as a segmented control.
- **System dialogs** (save changes, open, save as) stay native.

### Welcome

An empty state, as NovaGitX's Welcome: centred, the logo at 48px, "NovaPad" at the Section rank, then New file (accent), Open file and Open folder as `BUTTON`s in one row, `gap-3`. Recent files below as Nova list rows (`h-[52px]`), name at the Item rank, folder at the Meta rank. Today's "Start" and "Recent" mono eyebrows and the "New in 1.6.18" card go (Jasper, 2026-12-05).

### Settings

A page in place of everything under the top bar, sidebar included, built like Lumia's and NovaFinder's. The gear and ⌘, open it. Settings stops being a tab; an old session that restores a Settings tab opens the page instead and drops the tab (as `ShortcutsTab` does today).

The nav column (`w-48 bg-toolbar`, `px-3 pt-3`, 32px rows with a 16px icon, the current one `bg-accent text-on-accent`) jumps to a section and marks the one in view. Every section sits on one page in a centred `max-w-xl` column, `px-5 pt-5 pb-8`, sections `space-y-6`, each headed at the Section rank. Toggles replace every checkbox; number fields are Nova's text field, 64px wide, with the unit at the Meta rank after it. A row changed from its default gets a reset left of its control: a framed icon button (`ICON_BUTTON`) with the 16px rotate-back icon (Lucide `RotateCcw`, Lumia's `restart_alt`), tooltip "Reset", never a text button (Jasper, 2026-12-05).

Sections, in nav order, with today's settings renamed to start with a verb:

- **General:** "Keep recent files" (number). "UI language" goes: it had one option (Jasper, 2026-12-05).
- **Editor:** "Choose font", "Set font size" (px), "Set tab size", "Indent with spaces", "Wrap long lines", "Wrap after beautify or paste", "Show line numbers", "Highlight current line", "Show indentation guides", "Colour bracket pairs", "Show minimap". A captioned group **Markdown**: "Edit in preview" ("Double-click a block in the preview to edit its source."), "Read $…$ as math" ("Shows LaTeX between single dollar signs as a formula. Type \$ for a dollar sign.").
- **Appearance:** Nova's Custom themes as built in Lumia and NovaFinder: "Show theme button" (off adds "Choose theme", Light | Dark), "Choose accent", "Choose dark base" or "Choose light base". Then "Show whitespace" (None | Boundary | All, segmented), "Show toolbar", "Show status bar", "Zoom window" (Zoom out, the level, Zoom in; Reset once changed). The theme gallery and its sliding drawer go.
- **Editor colours** (Jasper, 2026-12-05): every colour NovaPad paints text with can be changed here, for the mode on screen, like the bases.
  - "Choose dark editor colours" or "Choose light editor colours": a grid of framed option cards (Nova › Buttons and controls, `gap-2`), each a few lines of code in its colours on today's `ThemeMock`. Dark: NovaPad, Dracula. Light: NovaPad, Paper, Solarized Light. The pick is marked by the accent ring. A preset sets the text styles only; the editor's fill stays `content` from the base.
  - A captioned group **Text styles**, a row per syntax role: Keywords, Strings, Numbers, Literals (true, false, null), Comments, Types, Functions, Punctuation. The row's title is the role (like key names, an exception to the verb rule), its description a sample in the editor font and in its colour ("if else return"). The control is one 24px swatch (Nova's swatch look) that opens Lumia's colour picker as a callout. The picker only offers colours that keep 4.5:1 on `content`. A changed row gets Reset.
  - A captioned group **Editor marks**, the same rows: Selection, Find matches, Current match, Current line, Bookmarks.
  - The JSON preview's tokens and Markdown code blocks follow the same roles, so one change shows everywhere.
  - Saved in `config.json` per mode: the preset and any changed roles.
- **New files:** "Use line ending" (LF | CRLF | CR, segmented), "Use encoding" (select), "Use language" (text field, as today).
- **Backup and autosave:** "Autosave files" and "Save every" (seconds), "Back up on save" and "Back up to" (a folder field), "Keep unsaved files on quit" ("Quits without asking about unsaved files and opens them again next launch.") and "Snapshot every" (seconds). The rows that depend on a toggle show while it's on, as today.
- **Auto-completion:** "Suggest as you type", "Close brackets", "Close quotes", "Suggest words from the file".
- **Keyboard:** as Lumia's Hotkeys and NovaGitX's Keyboard: a folded group per kind of command, keys as key caps, a click records ("Press keys", on strip, tooltip "Esc cancels"), a key in use is refused with a red line under the groups, a changed row gets Reset left of its keys.
- **AI assistant:** today's AI settings as rows: "Use AI assistant" (toggle), provider and model (selects), the API key (a password field with Save and Remove), "Animate while answering", "Send by default" (select), "Limit context to" (characters).
- **Plugins** (Jasper, 2026-12-05): a row per plugin (name at the Item rank, version and author at the Meta rank, a toggle), Details (`BUTTON`, opens the plugin's tab), and the plugin's own settings folded under its row. Reload plugins and Open plugins folder as `BUTTON`s under the group.
- **Release notes** (Jasper, 2026-12-05): Nova's folds, "Version 1.6.18 (installed)" and the rest of the 1.6 line, older lines folded behind Show more.
- **About:** "Version 1.6.18, released 2026-11-26" (the release notes carry no dates today, so each entry gains one) and under it what the updater found ("Latest version", "Version 1.6.19 is downloading", "Version 1.6.19 is ready"). Check (`ICON_BUTTON`, installed builds only) checks at once; Restart (with the new-things dot) installs a downloaded update. The dot also marks the gear and About in the nav. Update (with the new-things dot) downloads a found version; Restart installs it. Help › Check for Updates… opens this section and checks. Licence: a link to Lucide's and NovaPad's licences.
  - **The updater follows Nova** (Jasper, 2026-12-05): it checks 5 seconds after launch and every 4 hours as today, but no longer downloads on its own or installs on quit. "Auto-update NovaPad" (a toggle, off by default): "Downloads updates by itself and installs them when you quit." 

Plugins' own setting fields (boolean, string, number, select) render with the same rows: toggle, text field, number field, select.

### Toasts

Nova's toasts replace Sonner (bottom right, shadows, `richColors`, a close button on each). Copy Lumia's `Toast.tsx` and say so in the commit. Centred 8px under the top bar, one at a time.

- `addToast(…, 'info')` calls that report a result become success toasts; `'warn'` becomes warning; `'error'` error.
- Today's hand-made update toasts (slate cards, a 4px stripe, a shadow) go. The one update toast left is "New update downloaded" with Restart (Nova › Updates).
- "x changed on disk" keeps its Reload action as a toast button.

## Words

- **Things:** file (what a tab shows, saved or not), folder, tab, note, plugin, bookmark, match. A new file is named "new 1", as in Notepad++. Line endings LF, CRLF and CR. Panels: File browser, Search, Function list, Document map, Notes, Find results, AI assistant.
- **Sentence case** in NovaPad's own UI: "Save all", "Find in files", "Go to line", "Toggle comment". The native menu bar keeps Title Case (see Differs).
- **Tooltips:** one word plus the key: "Save (⌘S)", "Find (⌘F)", "Symbols", "Map". macOS writes keys as symbols ("⌘S", "⌃⇧-"), Windows and Linux as "Ctrl+S". Today's "⌘+S" goes.
- **Toasts** (Nova › Words), from today's copy:
  - "Save failed: EACCES…" → "Couldn't save notes.txt", the error on line two.
  - "Cannot open x: …", "Failed to open: …" → "Couldn't open x".
  - "Path copied to clipboard." → "Path copied".
  - "Saved PDF." → "Exported to PDF".
  - "File not found: x" → "Couldn't find x".
  - "\"x\" changed on disk. Use Reload to update." → "x changed on disk" with Reload.
  - "No preview available for this file type — opened in the editor." → "No preview for this file type".
  - "Still indexing — try saving again in a moment." → "Couldn't save yet", reason "Still indexing, try again in a moment".
- **Progress:** "Loading preview…", "Indexing…", "Exporting…".
- **Updates:** "Checking for updates…", "Version 1.6.19 is downloading", "New update downloaded" with Restart, "Latest version", "Couldn't check for updates" with the reason on line two. Today's "We'll let you know…", "Restart & update" and "Please check your internet connection" go.
- **Menus:** an item that opens a dialog ends in "…" (the character, not "..."). The native menu's "Date && Time — Short" becomes "Date and Time (Short)".
- **Settings text** names the platform's own path; today's backup note shows `%APPDATA%\<app>\backup\` on every platform.
- No "successfully", no em dashes, no " · " dividers, no "Notepad++" in setting names.

## Extra colours

All written once in `tailwind.css` for both modes, read at runtime where code draws outside CSS (Monaco, diagrams). Values land once measured in the running app.

- **Syntax colours** (Monaco themes `novapad-dark` / `novapad-light`, the JSON preview's `tok-*`, Markdown's highlight.js colours): content colours, one set per mode. Today's three sets (Monaco, `tok-*`, the `.dark .hljs-*` overrides) become one set of roles: `syn-keyword`, `syn-string`, `syn-number`, `syn-literal`, `syn-comment`, `syn-type`, `syn-function`, `syn-punctuation`. Hues stay close to today's; lightness gets re-tuned so each reaches 4.5:1 on `content`.
- **Editor selection and matches** (new, derived like the status pairs, solid): `editor-selection` (accent hue, a pale step over `content`), `find-match` and `find-match-current` (accent hue, two steps stronger). Today's yellow and orange highlights go: orange means warning.
- **Diff roles** (Compare, the AI diff card, the JSON Diff tab), as NovaGitX's: `diff-add` = `success-subtle`, `diff-add-text` = `success-text`, `diff-del` = `danger-subtle`, `diff-del-text` = `danger-text`, and `diff-add-word` / `diff-del-word` one step stronger.
- **Note tints:** yellow, green, blue, pink, purple and default (`note-*`): content colours, the user's pick per note. Fixed whatever the theme picks.
- **Bookmarks** in the gutter: `accent`.
- **Claude's colour:** `claude` (Claude's logo, `ClaudeLogo`, in its own colour: a logo) and `claude-fill` (the user's message). Nowhere else: buttons and focus stay `accent`.
- **Mark styles** (Search › Mark…, five styles): content colours from Notepad++, see-through so the text stays readable. Shown as Nova swatches in the Find panel.

## Sign-off, icon and logo

- **Sign-off** (Jasper, 2026-12-05): "Made with love by devs in Hanoi and a pixel pusher in Berlin", the line Lumia, NovaFinder and NovaGitX use.
- **App icon** (Jasper, 2026-12-05): today's `{N}` icon stays (`resources/icons/mac/icon.icns`, `resources/icons/win/icon.ico`, `resources/icons/png/`). The Nova kit's code-lines mark for NovaPad isn't used.
- **Logo in the top bar:** today's `assets/logo-mark.svg` at 30px. The About dialog's `logo-animated.svg` goes with the dialog.

## Differs from Nova

| NovaPad does | Nova says | Why |
|---|---|---|
| The editor, previews' code, the Find panel's fields and result lines use the editor font: JetBrains Mono (bundled) or the user's pick in Settings › Editor › Choose font | Manrope only; mono for count badges | Code needs fixed-width columns, and JetBrains Mono is the one mono font every platform has. UI text that shows code today in mono (paths, key caps, counts) moves to Manrope. |
| Syntax colours in the editor and previews | Greyscale plus one accent | They colour the user's text (content). |
| A toolbar under the top bar, hideable (Jasper, 2026-12-05) | Tools sit in the top bar | NovaPad's 25 tools don't fit beside the logo and search; Notepad++ users expect the row. |
| The toolbar's buttons are `TOOL_BUTTON`: 28px, bare, 14px icons, buttons touching, groups `gap-3`; the toolbar is 33px and the tab bar 41px with 28px tabs (Jasper, 2026-12-05, a trial) | One button size, 32px framed on bars, 16px icons; bars 53px, groups `gap-10` | 25 framed 32px buttons need 1,400px and read as a wall. If the trial holds, the class may move to Nova. |
| Settings › Editor colours lets the user change every text colour (Jasper, 2026-12-05) | An app's extra roles stay fixed whatever the picks | These roles colour the user's text, and Notepad++ users expect a style configurator. |
| Status bar over the bottom bar | Bottom bar holds only the sign-off | Same as NovaFinder and NovaGitX: line, column, encoding and language at a glance. |
| The Find panel floats without a scrim and stays open while you type in the editor | Dialogs sit on a scrim | You search, edit, and search again, as in Notepad++. |
| Monaco draws its own scroll bars, themed from the roles | System scroll bars | Monaco can't use native ones; the minimap and markers ride on them. |
| Monaco's widgets (suggestions, hover, parameter hints) keep Monaco's layout and sizes; only their colours follow the roles | Type ranks, menu rows | Changing their layout means forking Monaco. |
| Editor text, the Markdown preview, AI answers and JSON preview output take a selection | Only text fields take a selection | People copy out of all four. |
| Settings › Appearance › Zoom window scales the whole UI | Fixed px ranks | Accessibility; it's Electron's zoom, kept from today. |
| The native menu bar keeps Title Case | Sentence case | macOS writes menu bar items in Title Case. |
| Today's `{N}` app icon and top-bar logo stay (Jasper, 2026-12-05) | Each app's mark comes from the Nova icon kit | Jasper approved the existing `{N}`, not the kit's code-lines mark. |
| The command palette's key caps are 20px tall (`h-5`) in its 28px rows | Key caps are 32px | A 32px cap doesn't fit a 28px menu row. |
| The Find panel's option buttons and a few tools use two-word tooltips: "Match case", "Whole word", "Wrap around", "In selection", "Zoom in", "Copy patch", "Dock bottom", "Dock right", "New session", "End session" | Tooltips are one word | One word can't name these. |
| TableLens's toolbar wraps onto more rows in a narrow side pane | A bar folds into callouts, measured | Its controls are many and grouped by task; folding is left for later. |
| The Tools' counts (UUIDs, words, paragraphs) are number fields | Sliders for ranges | Exact counts; Nova's slider has no typed value. |
| ⌘G opens Monaco's own go-to-line box, themed from the roles; the status bar's Ln / Col opens Nova's callout | One look for one action | Monaco's box is its built-in widget; replacing it is out of scope. |
| The editor sits on `toolbar` (the `editor` role), the same layer as the bars around it, and the tab bar on `content` below it (Jasper, 2026-12-05) | The content area is the lowest layer, `content` | The editor read too dark and sunken below the bars; one layer up it reads as part of the window. Lines still split it from the bars. |
| A file tab's tooltip, and the status bar path's, show the file's full path | Tooltips are one word | The path tells two `index.ts` tabs apart; the tooltip names the thing under the pointer. |
| On Windows and Linux the top bar carries the menus as text buttons (Jasper, 2026-12-05) | The top bar holds the logo, the page's controls and the app's buttons | Those platforms have no global menu bar, and File, Edit, Search… is how Notepad++ users find commands. |

## Survey (2026-12-05)

The app before the restyle. Remove this section once the restyle lands.

- **Colour:** shadcn tokens as HSL in `styles/tailwind.css` (`--primary`, `--muted`, `--toolbar`, `--tab-*`, `--explorer-*`, `--statusbar`, `--sidebar-*`), a fuchsia accent (a pale pink in dark), purple-tinted greys. Five named themes in `utils/themes.ts` override the tokens. 241 raw hex values in 20 files (Monaco themes, update toasts, diagrams, highlight.js), 317 opacity-faded colours (`/10`, `/70`), `bg-black/50` scrims.
- **Type:** Inter 400 to 600, JetBrains Mono 400 to 700, both via `@fontsource`. `html` font size 13px drives rem text and spacing (`--ui-font-size`). 560 `text-xs`/`sm`/`base`/`lg` classes, 172 arbitrary `text-[Npx]`, 38 uppercase labels with letter spacing. Mono used 217 times, often for UI text.
- **Icons:** `lucide-react` in 67 files, mostly 18px and 15px, no shared icon component, no fixed stroke.
- **Controls:** no shared button classes; each file writes its own. Native checkboxes and selects in Settings. shadcn/Radix kit in `components/ui/` (32 files), of which only `context-menu`, `dropdown-menu`, `tooltip` and `sonner` are used.
- **Layers and lines:** 64 `shadow-*` classes, 3 `backdrop-blur`, solid `border-border` edges outside the shape.
- **Motion:** 190 `transition-*`, 57 `animate-*` (Radix enter/exit, the theme drawer slide, accordion), all off-list.
- **Scrolling:** global `::-webkit-scrollbar` styling, plus `.editor-scrollbar`; replaces macOS's overlay bars.
- **Cursors and tooltips:** 146 `cursor-pointer`, 29 `cursor-not-allowed`, 179 `title=` tooltips plus Radix tooltips, many longer than a word ("Function / Symbol List").
- **Stacking:** `z-50`, `z-[9000]`, `z-[9001]`, `z-[9999]`, `z-[1000]` and 2147483647 for toasts.
- **Chrome:** macOS `hiddenInset`, a 44px QuickStrip (traffic light spacer 78px, 20px logo, 14px semibold name), a 40px toolbar, a 36px tab bar with a 2px purple top line on the current tab, a 26px status bar. No bottom bar, no theme button. Windows: native frame plus an in-app menu bar.
- **Settings:** a tab with a category list (8 or 9 categories) and one category shown at a time, `max-w-[520px]`, checkboxes, a theme gallery with a sliding drawer. Outside it: the About dialog, the gear's menu, the What's New tab, the Plugin manager tab, the AI model picker in the chat panel, the View menu's toggles and zoom.
- **Updates:** `electron-updater` checks 5s after launch and every 4 hours, downloads on its own, installs on quit. Feedback only through toasts; no version or update state in the UI besides the About dialog's version line.
- **Words:** 72 toast calls with closing periods, "Cannot" and "Failed to", "copied to clipboard", em dashes; native menu items with "..." and "—".
- **Dead code:** `components/SideNav/` (not mounted), `main/windows/searchWindow.ts` (never called), most of `components/ui/`. Left alone unless Jasper wants them gone.
