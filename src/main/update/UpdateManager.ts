import * as fs from 'fs'
import * as path from 'path'
import { app, BrowserWindow, autoUpdater as nativeAutoUpdater } from 'electron'
import { autoUpdater, UpdateInfo, ProgressInfo } from 'electron-updater'

const AUTO_INSTALL_GRACE_MS = 30_000
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000

/** Settings › About › Auto-update NovaPad, as saved in config.json
 *  (renderer store/configStore.ts). Off by default and on a bad file. */
function readAutoUpdateSetting(): boolean {
  try {
    const raw = fs.readFileSync(path.join(app.getPath('userData'), 'config', 'config.json'), 'utf8')
    return (JSON.parse(raw) as { autoUpdate?: unknown }).autoUpdate === true
  } catch {
    return false
  }
}

export class UpdateManager {
  private win: BrowserWindow
  private manualCheckInFlight = false
  private updateDownloaded = false
  private installTimer: ReturnType<typeof setTimeout> | null = null
  private checkInterval: ReturnType<typeof setInterval> | null = null
  private enabled = false
  /** Why auto-update is off, shown to the user when they check manually. */
  private disabledReason: string | null = null
  /** macOS: Squirrel.Mac has staged the update (native 'update-downloaded'). */
  private squirrelReady = false
  /** macOS: a manual install is already waiting on Squirrel — ignore repeat clicks. */
  private installPending = false
  /** Auto-update NovaPad (Nova › Updates and release notes): off, a found
   *  version waits for the user's Update and nothing installs on quit. */
  private autoUpdate = false
  /** Dev preview (NOVAPAD_UPDATE_PREVIEW=1): fakes the whole flow. */
  private preview = false
  /** The version found by the last check, waiting for Update. */
  private availableVersion: string | null = null
  /** The user's Update is downloading (its failure is reported as such). */
  private downloadInFlight = false

  constructor(win: BrowserWindow) {
    this.win = win
  }

  async init(): Promise<void> {
    if (!app.isPackaged && process.env['NOVAPAD_UPDATE_PREVIEW'] === '1') {
      this.preview = true
      this.log('info', 'preview mode (NOVAPAD_UPDATE_PREVIEW)')
      return
    }
    if (process.env['E2E_TEST'] === '1') {
      this.log('info', 'disabled (E2E mode)')
      this.disabledReason = 'Updates are turned off in test mode.'
      return
    }
    if (!app.isPackaged) {
      this.log('info', 'disabled (unpackaged)')
      this.disabledReason = 'Updates are turned off in development builds.'
      return
    }
    // Linux: only the AppImage self-updates (it swaps its own file, no root).
    // rpm/deb live under /opt and electron-updater would install them via a
    // polkit password prompt on quit — those users update through a package.
    if (process.platform === 'linux' && !process.env['APPIMAGE']) {
      this.log('info', 'disabled (rpm/deb install — update via package manager)')
      this.disabledReason = 'Update NovaPad through your package manager.'
      return
    }
    if (!(await this.canWriteInstallDir())) {
      this.log('info', 'disabled (no write access to install dir — manual installer required)')
      this.disabledReason = "This copy of NovaPad can't update itself. Download the latest installer to update."
      return
    }

    this.enabled = true
    this.applyAutoUpdate(readAutoUpdateSetting())

    // Override the embedded app-update.yml endpoint so electron-updater fetches
    // latest.yml from the public R2 CDN URL, not the private S3 API used for uploads.
    autoUpdater.setFeedURL({
      provider: 'generic',
      url: 'https://pub-d2278ebfc6e74887b1c58c069c7119e7.r2.dev',
    })

    autoUpdater.logger = {
      info: (msg: unknown) => this.log('info', String(msg)),
      warn: (msg: unknown) => this.log('warn', String(msg)),
      error: (msg: unknown) => this.log('error', String(msg)),
      debug: (msg: string) => this.log('debug', msg),
    }

    this.wireEvents()
    this.wireWindowEvents()

    // electron-updater emits 'update-downloaded' as soon as *it* has the zip, but on
    // macOS Squirrel.Mac then re-fetches it from a localhost proxy before it can
    // install. Track when Squirrel is actually ready.
    if (process.platform === 'darwin') {
      nativeAutoUpdater.on('update-downloaded', () => {
        this.squirrelReady = true
        this.log('info', 'squirrel staged update')
      })
    }

    // Delay initial check so the window is fully visible before network activity.
    setTimeout(() => void this.checkForUpdates(false), 5_000)
    this.checkInterval = setInterval(() => void this.checkForUpdates(false), CHECK_INTERVAL_MS)
  }

