import { app, BrowserWindow, ipcMain, Menu, screen } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import { ZOOM_MENU_IDS, isInterfaceSize, migrateZoomLevel, stepInterfaceSize, zoomItemsEnabled, type InterfaceSizeStep } from '../shared/interfaceSize'

/**
 * Settings › Appearance › Choose interface size (Nova STYLEGUIDE › Settings ›
 * Interface size). Main owns the factor: it persists it, applies it to every
 * scaled window before it shows and on each load, and broadcasts changes so
 * the Settings row, the View menu and the keys always agree.
 *
 * Stored in its own file because the renderer rewrites config.json with only
 * the keys it knows. Windows that render for output (print/PDF) are never
 * registered here and stay at 1.0.
 */

interface ScaledWindow {
  win: BrowserWindow
  minWidth: number
  minHeight: number
}

const windows = new Set<ScaledWindow>()
let current = 1

const sizeFile = (): string => path.join(app.getPath('userData'), 'config', 'interface-size.json')
const configFile = (): string => path.join(app.getPath('userData'), 'config', 'config.json')

/** Read the saved factor; on first run after the update, migrate the old
 *  config.json windowZoomLevel (the renderer drops that key on its next save). */
export function loadInterfaceSize(): number {
  try {
    const saved = JSON.parse(fs.readFileSync(sizeFile(), 'utf8')) as { factor?: unknown }
    if (isInterfaceSize(saved.factor)) return (current = saved.factor)
  } catch { /* no file yet */ }
  try {
    const cfg = JSON.parse(fs.readFileSync(configFile(), 'utf8')) as { windowZoomLevel?: unknown }
    if (typeof cfg.windowZoomLevel === 'number') {
      current = migrateZoomLevel(cfg.windowZoomLevel)
      persist()
    }
  } catch { /* no config yet: default 100% */ }
  return current
}

export const getInterfaceSize = (): number => current

function persist(): void {
  const fp = sizeFile()
  const tmp = `${fp}.tmp-${process.pid}`
  try {
    fs.mkdirSync(path.dirname(fp), { recursive: true })
    fs.writeFileSync(tmp, JSON.stringify({ factor: current }, null, 2), 'utf8')
    fs.renameSync(tmp, fp)
  } catch (err) {
    try { fs.unlinkSync(tmp) } catch { /* best effort */ }
    console.error('interface size save failed', err)
  }
}

/** Top bar: 53px (52px of content plus its 1px edge line). The traffic
 *  lights (14px) sit centred on the content, so (20, 19) at 100%. */
export const trafficLightPosition = (z: number): { x: number; y: number } => ({
  x: Math.round(20 * z),
  y: Math.round((52 * z - 14) / 2)
})
export const titleBarOverlayHeight = (z: number): number => Math.round(52 * z)

function applyChrome(s: ScaledWindow): void {
  const { win } = s
  if (win.isDestroyed()) return
  const z = current
  if (process.platform === 'darwin') {
    win.setWindowButtonPosition(trafficLightPosition(z))
  } else {
    try {
      win.setTitleBarOverlay({ height: titleBarOverlayHeight(z) })
    } catch { /* window managers without overlay support */ }
  }
  const area = screen.getDisplayMatching(win.getBounds()).workAreaSize
  const minW = Math.min(Math.round(s.minWidth * z), area.width)
  const minH = Math.min(Math.round(s.minHeight * z), area.height)
  win.setMinimumSize(minW, minH)
  if (!win.isMaximized() && !win.isFullScreen()) {
    const [w, h] = win.getSize()
    if (w < minW || h < minH) win.setSize(Math.max(w, minW), Math.max(h, minH))
  }
}

function applyZoom(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  win.webContents.setZoomFactor(current)
  void win.webContents.setVisualZoomLevelLimits(1, 1)
}

/** webPreferences for a scaled window, so its first paint is already at the
 *  saved size. */
export const scaledWebPreferences = (): { zoomFactor: number } => ({ zoomFactor: current })

/** Scale a window now and on every load (reloads included). */
export function registerScaledWindow(win: BrowserWindow, minWidth: number, minHeight: number): void {
  const s: ScaledWindow = { win, minWidth, minHeight }
  windows.add(s)
  applyChrome(s)
  win.webContents.on('did-finish-load', () => applyZoom(win))
  win.on('closed', () => windows.delete(s))
}

/** Grey out the View menu's zoom items that would change nothing (menu.ts
 *  sets the same state whenever it rebuilds). */
function updateZoomMenuItems(): void {
  const menu = Menu.getApplicationMenu()
  if (!menu) return
  const enabled = zoomItemsEnabled(current)
  for (const key of Object.keys(ZOOM_MENU_IDS) as (keyof typeof ZOOM_MENU_IDS)[]) {
    const item = menu.getMenuItemById(ZOOM_MENU_IDS[key])
    if (item) item.enabled = enabled[key]
  }
}

export function setInterfaceSize(z: number): number {
  if (!isInterfaceSize(z)) return current
  if (z !== current) {
    current = z
    persist()
  }
  updateZoomMenuItems()
  for (const s of windows) {
    if (s.win.isDestroyed()) continue
    applyZoom(s.win)
    applyChrome(s)
    s.win.webContents.send('interface-size:changed', current)
  }
  return current
}

export function registerInterfaceSizeHandlers(): void {
  ipcMain.handle('interface-size:get', () => current)
  ipcMain.handle('interface-size:set', (_e, z: unknown) =>
    typeof z === 'number' ? setInterfaceSize(z) : current
  )
  ipcMain.handle('interface-size:step', (_e, step: unknown) =>
    step === 'in' || step === 'out' || step === 'reset'
      ? setInterfaceSize(stepInterfaceSize(current, step as InterfaceSizeStep))
      : current
  )
}

/** The Windows title bar overlay's current height (theme recolours keep it). */
export const currentTitleBarOverlayHeight = (): number => titleBarOverlayHeight(current)
