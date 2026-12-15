# PowerShell terminal (pwsh-terminal)

An interactive PowerShell 7 (`pwsh`) terminal in NovaPad's side panel. The terminal is drawn by
[xterm.js](https://xtermjs.org/) and runs pwsh in a pseudo-terminal through
[node-pty](https://github.com/microsoft/node-pty). Both ship inside the plugin, so NovaPad itself
needs neither.

## Installing

The plugin's source folder (`examples/plugins/pwsh-terminal`) cannot be installed as it is: it
has no `node_modules/node-pty` and no `view/vendor/xterm.js`. Install a **staged** copy instead.

- **Release zip:** the `pwsh-terminal plugin` CI workflow builds `pwsh-terminal.zip` for Windows
  x64, macOS x64/arm64 and Linux x64.
- **Your own machine (Windows or macOS):** from the NovaPad repository, run

  ```bash
  node scripts/stage-pwsh-terminal.mjs --out <folder> --local
  ```

  It downloads the node-pty and xterm versions pinned in this plugin's `package.json` and writes
  `<folder>/pwsh-terminal`. That copy has no Linux binary.

Then open **Settings › Plugins › Install plugin…** and pick the staged `pwsh-terminal` folder or
the zip. On Windows the dialog picks folders only, so unzip a release zip first.

If you install the source folder anyway, the panel says that xterm or node-pty could not be
loaded, and names the folder it looked in.

## When it activates

NovaPad loads and activates every installed plugin while it starts. Activation registers the
terminal panel and the **Plugins › pwsh-terminal › PowerShell Terminal** menu item. pwsh itself
starts later, the first time the panel is opened.

## Opening and closing the panel

- **Open:** **Plugins › pwsh-terminal › PowerShell Terminal**, or `pwsh-terminal › PowerShell
  Terminal` in the command palette. The side panel opens on the terminal, with one session
  (`pwsh 1`) if none is open.
- **More sessions:** **+** in the panel's bar opens another pwsh in a new tab (`pwsh 2`, …), up
  to 8. Click a tab to switch to it; each tab keeps its own shell and output.
- **Hide:** the panel header's **×** only hides the sidebar, like every other panel. Switching to
  another panel also hides the terminal. Every pwsh keeps running, and when you open the panel
  again it shows the same tabs with their earlier output.
- **End session:** the **End session** button ends the active tab's pwsh and closes that tab.
  Ending the last tab closes the panel; opening it again starts a new pwsh.
- **`exit`:** typing `exit` ends that tab's pwsh too, but the tab stays and shows that the session
  has ended. **End session** then closes it.
- Disabling, reloading or uninstalling the plugin ends the session.

## Working directory

pwsh starts in the file browser's current folder, as it is when the session starts. Without a
usable folder it starts in your home folder. That covers no folder open, a relative path, and a
folder that was deleted or cannot be read. Changing folders in the file browser later does not
move a running session; use `cd` for that.

## Where pwsh is looked up

The first match wins:

1. `<plugin folder>/pwsh/<platform>-<arch>/pwsh.exe` on Windows, or `…/pwsh` elsewhere, for
   example `pwsh/win32-x64/pwsh.exe`. Put a pwsh build there to ship one with the plugin.
2. `pwsh.exe` (Windows) or `pwsh` in each folder on `PATH`, in `PATH` order. This includes the
   Microsoft Store install, which puts `pwsh.exe` on `PATH` as an alias in
   `%LOCALAPPDATA%\Microsoft\WindowsApps`.

Only PowerShell 7 is used; Windows PowerShell (`powershell.exe`) is not. If no pwsh is found, the
panel shows where it looked and where to get PowerShell 7.

## How pwsh is started

```
pwsh -NoProfile [-ExecutionPolicy Bypass] -NoExit -Command "<start-up command>"
```

- `-NoProfile`: your PowerShell profile is not loaded.
- `-ExecutionPolicy Bypass`: Windows only. It applies to this one pwsh process and changes no
  policy on the machine.
- The start-up command sets UTF-8 without BOM for console input, console output and
  `$OutputEncoding`, the same way NovaPad's PowerShell plugin scripts do. Without it, a console
  started by a GUI app uses the system code page, and non-ASCII output from other programs comes
  out garbled. pwsh hides its banner when it runs a command, so the start-up command prints the
  same `PowerShell <version>` line.
- `-NoExit` keeps pwsh open at its prompt after that command.
- The terminal type is `xterm-256color`, and the size follows the panel.