  private async canWriteInstallDir(): Promise<boolean> {
    // NSIS installs live under Program Files and self-elevate via UAC — electron-updater
    // handles that path. Only block auto-update for portable builds where the exe is in
    // a read-only location (PORTABLE_EXECUTABLE_DIR is set by electron-builder for portables).
    if (!process.env['PORTABLE_EXECUTABLE_DIR']) return true
    try {
      await fs.promises.access(path.dirname(app.getPath('exe')), fs.constants.W_OK)
      return true
    } catch {
      return false
    }
  }

  private log(level: 'info' | 'warn' | 'error' | 'debug', msg: string, data?: unknown): void {
    const ts = new Date().toISOString()
    const suffix = data !== undefined ? ` ${JSON.stringify(data)}` : ''
    const line = `${ts} [update:${level}] ${msg}${suffix}`
    if (level === 'error' || level === 'warn') {
      console.error(line)
    } else {
      console.log(line)
    }
  }

  private send(channel: string, payload?: unknown): void {
    if (this.win.isDestroyed()) return
    this.win.webContents.send(channel, payload)
  }

  /** A check isn't consent: without Auto-update NovaPad a found version
   *  waits for the user's Update, and nothing installs on quit. */
  private applyAutoUpdate(on: boolean): void {
    this.autoUpdate = on
    autoUpdater.autoDownload = on
    autoUpdater.autoInstallOnAppQuit = on
    if (!on) this.cancelAutoInstall()
  }

  /** The setting changed in Settings › About. Turned on with a version
   *  already found, it downloads now. */
  setAutoUpdate(on: boolean): void {
    if (!this.enabled) return
    this.log('info', 'auto-update setting', { on })
    this.applyAutoUpdate(on)
    if (on && this.availableVersion && !this.updateDownloaded) void this.download()
  }

  private wireWindowEvents(): void {
    this.win.on('show', () => this.cancelAutoInstall())
    this.win.on('hide', () => {
      if (this.updateDownloaded && this.autoUpdate) this.scheduleAutoInstall()
    })
    this.win.on('close', () => {
      if (this.checkInterval !== null) {
        clearInterval(this.checkInterval)
        this.checkInterval = null
      }
      this.cancelAutoInstall()
    })
  }

  private scheduleAutoInstall(): void {
    if (!this.autoUpdate) return
    if (!this.win.isDestroyed() && this.win.isVisible()) {
      this.cancelAutoInstall()
      return
    }
    if (this.installTimer !== null) return
    this.log('info', `silent install scheduled in ${AUTO_INSTALL_GRACE_MS / 1000}s`)
    this.installTimer = setTimeout(() => {
      this.installTimer = null
      this.log('info', 'silent auto-install: window hidden past grace period')
      autoUpdater.quitAndInstall(true, false)
    }, AUTO_INSTALL_GRACE_MS)
  }

  private cancelAutoInstall(): void {
    if (this.installTimer === null) return
    clearTimeout(this.installTimer)
    this.installTimer = null
    this.log('info', 'auto-install cancelled (window shown)')
  }

