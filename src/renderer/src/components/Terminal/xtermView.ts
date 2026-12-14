import { Terminal, type ITheme } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import type { TerminalView } from '../../utils/terminalSession'
import { fitTerminalSize, type PixelSize } from '../../utils/terminalFit'

const FONT_FAMILY = "'JetBrains Mono', 'Cascadia Code', 'Consolas', 'Courier New', monospace"
const FONT_SIZE = 13
/** Characters measured at once, so sub-pixel widths average out. */
const MEASURE_RUN = 50

export interface XtermView extends TerminalView {
  focus(): void
  dispose(): void
}

/** Size of one character cell in the terminal's font, measured in the host. */
function measureCell(host: HTMLElement): PixelSize {
  const probe = document.createElement('span')
  probe.textContent = 'W'.repeat(MEASURE_RUN)
  Object.assign(probe.style, {
    position: 'absolute', visibility: 'hidden', whiteSpace: 'pre',
    fontFamily: FONT_FAMILY, fontSize: `${FONT_SIZE}px`, lineHeight: 'normal'
  })
  host.appendChild(probe)
  const rect = probe.getBoundingClientRect()
  probe.remove()
  return { width: rect.width / MEASURE_RUN, height: Math.ceil(rect.height) }
}

/** The terminal follows NovaPad's theme: the sidebar's fill and text colour. */
function themeFromPage(): ITheme {
  const css = getComputedStyle(document.documentElement)
  const role = (name: string): string | undefined => css.getPropertyValue(`--color-${name}`).trim() || undefined
  const background = role('toolbar')
  const foreground = role('fg')
  return { background, foreground, cursor: foreground, cursorAccent: background }
}

/**
 * The terminal rendering component: xterm.js in `host`, sized to whole
 * character cells, re-fitted when the host resizes and re-themed when the
 * page's theme changes. xterm.js draws pwsh's own output (banner, prompt,
 * colours, cursor moves); nothing here invents any of it.
 */
export function createXtermView(host: HTMLElement): XtermView {
  const term = new Terminal({
    cursorBlink: true,
    fontFamily: FONT_FAMILY,
    fontSize: FONT_SIZE,
    theme: themeFromPage(),
    // Shell output can carry OSC 8 hyperlinks. xterm's default opens them after a
    // window.confirm(), which wedges Monaco (see preload `dialog`), so a click on
    // such a link does nothing.
    linkHandler: { activate: () => {} }
  })
  term.open(host)

  const fit = (): void => {
    const size = fitTerminalSize({ width: host.clientWidth, height: host.clientHeight }, measureCell(host))
    if (size && (size.cols !== term.cols || size.rows !== term.rows)) term.resize(size.cols, size.rows)
  }
  fit()

  const resizeObserver = new ResizeObserver(fit)
  resizeObserver.observe(host)
  const themeObserver = new MutationObserver(() => { term.options.theme = themeFromPage() })
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] })

  return {
    get cols() { return term.cols },
    get rows() { return term.rows },
    write: (data) => term.write(data),
    onInput: (cb) => {
      const sub = term.onData(cb)
      return () => sub.dispose()
    },
    onResize: (cb) => {
      const sub = term.onResize(cb)
      return () => sub.dispose()
    },
    focus: () => term.focus(),
    dispose: () => {
      resizeObserver.disconnect()
      themeObserver.disconnect()
      term.dispose()
    }
  }
}
