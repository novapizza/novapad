# pwsh-sort-lines — writing NovaPad plugins in PowerShell 7

An example plugin that sorts the selected lines with a PowerShell 7 (`pwsh`) script, and a guide
for writing your own PowerShell plugin.

## Install the example

Copy this folder into NovaPad's plugins folder (`<userData>/plugins/`, on Windows
`%APPDATA%\NovaPad\plugins\`), or install it from the Plugin Manager by picking this folder.
Then select some lines and choose **Plugins → Sort Selected Lines (PowerShell)**.

## How it works

NovaPad loads every plugin's `index.js` with `require()` in the main process and calls its
`activate(api)`. NovaPad cannot run a `.ps1` itself, so a PowerShell plugin is two parts:

| File             | Role                                                                    |
| ---------------- | ----------------------------------------------------------------------- |
| `package.json`   | Manifest: `name`, `version`, `description`, `author`, `license`.        |
| `index.js`       | Thin JS wrapper: adds the menu item, gets editor text, shows the result. |
| `pwshRunner.js`  | Starts `pwsh`, pipes the text in, collects the result. Copy it as is.    |
| `sort-lines.ps1` | The PowerShell script that does the work.                               |
| `README.md`      | Shown on the plugin's detail page.                                      |

To write your own: copy this folder, change `name` in `package.json`, replace the script, and
change the menu label and script name in `index.js`.

## The runner

```js
const { createPwshRunner } = require('./pwshRunner')
const runner = createPwshRunner({ pluginDir: __dirname })

const output = await runner.run(path.join(__dirname, 'my-script.ps1'), inputText, { timeoutMs: 10000 })
runner.stopAll() // call from deactivate()
```

- `run(scriptPath, inputText, { timeoutMs }?)` returns a Promise of the script's stdout.
- `timeoutMs` is optional. When it expires, the runner kills `pwsh` and rejects with
  `pwsh timed out after <n> ms`. Without it, the script may run for as long as it likes.
- `stopAll()` kills every `pwsh` this runner started that is still running. Call it from your
  plugin's `deactivate()`, which NovaPad calls when the plugin is disabled.

## The stdin/stdout contract

- **In:** the wrapper writes the input as plain text to the script's stdin, then closes stdin.
  Read all of it with `[Console]::In.ReadToEnd()`.
- **Out:** whatever the script writes to stdout is the result, as plain text, unchanged. Use
  `[Console]::Out.Write($result)` when you do not want a trailing newline; `Write-Output` adds one.
- **Errors:** the run fails when the script writes anything to stderr or exits with a non-zero
  code. The error message is the stderr text, or `pwsh exited with code <n>` when stderr is
  empty. Set `$ErrorActionPreference = 'Stop'` so any error ends the script with exit code 1.
  The example wrapper shows the message in a toast and leaves the editor text unchanged.
- **Encoding:** UTF-8 both ways. The runner writes UTF-8 and decodes stdout as UTF-8. PowerShell 7
  uses UTF-8 for its own output, but a console started from a GUI app such as NovaPad uses the
  system code page, so put this at the top of every script:

  ```powershell
  $utf8 = [System.Text.UTF8Encoding]::new($false)
  [Console]::InputEncoding = $utf8
  [Console]::OutputEncoding = $utf8
  ```

## Command line

The runner starts the script with:

```
pwsh -NoProfile -NonInteractive [-ExecutionPolicy Bypass] -File <script.ps1>
```

- `-NoProfile`: the user's PowerShell profile is not loaded, so the script runs the same on every
  machine and starts faster.
- `-NonInteractive`: a script that prompts (`Read-Host`, confirmations) fails instead of waiting
  for input that never comes.
- `-ExecutionPolicy Bypass` (Windows only): execution policy exists only on Windows, and its
  default blocks unsigned scripts. Plugins installed from a downloaded `.zip` are also marked as
  downloaded, so `RemoteSigned` would block them too. `Bypass` applies to this one `pwsh` process
  and changes no machine or user setting. It grants nothing new: the JS wrapper already runs with
  full Node rights in NovaPad's main process.
- `-File` comes last because `pwsh` passes anything after the script path to the script.

The console window is hidden on Windows.

## Where `pwsh` comes from

The runner looks in this order and uses the first one that exists:

1. A copy bundled inside the plugin: `<plugin>/pwsh/<platform>-<arch>/pwsh` (`pwsh.exe` on
   Windows). `<platform>-<arch>` is Node's `process.platform`-`process.arch`, for example
   `win32-x64`, `win32-arm64`, `darwin-x64`, `darwin-arm64`, `linux-x64`, `linux-arm64`.
2. `pwsh` (`pwsh.exe` on Windows) in a folder on `PATH`.

If neither exists, the run fails with an error that names both places and links to the
PowerShell 7 releases. NovaPad keeps running.

To bundle PowerShell 7, download the archive for each platform you support from
<https://github.com/PowerShell/PowerShell/releases> (the `.zip` for Windows, the `.tar.gz` for
macOS and Linux) and extract it into `pwsh/<platform>-<arch>/`. On macOS and Linux, keep the
executable bit on `pwsh`. Each copy is large (around 100 MB), so most plugins should rely on an
installed `pwsh` instead.

Windows PowerShell 5.1 (`powershell.exe`) is never used: the runner targets PowerShell 7 only.

## Security

A plugin runs with your full user rights, and so does its script. Install only plugins you trust.
