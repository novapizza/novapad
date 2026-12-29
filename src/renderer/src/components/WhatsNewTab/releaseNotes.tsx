import type { ReactNode } from 'react'
import { PreviewButtonsDemo } from './PreviewButtonsDemo'

/**
 * Per-version release notes, shown in Settings › Release notes
 * (components/SettingsTab/ReleaseNotesSection.tsx); the installed version's
 * date also feeds Settings › About. Shipping new notes is adding an object
 * to the TOP of RELEASE_NOTES, with its `date`; no component edits.
 *
 * IMPORTANT — add a new entry for every release. Bodies are ReactNode, so use
 * JSX freely (bold lead-ins, <span className="font-mono"> for sizes/paths,
 * links, etc.). Keep the array sorted newest-first; getReleaseNote() treats
 * RELEASE_NOTES[0] as the latest.
 */

export interface ReleaseHighlight {
  /** Bold lead-in label, rendered with a trailing colon. */
  title: string
  /** Free-form description. JSX allowed. */
  body: ReactNode
}

export interface ReleaseNote {
  /** Must match the value app.getVersion() reports for this release. */
  version: string
  /** Release day, YYYY-MM-DD (the vX.Y.Z tag's date): Settings › About's
   *  version line and the merged folds of Settings › Release notes. */
  date?: string
  /** One-paragraph intro shown above the highlight list. */
  summary: ReactNode
  highlights: ReleaseHighlight[]
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '1.9.0',
    date: '2026-12-22',
    summary: (
      <>
        <strong>Claude Code</strong> works in your open folder from the AI panel, and{' '}
        <strong>VS Code themes</strong> colour the whole window.
      </>
    ),
    highlights: [
      {
        title: 'Let Claude work in your project',
        body: (
          <>
            With <strong>Claude Agent</strong> chosen and a folder open, the panel is Claude
            Code at work in that folder, even with no file open. Claude edits files, runs commands and uses your own
            skills, MCP servers and <span className="font-mono">CLAUDE.md</span>. Edits wait for you
            as a diff and commands are shown in full, unless you or your Claude Code settings allow
            them ahead. Type <span className="font-mono">/</span> for commands and{' '}
            <span className="font-mono">@</span> for files, choose <strong>Plan only</strong> to see a
            plan first or <strong>Auto-approve</strong> to let Claude work without asking while Claude
            Code&apos;s safety check blocks risky steps, reopen, rename or archive past conversations, and undo Claude&apos;s file edits with the arrow that shows
            when you point at a message. You can also choose how hard Claude thinks, see the git branch it works on and how full the conversation is,
            and get a notification when Claude is done or needs you while you&apos;re in another app.
            When an edit has several changes you can untick the ones you don&apos;t want, and up to five
            conversations can work at once, each in its own tab.
            Needs Claude Code <span className="font-mono">2.1.327</span> or later.
          </>
        )
      },
      {
        title: 'Attach files for Claude',
        body: (
          <>
            Click the paperclip in the prompt box, drop files on the panel, or paste them, up to 10 a
            message. Pictures, PDFs and small text files are sent with your message. For anything
            else, a folder included, Claude gets the path and opens it itself.
          </>
        )
      },
      {
        title: 'Smoother answers from Claude',
        body: (
          <>
            Words appear at an even pace instead of in bursts, new steps fade in, and the panel glides
            along with them. It keeps still while you read further up, and follows your system&apos;s
            reduced motion setting.
          </>
        )
      },
      {
        title: 'Keep your Claude mode',
        body: (
          <>
            The mode you pick in Claude&apos;s prompt box, such as <strong>Plan only</strong> or{' '}
            <strong>Auto-approve</strong>, is still chosen the next time you open NovaPad.
          </>
        )
      },
      {
        title: 'Watch the skirmish while Claude works',
        body: (
          <>
            The pixel squads and their robot now play in Claude&apos;s prompt box too, and stop when
            Claude needs your answer. Turn them off in{' '}
            <strong>Settings › AI assistant › Animate while answering</strong>.
          </>
        )
      },
      {
        title: 'Workspaces',
        body: (
          <>
            The File browser holds several folders at once: use <strong>Add folder to workspace</strong>{' '}
            in its header or the File menu, and each folder gets its own tree. Save the set as a named
            workspace from the workspace menu, then rename, load or delete it there.{' '}
            <strong>Go to file</strong> and <strong>Find in files</strong> search every folder in the
            workspace; the terminal and Claude start in the first one.
          </>
        )
      },
      {
        title: 'Choose how Mermaid diagrams look',
        body: (
          <>
            Diagrams in the Markdown preview now use the <strong>Modern</strong> style: pastel fills,
            strong outlines and bold labels. Pick Classic, Sketch, Technical or Presentation instead in{' '}
            <strong>Settings › Editor › Choose diagram style</strong>. A diagram that sets its own{' '}
            <span className="font-mono">look</span> keeps it. Diagrams now turn dark in dark mode too, and stay
            light in exported HTML and PDF.
          </>
        )
      },
      {
        title: 'Ask Claude, through your own Claude Code',
        body: (
          <>
            Pick <strong>Claude Agent</strong> in <strong>Settings › AI assistant › Choose
            provider</strong> to use the Claude Code installed on your computer, with the account
            it&apos;s signed in to: no API key in NovaPad. Install Claude Code, run{' '}
            <span className="font-mono">claude auth login</span>, then click <strong>Test</strong>.
            Links in answers
            now show their full address. The floating AI button is gone: use <strong>Ask AI</strong> on
            the toolbar, called <strong>Ask Claude</strong> once Claude Agent is chosen. It&apos;s disabled
            while there is nothing to ask about.
          </>
        )
      },
      {
        title: 'Use a VS Code theme',
        body: (
          <>
            <strong>Settings › Appearance › Theme kind › VS Code theme</strong> lets one theme set
            every colour, the whole window and its accent included, and its italic and bold text. Pick one for dark mode and one for light in{' '}
            <strong>Editor colours</strong>: <strong>One Dark Pro</strong>, <strong>Tokyo Night</strong>,{' '}
            <strong>Catppuccin</strong>, <strong>GitHub</strong>, <strong>Nord</strong>,{' '}
            <strong>Gruvbox</strong>, or your own with <strong>More themes › Import .json…</strong>{' '}
            (a <span className="font-mono">.json</span> file). Switch back to NovaPad any time; your
            NovaPad colours are kept.
          </>
        )
      },
      {
        title: 'Browse themes on Open VSX',
        body: (
          <>
            <strong>Editor colours › More themes</strong> searches the theme extensions on{' '}
            <span className="font-mono">open-vsx.org</span>, most downloaded first. Open one to preview its
            themes, then pick one to use it. Only its colours are read; nothing is installed or run.
          </>
        )
      },
      {
        title: 'Save and Open dialogs always appear',
        body: (
          <>
            If the NovaPad window had lost focus when you chose <strong>Save</strong>,{' '}
            <strong>Open</strong> or plugin install, nothing happened. The dialog now opens anyway.
          </>
        )
      }
    ]
  },
  {
    version: '1.8.0',
    date: '2026-12-21',
    summary: (
      <>
        A <strong>terminal</strong> inside NovaPad, a choice of <strong>interface size</strong>, and
        a small show in the AI chat box while an answer streams.
      </>
    ),
    highlights: [
      {
        title: 'Use a terminal in the app',
        body: (
          <>
            <strong>View › Terminal</strong> (<span className="font-mono">Ctrl+`</span>) opens a
            shell in up to eight tabs, in the File Explorer&apos;s folder: PowerShell 7 on Windows
            (<span className="font-mono">pwsh</span>, which must be installed), your default shell
            on macOS and Linux. Dock it at the bottom or to the right, or let it float over the
            editor, with the buttons in its header. Closing the panel keeps your sessions running;
            the bin button ends one.
          </>
        )
      },
      {
        title: 'Make everything larger',
        body: (
          <>
            <strong>Settings › Appearance › Choose interface size</strong> makes text, icons and
            controls larger: 100%, 110%, 125% or 150%. <strong>View › Zoom In</strong>,{' '}
            <strong>Zoom Out</strong> and <strong>Reset Zoom</strong> move one size at a time. A
            zoom level you set before carries over to the nearest size.
          </>
        )
      },
      {
        title: 'Watch a skirmish while the AI answers',
        body: (
          <>
            While an answer streams, two small pixel squads trade shots across the chat box and a
            robot strolls between them. It fades back when you start typing and stays off when your
            system asks for reduced motion. Turn it off in{' '}
            <strong>Settings › AI assistant › Animate while answering</strong>.
          </>
        )
      },
      {
        title: 'Zoom the text with Ctrl + scroll',
        body: (
          <>
            Hold <span className="font-mono">Ctrl</span> (<span className="font-mono">Cmd</span> on
            macOS) and scroll in the editor to make the text bigger or smaller.{' '}
            <span className="font-mono">Ctrl+0</span> sets it back to normal.
          </>
        )
      },
      {
        title: 'Plugin commands show up when NovaPad starts',
        body: (
          <>
            The command palette, and the <strong>Plugins</strong> menu on Windows and Linux, now
            list the commands of plugins that were already installed when NovaPad started. Before,
            they appeared only after a plugin was installed or reloaded.
          </>
        )
      }
    ]
  },
  {
    version: '1.7.0',
    date: '2026-12-08',
    summary: (
      <>
        A <strong>new look</strong> shared with the other Nova apps, every setting on{' '}
        <strong>one page</strong>, your own colours, and updates that wait for you.
      </>
    ),
    highlights: [
      {
        title: 'Work in the new Nova look',
        body: (
          <>
            NovaPad now looks like the other Nova apps: Manrope type, quiet greys with one purple
            accent, and the same buttons, menus, dialogs and toasts. Switch between light and dark
            with the moon or sun in the top bar. The toolbar keeps every button in a lighter style
            and folds the rest into <strong>More</strong> when the window gets narrow. On Windows and
            Linux the menus sit at the left of the top bar, followed by Back, Forward, the theme and
            Settings. In a narrow window they all fold into one <strong>…</strong> button.
          </>
        )
      },
      {
        title: 'Find every setting on one page',
        body: (
          <>
            The gear opens <strong>Settings</strong> as one page, with a list on the left that jumps
            to each section. Keyboard shortcuts, the AI assistant, plugins, the release notes and
            About now live there too. A dot on the gear marks release notes you haven&apos;t read.
          </>
        )
      },
      {
        title: 'Pick your own colours',
        body: (
          <>
            <strong>Settings › Appearance</strong> sets an accent and a window tint for light and dark.{' '}
            <strong>Settings › Editor colours</strong> starts from NovaPad, Paper, Solarized Light or
            Dracula and lets you change the colour of each kind of text, such as keywords or strings.
          </>
        )
      },
      {
        title: 'Install updates when you choose',
        body: (
          <>
            NovaPad still checks for new versions, but downloads one only when you click{' '}
            <strong>Update</strong> in <strong>Settings › About</strong>, and installs it when you
            click <strong>Restart</strong>. Turn on <strong>Auto-update NovaPad</strong> to have it
            download by itself and install when you quit.
          </>
        )
      },
      {
        title: 'Go to line from the editor menu',
        body: (
          <>
            <strong>Go to line…</strong> in the editor&apos;s right-click menu opens the line box
            again. <strong>Help › Check for Updates</strong> now opens Settings › About and checks
            there; on a copy that can&apos;t update itself, it tells you why.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.18',
    date: '2026-11-26',
    summary: (
      <>
        Open dialogs now show <strong>hidden files and folders</strong>.
      </>
    ),
    highlights: [
      {
        title: 'Pick hidden files and folders',
        body: (
          <>
            <strong>File → Open File</strong>, <strong>Open Folder</strong>, plugin install and{' '}
            <strong>Tools → Hash → Generate from files</strong> now list hidden items such as{' '}
            <span className="font-mono">.config</span> or <span className="font-mono">.env</span>, so you can
            open them without typing the path.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.17',
    date: '2026-11-25',
    summary: (
      <>
        <strong>Split View</strong> with two sets of tabs like Notepad++, and a file search that skips binary
        files and build output.
      </>
    ),
    highlights: [
      {
        title: 'Split View with two sets of tabs',
        body: (
          <>
            Split View now works like Notepad++: the right-hand view has its own tabs, so two different files can
            sit side by side. Right-click a tab for <strong>Move to Other View</strong> or{' '}
            <strong>Clone to Other View</strong> (the same document in both views, with separate cursors). Menus,
            shortcuts and Find act on the view you last clicked in, and your views come back with your session.
          </>
        )
      },
      {
        title: 'File search finds your files, not build output',
        body: (
          <>
            <span className="font-mono">Ctrl+E</span> and Find in Files no longer index binary files
            (images, compiled objects, archives, fonts, media) or build folders such as{' '}
            <span className="font-mono">node_modules</span>, <span className="font-mono">out</span>,{' '}
            <span className="font-mono">dist</span> and <span className="font-mono">target</span>. The file search
            now shows which folder it searches, with <strong>Change…</strong> and <strong>Close Folder</strong>{' '}
            links. <strong>File → Close Folder</strong> is new too.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.16',
    date: '2026-11-18',
    summary: (
      <>
        A new <strong>NovaPad Paper</strong> theme: a calm, neutral light look for the whole app.
      </>
    ),
    highlights: [
      {
        title: 'New theme: NovaPad Paper',
        body: (
          <>
            A calm, neutral light theme: pure-grey text and lines, a white frame around the editor, and fuchsia
            kept only where it matters. Interface text is a little larger and corners are rounder. Pick it in{' '}
            <strong>Settings → Appearance → Themes</strong>; NovaPad Light stays as it was.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.15',
    date: '2026-11-17',
    summary: (
      <>
        <strong>LaTeX formulas</strong> in the Markdown preview and AI Assistant, plus a tidier Tools menu.
      </>
    ),
    highlights: [
      {
        title: 'LaTeX formulas in Markdown',
        body: (
          <>
            Write <span className="font-mono">$E=mc^2$</span> inline or a{' '}
            <span className="font-mono">$$…$$</span> block and the Markdown preview shows the typeset formula.
            Double-click a formula to edit it; HTML and PDF exports keep it, and AI Assistant replies render math
            too. Writing about prices? Turn off <strong>Settings → Editor → Treat $…$ as inline math</strong>, or
            type <span className="font-mono">\$</span>.
          </>
        )
      },
      {
        title: 'Hash tools in one submenu',
        body: (
          <>
            MD5, SHA-1, SHA-256 and SHA-512 now live under <strong>Tools → Hash</strong>, so the Tools menu is
            shorter. Each algorithm keeps the same three actions. Every entry in the <strong>Settings</strong>{' '}
            menu now has an icon too.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.14',
    date: '2026-11-12',
    summary: (
      <>
        Two fixes: <strong>Restart &amp; update</strong> works on the first click on macOS, and large UTF-8
        files no longer open with garbled characters.
      </>
    ),
    highlights: [
      {
        title: 'One-click updates on macOS',
        body: (
          <>
            <strong>Restart &amp; update</strong> now installs the new version on the first click. Before, the app
            only hid its window, so you had to click several times.
          </>
        )
      },
      {
        title: 'Large UTF-8 files open correctly',
        body: (
          <>
            Files whose first accented or non-Latin character sits deep in the file, such as large CSV exports,
            were sometimes read as Western (ISO-8859-1) and showed garbled characters in the editor and the CSV
            preview. A file that is valid UTF-8 throughout now always opens as UTF-8.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.13',
    date: '2026-11-05',
    summary: (
      <>
        Edit Markdown <strong>right in the preview</strong>, and a smoother preview while you type in long
        documents.
      </>
    ),
    highlights: [
      {
        title: 'Edit Markdown right in the preview',
        body: (
          <>
            Double-click a heading, paragraph, list item, table row, quote or code block in the Markdown preview
            to edit its source in place. <span className="font-mono">Enter</span> saves (
            <span className="font-mono">Ctrl+Enter</span> in code blocks),{' '}
            <span className="font-mono">Esc</span> cancels, and{' '}
            <span className="font-mono">Ctrl+S</span> saves the file. Each edit is a single undo step.
            Switch it off under <strong>Settings → Editor → Enable MD edit in preview mode</strong>.
          </>
        )
      },
      {
        title: 'Faster Markdown preview while typing',
        body: (
          <>
            The preview now waits for a short pause in typing before it re-renders, so long documents no longer
            slow the editor down.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.12',
    date: '2026-11-05',
    summary: (
      <>
        A maintenance release that confirms automatic updates work on Windows. No new features.
      </>
    ),
    highlights: [
      {
        title: 'Automatic updates on Windows',
        body: (
          <>
            If you were on 1.6.11, this version arrived through automatic update, so the Windows update fix in
            1.6.11 works. Nothing else changed.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.11',
    date: '2026-11-05',
    summary: (
      <>
        A fix for automatic updates on Windows.
      </>
    ),
    highlights: [
      {
        title: 'Windows updates install again',
        body: (
          <>
            Windows builds 1.6.7 to 1.6.10 had the wrong publisher name in their update settings, so they rejected
            new signed updates. From 1.6.11 on, the publisher name matches the signing certificate and updates
            install automatically again. If you are on 1.6.7, 1.6.8, 1.6.9 or 1.6.10, download and install 1.6.11
            by hand once.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.10',
    date: '2026-10-26',
    summary: (
      <>
        A fix for the new app icon on Windows: it now fills the taskbar and Start menu like other apps.
      </>
    ),
    highlights: [
      {
        title: 'Full-size icon on Windows',
        body: (
          <>
            The Nova Suite icon kept the wide margin macOS icons need, so on Windows it looked smaller than its
            neighbours on the taskbar, in the Start menu and in Explorer. The Windows icon now fills its frame. If
            the taskbar still shows the old size after updating, unpin and re-pin NovaPad.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.9',
    date: '2026-10-26',
    summary: (
      <>
        NovaPad joins the <strong>Nova Suite</strong>: a new default theme, a quieter toolbar with{' '}
        <strong>Ask AI</strong> on the right, a search field in the title bar and a new app icon.
      </>
    ),
    highlights: [
      {
        title: 'A new look: NovaPad theme and icon',
        body: (
          <>
            NovaPad joins the <strong>Nova Suite</strong> design. The new <strong>NovaPad</strong> theme is the
            default: deep night surfaces, one fuchsia accent and a matching editor palette, with{' '}
            <strong>NovaPad Light</strong> as its light twin. <strong>Solarized Light</strong> stays, and the previous
            dark look lives on as the optional <strong>Dracula</strong> theme in <em>Settings ▸ Appearance</em>. The
            toolbar is now a quiet monochrome row with <strong>Ask AI</strong> on the right, the title bar gains a
            search field (<span className="font-mono">Ctrl+E</span>), the status bar is neutral, the Welcome
            screen is redrawn, new installs use <span className="font-mono">JetBrains Mono</span> in the
            editor, and the app icon is the new Nova Suite icon.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.8',
    date: '2026-10-15',
    summary: (
      <>
        The CSV preview grows into a <strong>real table editor</strong>: Excel-style fill, paste from
        spreadsheets, column editing, and saves straight back to the file.
      </>
    ),
    highlights: [
      {
        title: 'Table Lens edits like a spreadsheet',
        body: (
          <>
            The CSV preview (<span className="font-mono">Ctrl+P</span> on a{' '}
            <span className="font-mono">.csv</span> / <span className="font-mono">.tsv</span> file)
            now edits cells in a multi-line box (double-click, <span className="font-mono">Enter</span> or{' '}
            <span className="font-mono">F2</span>), fills down Excel-style by dragging the corner of a cell
            (with series like <span className="font-mono">A0001</span>, dates, weekdays and months), pastes
            ranges copied from Excel, adds and renames columns, and has undo/redo, find &amp; replace and a
            sum/average footer. <span className="font-mono">Ctrl+S</span> in the table writes it back to
            the file, keeping its delimiter and line endings. Unsaved table edits mark the tab as modified so
            they&apos;re never lost.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.7',
    date: '2026-10-13',
    summary: (
      <>
        Open <strong>JSON files up to 1 GB</strong> in a new record viewer, find the AI assistant from the
        toolbar, and files opened from Explorer now land in the right tab.
      </>
    ),
    highlights: [
      {
        title: 'Open JSON files up to 1 GB',
        body: (
          <>
            <span className="font-mono">.json</span> / <span className="font-mono">.ndjson</span>{' '}
            files of <span className="font-mono">50 MB</span> or more now open in a{' '}
            <strong>record viewer</strong> instead of the text editor: an array of records (or NDJSON) is indexed in
            the background and browsed as a virtual list, with each record expandable as a tree. Filter records by
            text, run a dot-path <em>Extract</em> across every record (with export to file), edit or delete
            individual records, and <span className="font-mono">Ctrl+S</span> streams the changes back to
            disk without ever loading the file into memory. Smaller files keep the regular editor and JSON Mighty
            Tools exactly as before.
          </>
        )
      },
      {
        title: 'AI Assistant on the toolbar',
        body: (
          <>
            A sparkle button at the right end of the toolbar opens the AI assistant, or, until you&apos;ve added
            an API key, takes you to <strong>Settings ▸ AI Assistant</strong> to set it up. The{' '}
            <em>Settings</em> menu also links straight to that page now.
          </>
        )
      },
      {
        title: 'Files opened from Explorer get focus',
        body: (
          <>
            Double-clicking a file in Explorer while NovaPad was closed could leave you on the tab from your last
            session, or open a second copy of a file that was already open. NovaPad now restores your session
            first and then switches to the file you opened, in its existing tab.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.6',
    date: '2026-10-12',
    summary: (
      <>
        Pick from <strong>every Gemini model your key can use</strong> (in Settings or straight from the
        chat panel), plus search inside the Markdown preview and <em>Reload from Disk</em> on any tab.
      </>
    ),
    highlights: [
      {
        title: 'NovaPad on Linux',
        body: (
          <>
            NovaPad now ships for Linux as an <span className="font-mono">.AppImage</span>,{' '}
            <span className="font-mono">.rpm</span>, and{' '}
            <span className="font-mono">.deb</span>. The rpm and deb packages add NovaPad to your app
            menu, register it under <em>Open With</em> for text and source files, and handle{' '}
            <span className="font-mono">novapad://</span> links. Alt-key menu shortcuts (
            <span className="font-mono">Alt+F</span> for File, and so on) work just like on Windows.
          </>
        )
      },
      {
        title: 'Search inside the Markdown preview',
        body: (
          <>
            The preview pane now has its own find bar: click the magnifier in the preview header, or press{' '}
            <span className="font-mono">Ctrl/Cmd+F</span> while the preview is focused (or
            fullscreen). Every match in the rendered document is highlighted, with a match counter and{' '}
            <span className="font-mono">Enter</span> /{' '}
            <span className="font-mono">Shift+Enter</span> to jump between them.
          </>
        )
      },
      {
        title: 'Reload from Disk in the tab menu',
        body: (
          <>
            Right-click any file tab to re-read it from disk. If the buffer has unsaved changes, NovaPad
            asks before discarding them. The same guard now also applies to <em>File ▸ Reload</em>.
          </>
        )
      },
      {
        title: 'Pick any Gemini model your key can use',
        body: (
          <>
            <strong>Settings ▸ AI Assistant</strong> now lists every chat model your API key has access to,
            loaded automatically as soon as a key is saved, with display names and a refresh button. The same
            list is available from a model dropdown in the AI chat panel header, so switching models no longer
            means a trip to Settings. Speech, image and embedding models are left out because the assistant
            can&apos;t use them; <em>Custom…</em> still lets you type any model id by hand.
          </>
        )
      },
      {
        title: 'Find & Replace handles long search terms',
        body: (
          <>
            Pasting a very long search term no longer breaks the Find &amp; Replace dialog layout: status
            messages and result toasts truncate the quoted pattern and wrap instead of overflowing the window.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.5',
    date: '2026-08-06',
    summary: (
      <>
        A <strong>command palette</strong> that searches everything NovaPad can do, a Keyboard Shortcuts
        editor that finally applies your rebinds, and <strong>Sticky Notes</strong>: a scratchpad that
        never becomes a tab.
      </>
    ),
    highlights: [
      {
        title: 'Command palette: one search box for every command',
        body: (
          <>
            Press <span className="font-mono">Ctrl/Cmd+Shift+P</span> and start typing. Around 150
            commands (every menu entry, all nine developer tools, each colour theme, every Settings
            category, and anything your plugins contribute) are fuzzy-searchable by name, section or
            related words, so <span className="font-mono">enc</span> finds{' '}
            <em>Encode in UTF-8</em> and <span className="font-mono">color</span> finds both the
            Color Converter and the colour themes. Each row shows the command&apos;s shortcut, so the palette
            doubles as the fastest way to learn them. Commands you can&apos;t run right now (editor
            operations with no file open, workspace searches with no folder open) are simply left out.
            <br />
            <br />
            <strong>Heads up: this moves a shortcut.</strong>{' '}
            <span className="font-mono">Ctrl/Cmd+Shift+P</span> used to open <em>Go to File</em>,
            which now lives on <span className="font-mono">Ctrl/Cmd+E</span>. Both share one
            overlay: delete the leading <span className="font-mono">&gt;</span> to search files
            instead of commands, and type it back to return.{' '}
            <span className="font-mono">Ctrl/Cmd+P</span> still toggles Preview.
          </>
        )
      },
      {
        title: 'Keyboard Shortcuts now actually rebind',
        body: (
          <>
            <strong>Settings ▸ Keyboard Shortcuts</strong> saved your changes and showed them in the menus,
            but nothing applied them. You pressed the new key and nothing happened while the old one kept
            working. Every shortcut now resolves through a single handler that reads your overrides, so a
            rebind takes effect the moment you record it, with no restart. Two commands sharing a key warn
            each other and name the winner, and combos the operating system owns (
            <span className="font-mono">Ctrl+C</span>,{' '}
            <span className="font-mono">Ctrl+Z</span>,{' '}
            <span className="font-mono">F12</span>) are refused with a reason instead of silently
            accepted. The panel also covers far more of the app than the 46 commands it used to list.
          </>
        )
      },
      {
        title: 'Menu items that did nothing now work',
        body: (
          <>
            <em>Edit ▸ Indent Selection</em> and <em>Outdent Selection</em> were wired to a handler that did
            not exist. Both menus offered them and nothing happened. Same for <em>Undo</em> and{' '}
            <em>Redo</em> on the Windows menu bar and the toolbar. <em>Begin/End Select</em> was greyed out
            in both menus despite being fully implemented. All of them work now.
          </>
        )
      },
      {
        title: 'Sticky Notes: a scratchpad that never becomes a tab',
        body: (
          <>
            Press <span className="font-mono">Ctrl/Cmd+Shift+N</span> (or use <strong>Tools ▸ Notes</strong>,
            or the new sticky-note icon at the right end of the toolbar) for a <strong>Notes</strong> view in
            the sidebar. It stacks <strong>below the File Explorer</strong> with a draggable divider instead of
            replacing it, so opening Notes never costs you the file tree. Notes save themselves
            as you type, survive a restart, and never occupy a tab, show a dirty dot, or prompt you on quit,
            so a clipboard fragment or a reminder no longer has to live in an untitled document.
            <br />
            <br />
            Notes bridge to the editor three ways: right-click a selection and pick{' '}
            <strong>Send Selection to Note</strong> to park it, <strong>Insert at Cursor</strong> to drop a note
            into the document (a single <span className="font-mono">Ctrl+Z</span> undoes it), and{' '}
            <strong>Open as Tab</strong> when a note outgrows the panel and should become a real file. You can
            pin notes to the top, tint them one of six colours, and filter by title or body.
            <br />
            <br />
            Notes are stored as <strong>plain, unencrypted text</strong> in{' '}
            <span className="font-mono">notes.json</span> in the app&apos;s config folder. Treat them
            like a paper pad, not a password manager.
          </>
        )
      },
      {
        title: 'Sidebar and config-write fixes',
        body: (
          <>
            The sidebar now reopens on the panel you left it on. <em>Symbols</em> and <em>Map</em> previously
            fell back to <em>File Browser</em> after a restart. Settings and notes are also written
            <strong> atomically</strong> now (write-then-rename), so a crash or power loss mid-write can no
            longer leave a truncated <span className="font-mono">config.json</span>.
          </>
        )
      }
    ]
  },
  {
    version: '1.6.0',
    date: '2026-07-26',
    summary: (
      <>
        An optional <strong>AI assistant</strong> you can point at the open document: ask questions,
        transform text, or generate a regex, plus a fix for the editor freezing after a confirmation prompt.
      </>
    ),
    highlights: [
      {
        title: 'Ask Gemini about the open document',
        body: (
          <>
            Add a Google Gemini API key in <strong>Settings ▸ AI Assistant</strong> and a badge appears at the
            bottom-right of the editor. Click it for a chat panel docked beside your file: summarize it, explain
            a format, remove duplicate rows, sort or clean up text, convert between CSV and JSON, or have a regex
            built and dropped straight into Find &amp; Replace.
            <br />
            <br />
            Anything that <strong>rewrites text shows you a diff first</strong>. Nothing changes your file until
            you press Apply, and Apply is a single{' '}
            <span className="font-mono">Ctrl+Z</span> away from being undone. The chat always shows exactly
            what is being sent before you send it. Your key is encrypted with your operating system&apos;s
            credential store, and the feature is <strong>off until you turn it on</strong>.
          </>
        )
      },
      {
        title: 'No more frozen editor after a confirmation prompt',
        body: (
          <>
            Confirmation prompts (closing an unsaved tab, quitting with unsaved changes, deleting a file,
            switching workspace, uninstalling a plugin) are now proper <strong>native dialogs</strong>.
            Previously, dismissing one could leave the editor unable to paint or accept keystrokes until you
            restarted the app. <em>Close All</em>, <em>Close Others</em> and <em>Save All</em> also ask about one
            file at a time now, instead of stacking every prompt on top of each other.
          </>
        )
      }
    ]
  },
  {
    version: '1.5.9',
    date: '2026-07-23',
    summary: (
      <>
        A quality pass on <strong>Find &amp; Replace</strong>: it no longer loses editor focus or hides
        behind other panels, plus an option to stop the editor from auto-enabling Word Wrap on long lines.
      </>
    ),
    highlights: [
      {
        title: 'Find & Replace focus and overlay fixes',
        body: (
          <>
            Closing the Find &amp; Replace dialog (<span className="font-mono">Esc</span> or the ✕ button)
            now returns focus to the editor, so you can keep typing right away. The dialog also no longer gets
            stuck <strong>behind</strong> other full-screen panels (About, Quick Open, Tools): opening one of
            these now closes the others, so Find &amp; Replace can't end up visible-but-unclickable.
          </>
        )
      },
      {
        title: 'Auto word wrap is now optional',
        body: (
          <>
            Beautifying or pasting content with very long lines still turns on <strong>Word Wrap</strong> for
            you by default. If you'd rather it never toggle Word Wrap on its own, uncheck{' '}
            <strong>Auto word wrap on long lines</strong> in{' '}
            <span className="font-mono">Settings ▸ Editor</span>.
          </>
        )
      }
    ]
  },
  {
    version: '1.5.8',
    date: '2026-07-11',
    summary: (
      <>
        A fresh look (new logo, app icon, and color theme), plus{' '}
        <span className="font-mono text-fg">novapad://</span> deeplinks (great for Slack)
        and VS Code-style preview buttons on the tab bar.
      </>
    ),
    highlights: [
      {
        title: 'New look: logo, icon & theme',
        body: (
          <>
            NovaPad has a new <strong>{'{ N }'}</strong> logo and app icon. Light mode keeps its familiar
            <strong> blue</strong> accent, while dark mode gets a <strong>Dracula</strong>-based palette
            (editor and chrome in one tone) with a <strong>violet</strong> accent. Pick a theme from the new
            picker (<span className="font-mono">Settings ▸ Appearance</span>, or the gear menu ▸{' '}
            <strong>Themes</strong>), including a new <strong>Solarized Light</strong>.
          </>
        )
      },
      {
        title: 'Deeplinks (novapad://)',
        body: (
          <>
            Click a link in Slack, a browser, or an internal tool to open a file in NovaPad.
            <ul className="mt-3 space-y-2.5">
              <li>
                <span className="font-mono font-semibold text-fg">open</span>
                <span className="font-mono text-fg-secondary">?url=&lt;https&gt;&amp;line=N</span>
                <span className="text-fg-secondary">: read-only tab</span>
              </li>
              <li>
                <span className="font-mono font-semibold text-fg">preview</span>
                <span className="font-mono text-fg-secondary">?url=&lt;https&gt;</span>
                <span className="text-fg-secondary">: read-only + preview pane</span>
              </li>
              <li>
                <span className="font-mono font-semibold text-fg">new</span>
                <span className="font-mono text-fg-secondary">?title=…&amp;content=…</span>
                <span className="text-fg-secondary">: new editable tab</span>
              </li>
            </ul>
            <div className="mt-3 rounded-lg bg-content border border-line px-3 py-2 font-mono break-all">
              <span className="text-fg">novapad://open</span>
              <span className="text-fg">?url=https%3A%2F%2Fhost%2Freport.md&amp;line=42</span>
            </div>
            <p className="mt-3 text-fg-secondary">
              <span className="font-mono">https</span> only; unknown hosts ask before opening. Remote files
              open read-only (use <strong>Save&nbsp;As</strong> to edit locally).
            </p>
          </>
        )
      },
      {
        title: 'Preview buttons on the tab bar',
        body: (
          <>
            For previewable files (Markdown, JSON, CSV, SQL plan), two buttons sit next to{' '}
            <span className="font-mono">+</span>: <strong>Preview</strong> (replaces the editor in
            the tab) and <strong>Open Preview to the Side</strong> (<span className="font-mono">Ctrl/Cmd+P</span>).
            <PreviewButtonsDemo />
          </>
        )
      },
      {
        title: 'Whole-window zoom',
        body: (
          <>
            <span className="font-mono">Ctrl/Cmd</span> <span className="font-mono">+</span> /{' '}
            <span className="font-mono">-</span> / <span className="font-mono">0</span> now zoom the
            entire app (UI and editor) and work everywhere, even on the Welcome screen. The zoom level is
            remembered across launches.
          </>
        )
      }
    ]
  },
  {
    version: '1.5.7',
    date: '2026-06-22',
    summary: (
      <>
        Four editor staples land at once: a <strong>Function&nbsp;/&nbsp;Symbol List</strong> and{' '}
        <strong>Document Map</strong> in the sidebar, a real <strong>Split View</strong>, and{' '}
        <strong>Print / Export to PDF</strong>, plus one-click <strong>HTML / PDF</strong> export from the
        Markdown preview and <strong>JSON / JSON&nbsp;Schema</strong> export from the JSON preview.
      </>
    ),
    highlights: [
      {
        title: 'Function List & Document Map in the sidebar',
        body: (
          <>
            The activity bar gains two new panels: <strong>Symbols</strong> lists the functions, classes, and
            other symbols in the current file (click to jump), and <strong>Map</strong> shows a bird's-eye{' '}
            <strong>document map</strong> you can click to scroll. Both live next to the File Browser.
          </>
        )
      },
      {
        title: 'Split View',
        body: (
          <>
            Toggle <strong>Split View</strong> (<span className="font-mono">Ctrl+\</span>, or{' '}
            <span className="font-mono">View ▸ Split View</span>) to open a second editor beside the
            first. It mirrors the active document. Edits in either side stay in sync, while scroll position and
            cursor are independent.
          </>
        )
      },
      {
        title: 'Print & Export to PDF',
        body: (
          <>
            <span className="font-mono">File ▸ Print…</span> (
            <span className="font-mono">Ctrl+Alt+P</span>) opens the system print dialog, and{' '}
            <span className="font-mono">File ▸ Export to PDF…</span> writes a clean, line-numbered PDF
            of the current document.
          </>
        )
      },
      {
        title: 'Export from preview panes',
        body: (
          <>
            The <strong>Markdown</strong> preview can now export the rendered document as{' '}
            <strong>HTML</strong> or <strong>PDF</strong>, and the <strong>JSON</strong> preview can export
            <strong> formatted JSON</strong> or an <strong>inferred JSON Schema</strong>, all from the pane
            header. (CSV export of all, filtered, or changed rows already lives in the Table Lens preview.)
          </>
        )
      }
    ]
  },
  {
    version: '1.5.5',
    date: '2026-06-15',
    summary: (
      <>
        A small but welcome shortcut fix: <strong>Quick Open</strong> moves to{' '}
        <span className="font-mono">Ctrl+Shift+P</span>, and{' '}
        <span className="font-mono">Ctrl+P</span> goes back to opening <strong>Preview</strong>,
        the way it always worked.
      </>
    ),
    highlights: [
      {
        title: 'Quick Open & Preview shortcuts, sorted out',
        body: (
          <>
            <strong>Quick Open</strong> now lives on <span className="font-mono">Ctrl+Shift+P</span>{' '}
            (<span className="font-mono">⌘⇧P</span> on macOS), and{' '}
            <span className="font-mono">Ctrl+P</span> (<span className="font-mono">⌘P</span>)
            once again toggles <strong>Preview</strong> for Markdown, JSON, CSV, and SQL plans, restoring the
            long-standing shortcut that briefly moved in the previous release. Preview now works from{' '}
            <span className="font-mono">Ctrl+P</span> even while you're typing in the editor.
          </>
        )
      }
    ]
  },
  {
    version: '1.5.4',
    date: '2026-06-15',
    summary: (
      <>
        Find any file in a keystroke, rename and create right in the tree, and a round of
        under-the-hood <strong>security hardening</strong>: the File Browser gets a lot more capable
        and the app a lot more locked down.
      </>
    ),
    highlights: [
      {
        title: 'Quick Open files with Ctrl+P',
        body: (
          <>
            Press <span className="font-mono">Ctrl+P</span> (
            <span className="font-mono">⌘P</span> on macOS) to <strong>fuzzy-search every file</strong>{' '}
            in the open folder and jump straight to it. Type a few characters, use{' '}
            <span className="font-mono">↑/↓</span> and <span className="font-mono">Enter</span>,
            just like VS Code. It works <strong>anywhere</strong>, even while you're typing in the editor.
            Markdown/JSON <strong>Preview moves to <span className="font-mono">Ctrl+Shift+V</span></strong> (
            <span className="font-mono">⌘⇧V</span> on macOS), and the file-tree right-click menu has been
            reorganized so the actions you use most sit up top.
          </>
        )
      },
      {
        title: 'Rename & create files right in the tree',
        body: (
          <>
            <strong>Rename</strong>, <strong>New File…</strong> and <strong>New Folder…</strong> in the File Browser
            now edit <strong>inline</strong>: the row turns into a text box you confirm with{' '}
            <span className="font-mono">Enter</span> (or cancel with{' '}
            <span className="font-mono">Esc</span>), just like VS Code, instead of a pop-up prompt that
            never appeared. Renaming a file that's <strong>open in a tab</strong> now updates the tab in place,
            and no longer fires a misleading "deleted from disk" warning.
          </>
        )
      },
      {
        title: 'The File Browser remembers where you were',
        body: (
          <>
            The <strong>File Browser</strong> sidebar now restores across restarts: reopen the app and
            your folder is back, the sidebar reappears (or stays hidden) exactly as you left it, and the
            folders you had <strong>expanded stay expanded</strong>: no re-navigating the tree every launch.
          </>
        )
      },
      {
        title: 'Pasted long lines stay readable',
        body: (
          <>
            Pasting content with very long lines (like markdown copied from another app, where
            each paragraph is one unbroken line) now <strong>auto-enables Word Wrap</strong> so the
            text reflows to fit the window instead of scrolling off to the right. Toggle it any time
            with <span className="font-mono">Alt+Z</span>.
          </>
        )
      },
      {
        title: 'Language follows the file you saved',
        body: (
          <>
            Saving an untitled note as <span className="font-mono">.md</span> (or any typed
            extension) now <strong>switches syntax highlighting to match</strong> right away. Content
            auto-detection also stops <strong>downgrading a recognized file type to plain text</strong>
            {', '}so markdown, CSV, and config files keep their highlighting on open and save.
          </>
        )
      },
      {
        title: 'Hardened & more secure',
        body: (
          <>
            A round of under-the-hood security work you'll never see but always benefit from: the app
            now ships with <strong>Electron security fuses</strong> enabled and{' '}
            <strong>asar integrity</strong> checks (so a tampered bundle won't run), runs every window
            in a <strong>fully sandboxed renderer</strong>, <strong>blocks unexpected navigation and
            new-window requests</strong>, and enforces a <strong>tightened Content-Security-Policy</strong>.
            Day to day nothing changes. The attack surface just got a lot smaller.
          </>
        )
      }
    ]
  },
  {
    version: '1.5.3',
    date: '2026-06-08',
    summary: (
      <>
        Logs and traces get first-class syntax highlighting: open any{' '}
        <span className="font-mono">.log</span> or{' '}
        <span className="font-mono">.trace</span> file and it reads at a glance.
      </>
    ),
    highlights: [
      {
        title: 'Syntax highlighting for logs & traces',
        body: (
          <>
            <span className="font-mono">.log</span> and{' '}
            <span className="font-mono">.trace</span> files (plus{' '}
            <span className="font-mono">.trc</span>/
            <span className="font-mono">.out</span>/
            <span className="font-mono">.err</span> and rotated names like{' '}
            <span className="font-mono">app.log.1</span>) now get real coloring. One
            format-agnostic highlighter lights up <strong>severity levels</strong> (error/warn/info
            by color), timestamps, durations, IP addresses, UUIDs &amp; trace IDs, HTTP methods,
            quoted strings, and <span className="font-mono">key: value</span> pairs, so app
            logs, access logs, syslog, and distributed traces all read at a glance.
          </>
        )
      }
    ]
  },
  {
    version: '1.5.2',
    date: '2026-06-06',
    summary: (
      <>
        Bookmarks come alive, the <span className="font-mono">Edit</span> and{' '}
        <span className="font-mono">View</span> menus gain handy new tools, and the{' '}
        <span className="font-mono">Window</span> menu finally works on Windows and Linux.
      </>
    ),
    highlights: [
      {
        title: 'Bookmarks are live',
        body: (
          <>
            The bookmark items in the <strong>Search</strong> menu are now enabled. Drop a marker in
            the gutter with <span className="font-mono">Ctrl+F2</span>, jump between marks
            with <span className="font-mono">F2</span> /{' '}
            <span className="font-mono">Shift+F2</span>, and clear them all in one go.
          </>
        )
      },
      {
        title: 'Copy path & Insert date/time',
        body: (
          <>
            New <strong>Edit ▸ Copy to Clipboard</strong> entries copy the current document&apos;s
            full path, file name, or containing directory. <strong>Edit ▸ Insert</strong> drops a
            short or long timestamp at the caret.
          </>
        )
      },
      {
        title: 'Code folding from the menu',
        body: (
          <>
            A new <strong>View ▸ Folding</strong> submenu adds <strong>Fold All</strong>,{' '}
            <strong>Unfold All</strong>, and <strong>Collapse Level 1–7</strong> for quickly
            outlining a large file.
          </>
        )
      },
      {
        title: 'Window menu fixed on Windows & Linux',
        body: (
          <>
            <strong>Window ▸ Minimize</strong> and <strong>Window ▸ Zoom</strong> now work on
            Windows and Linux, not just macOS.
          </>
        )
      }
    ]
  },
  {
    version: '1.5.1',
    date: '2026-06-05',
    summary: (
      <>
        A new <span className="font-mono">Encoding</span> menu lands in the menu bar, and the
        non-functional <span className="font-mono">Macro</span> menu is gone, a smaller,
        cleaner top bar.
      </>
    ),
    highlights: [
      {
        title: 'New Encoding menu',
        body: (
          <>
            A dedicated <span className="font-mono">Encoding</span> menu joins the menu bar.
            Set the active document&apos;s encoding:{' '}
            <span className="font-mono">UTF-8</span>,{' '}
            <span className="font-mono">UTF-8 with BOM</span>,{' '}
            <span className="font-mono">UTF-16 LE/BE</span>,{' '}
            <span className="font-mono">Windows-1252</span>, or{' '}
            <span className="font-mono">ISO-8859-1</span>, and convert line endings between{' '}
            <strong>Windows (CRLF)</strong>, <strong>Unix (LF)</strong>, and{' '}
            <strong>Macintosh (CR)</strong>, all from the menu. It stays in sync with the
            click-to-change encoding and EOL controls in the status bar.
          </>
        )
      },
      {
        title: 'Menu bar cleanup',
        body: (
          <>
            Removed the <span className="font-mono">Macro</span> menu, which was a
            non-functional placeholder. Macro recording was never wired up, so the menu only ever
            showed disabled entries. It&apos;s gone until the feature actually ships.
          </>
        )
      }
    ]
  },
  {
    version: '1.5.0',
    date: '2026-06-03',
    summary: (
      <>
        Search leveled up. The Find Results panel now behaves like VSCode&apos;s search tree:
        keyboard navigation, inline file actions, and Notepad++-style line copying, and every
        search mode picks up the text you have selected.
      </>
    ),
    highlights: [
      {
        title: 'Copy from Find Results',
        body: (
          <>
            Select result lines in the Find Results panel (click,{' '}
            <span className="font-mono">Ctrl/⌘+Click</span> to toggle,{' '}
            <span className="font-mono">Shift+Click</span> for a range) and copy their full
            line text with <span className="font-mono">Ctrl/⌘+C</span>, or right-click for{' '}
            <strong>Copy Selected</strong>, <strong>Copy All</strong>, and{' '}
            <strong>Select All</strong>, just like Notepad++.
          </>
        )
      },
      {
        title: 'Search shortcuts respect your selection',
        body: (
          <>
            The selected text now prefills the search field for{' '}
            <span className="font-mono">Find in Files</span> (
            <span className="font-mono">Ctrl/⌘+Shift+F</span>) and when switching modes
            while the dialog is already open, not just for Find. Plus a new{' '}
            <span className="font-mono">Search → Mark…</span> menu entry (
            <span className="font-mono">Ctrl+M</span> on Windows/Linux) opens the Mark tab
            directly.
          </>
        )
      },
      {
        title: 'Find Results panel, VSCode style',
        body: (
          <>
            Navigate results with the <span className="font-mono">arrow keys</span>: ↑/↓
            move through rows, ←/→ collapse/expand file groups, <span className="font-mono">Enter</span>{' '}
            opens the hit. Hover a file header for inline <strong>Open file</strong> and{' '}
            <strong>Dismiss</strong> actions, and the right-click menu gained{' '}
            <strong>Copy Path</strong>, <strong>Open File</strong>, and <strong>Dismiss</strong>.
          </>
        )
      }
    ]
  },
  {
    version: '1.4.0',
    date: '2026-05-30',
    summary: (
      <>
        A new <span className="font-mono">Tools</span> menu turns NovaPad into a handy
        developer toolbox: hashing plus a set of everyday encoders, converters, and generators,
        all without leaving the editor.
      </>
    ),
    highlights: [
      {
        title: 'New Tools menu',
        body: (
          <>
            A built-in developer toolbox: <span className="font-mono">MD5</span> /
            <span className="font-mono"> SHA-1</span> /
            <span className="font-mono"> SHA-256</span> /
            <span className="font-mono"> SHA-512</span> hashing (of typed text, picked
            files, or the current selection straight to the clipboard), plus a unified panel with a
            UUID/ULID generator, epoch &amp; color converters, a cron builder, a Lorem Ipsum
            generator, and JWT / URL / CSP utilities. Find it under <span className="font-mono">Tools</span>.
          </>
        )
      }
    ]
  },
  {
    version: '1.3.0',
    date: '2026-05-29',
    summary: (
      <>
        A big maintenance and polish drop. The installer is dramatically smaller, your unsaved
        scratch tabs survive a crash, file associations actually work, and the plugin system grew
        up. Less ceremony, more editing.
      </>
    ),
    highlights: [
      {
        title: 'Slimmer installer',
        body: (
          <>
            A round of bundle-excludes (TensorFlow, Monaco, Magika, and friends) shrank both
            builds. The Windows NSIS dropped from
            <span className="font-mono"> 254&nbsp;MB</span> to
            <span className="font-mono"> 93&nbsp;MB</span> (-63%), and the macOS dmg
            slimmed down by the same cuts. Your bandwidth and your SSD both said thanks.
          </>
        )
      },
      {
        title: 'Notepad++-style snapshot & restore',
        body: (
          <>
            Unsaved buffers are persisted to disk and brought back exactly as you left them after a
            relaunch, even untitled scratch tabs, even after a crash.
          </>
        )
      },
      {
        title: 'File associations & Open With',
        body: (
          <>
            Register the app as a handler for common text formats. Windows "Open with / Edit with"
            and macOS "Open With → NovaPad" both surface NovaPad in the OS file menu.
          </>
        )
      },
      {
        title: 'Auto-update',
        body: (
          <>
            Built on electron-updater: new versions land in the background and prompt you to
            restart, no more manual installer hunts.
          </>
        )
      },
      {
        title: 'Plugin Manager, redesigned',
        body: (
          <>
            Plugins now live in a full VS&nbsp;Code-style page (not a tiny dialog), with a dedicated
            detail view per plugin.
          </>
        )
      },
      {
        title: 'Smarter file detection',
        body: (
          <>
            Google's Magika ML model identifies file types by content, not extension, so a
            mislabeled
            <span className="font-mono"> .txt</span> still gets the right syntax
            highlighting.
          </>
        )
      },
      {
        title: 'TableLens CSV viewer',
        body: (
          <>
            Open a<span className="font-mono"> .csv</span> and get a real table view with
            sorting and column sizing. No more squinting at commas.
          </>
        )
      },
      {
        title: 'Beautify everywhere',
        body: (
          <>
            Format JSON, SQL, and XML alongside the existing formatters. Paste detection now figures
            out the language for you.
          </>
        )
      },
      {
        title: 'Quality of life',
        body: (
          <>
            Full file path in the status bar, double-click the tab strip to open a new document, and
            a pile of dialog and session-restore fixes you'll only notice because nothing breaks.
          </>
        )
      }
    ]
  }
]

/**
 * Resolve the release note to display for a given app version.
 *
 * Exact version match first. When there's no entry for the running version
 * (a release that forgot to add notes, or test mode where getVersion() returns
 * the Electron binary version), fall back to the newest entry so the tab is
 * never blank. Returns undefined only if the map is empty.
 */
export function getReleaseNote(version: string): ReleaseNote | undefined {
  if (RELEASE_NOTES.length === 0) return undefined
  return RELEASE_NOTES.find((note) => note.version === version) ?? RELEASE_NOTES[0]
}
