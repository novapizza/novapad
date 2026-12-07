/**
 * Window colours the main process needs before the renderer paints (Nova ›
 * Window chrome › Shared copy of values). The one copy outside
 * renderer/src/styles/tailwind.css; tests/unit/themeChrome.test.ts holds the
 * two equal.
 */
export const THEME_CHROME = {
  dark: { background: '#131313', toolbar: '#151515', fgSecondary: '#b4b4b4' },
  light: { background: '#f5f5f5', toolbar: '#f7f7f7', fgSecondary: '#575757' },
} as const