  private wireEvents(): void {
    autoUpdater.on('checking-for-update', () => {
      this.log('info', 'checking-for-update', { manual: this.manualCheckInFlight })
      this.send('update:checking', { manual: this.manualCheckInFlight })
    })

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      this.log('info', 'update-available', { version: info.version, manual: this.manualCheckInFlight, auto: this.autoUpdate })
      this.availableVersion = info.version
      this.send('update:available', { version: info.version, manual: this.manualCheckInFlight, downloading: this.autoUpdate })
      this.manualCheckInFlight = false
    })

    autoUpdater.on('update-not-available', (info: UpdateInfo) => {
      this.availableVersion = null
      this.log('info', 'update-not-available', { version: info.version, manual: this.manualCheckInFlight })
      this.send('update:not-available', { version: info.version, manual: this.manualCheckInFlight })
      this.manualCheckInFlight = false
    })

    autoUpdater.on('download-progress', (progress: ProgressInfo) => {
      const pct = Math.round(progress.percent)
      if (pct % 10 === 0) {
        this.log('info', 'download-progress', {
          percent: pct,
          bytesPerSecond: Math.round(progress.bytesPerSecond),
          transferred: progress.transferred,
          total: progress.total,
        })
      }
      this.send('update:downloading', { percent: progress.percent })
    })

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      this.log('info', 'update-downloaded', { version: info.version })
      this.updateDownloaded = true
      this.downloadInFlight = false
      this.send('update:downloaded', { version: info.version })
      this.manualCheckInFlight = false
      this.scheduleAutoInstall()
    })

    autoUpdater.on('error', (err: Error) => {
      this.log('error', 'update-error', { message: err.message, manual: this.manualCheckInFlight, downloading: this.downloadInFlight })
      this.send('update:error', { message: err.message, manual: this.manualCheckInFlight, download: this.downloadInFlight })
      this.manualCheckInFlight = false
      this.downloadInFlight = false
    })
  }

  async checkForUpdates(manual: boolean): Promise<void> {
    if (this.preview) {
      if (manual) this.previewCheck()
      return
    }
    if (!this.enabled) {
      if (!manual) return
      // A manual check must always answer, even when updates are off.
      this.log('info', 'manual check while disabled', { reason: this.disabledReason })
      this.send('update:disabled', { reason: this.disabledReason })
      return
    }
    this.log('info', 'checkForUpdates called', { manual })
    this.manualCheckInFlight = manual
    try {
      await autoUpdater.checkForUpdates()
    } catch (err) {
      this.manualCheckInFlight = false
      void err
    }
  }

  /** Download the found version: the user's Update in Settings › About. */
  async download(): Promise<void> {
    if (this.preview) {
      this.previewDownload()
      return
    }
    if (!this.enabled || this.updateDownloaded || this.downloadInFlight) return
    this.log('info', 'download requested', { version: this.availableVersion })
    this.downloadInFlight = true
    try {
      await autoUpdater.downloadUpdate()
    } catch (err) {
      // The 'error' event has told the renderer already.
      this.downloadInFlight = false
      void err
    }
  }

  /** Dev preview (NOVAPAD_UPDATE_PREVIEW=1): a check finds a fake version,
   *  Update fakes the download. Never runs in a packaged build. */
  private previewCheck(): void {
    const version = `${app.getVersion()}-preview`
    this.log('info', 'preview check', { version })
    this.send('update:checking', { manual: true })
    setTimeout(() => this.send('update:available', { version, manual: true, downloading: false }), 1_500)
  }

  private previewDownload(): void {
    const version = `${app.getVersion()}-preview`
    for (let pct = 10; pct <= 100; pct += 10) {
      setTimeout(() => this.send('update:downloading', { percent: pct }), pct * 30)
    }
    setTimeout(() => this.send('update:downloaded', { version }), 3_500)
  }

  isCapable(): boolean {
    return this.enabled || this.preview
  }

  quitAndInstall(): void {
    if (this.preview) {
      this.log('info', 'preview: quitAndInstall ignored')
      return
    }
    if (!this.enabled) return
    this.cancelAutoInstall()
    if (process.platform === 'darwin' && !this.squirrelReady) {
      // MacUpdater adds a new native listener on every call while Squirrel is
      // still staging; one is enough — it fires quitAndInstall when ready.
      if (this.installPending) return
      this.installPending = true
      this.log('info', 'quitAndInstall requested; waiting for Squirrel to stage update')
    } else {
      this.log('info', 'quitAndInstall called (manual)')
    }
    autoUpdater.quitAndInstall(false, true)
  }
}
