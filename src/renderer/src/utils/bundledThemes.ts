import type { EditorPreset, ThemeMode } from './themes'

/**
 * Popular VS Code themes shipped as Editor colours presets: their text
 * styles and font styles (italic, bold), editor background, marks and accent (activityBarBadge.background),
 * read from each theme's JSON by
 * utils/vscodeTheme.ts (the same mapping as Import VS Code theme). All are
 * MIT-licensed; the notices are in THIRD_PARTY_NOTICES.md.
 *
 * Generated 2026-12-21 from the .vsix files on open-vsx.org. To refresh,
 * import the theme file and copy the overrides it writes.
 */
export const BUNDLED_PRESETS: Record<ThemeMode, EditorPreset[]> = {
  dark: [
    {
      // zhuangtongfa.material-theme 3.20.7, OneDark-Pro.json (Open VSX), MIT © 2013-2022 Binaryify.
      id: 'one-dark-pro', name: 'One Dark Pro',
      accent: '#4d78cc',
      styles: { comment: 'italic' },
      syn: { keyword: '#c678dd', string: '#98c379', number: '#d19a66', literal: '#d19a66', comment: '#7f848e', type: '#e5c07b', function: '#61afef', punctuation: '#e06c75' },
      marks: { 'background': '#282c34', 'selection': '#404859', 'find-match': '#45484f', 'find-match-current': '#554941', 'line': '#2c313c' },
    },
    {
      // enkia.tokyo-night 1.1.2, tokyo-night-color-theme.json (Open VSX), MIT © 2018-present Enkia.
      id: 'tokyo-night', name: 'Tokyo Night',
      accent: '#3d59a1',
      styles: { keyword: 'italic', string: '', comment: 'italic' },
      syn: { keyword: '#7aa2f7', string: '#9ece6a', number: '#ff9e64', literal: '#ff9e64', comment: '#51597d', type: '#747ca1', function: '#7aa2f7', punctuation: '#c0caf5' },
      marks: { 'background': '#1a1b26', 'selection': '#2b2f41', 'find-match': '#283457', 'find-match-current': '#283457', 'line': '#1e202e' },
    },
    {
      // Catppuccin.catppuccin-vsc 3.19.0, mocha.json (Open VSX), MIT © 2021 Catppuccin.
      id: 'catppuccin-mocha', name: 'Catppuccin Mocha',
      accent: '#cba6f7',
      styles: { keyword: '', comment: 'italic', type: 'italic', function: 'italic', punctuation: '' },
      syn: { keyword: '#cba6f7', string: '#a6e3a1', number: '#fab387', literal: '#94e2d5', comment: '#9399b2', type: '#f9e2af', function: '#89b4fa', punctuation: '#f9e2af' },
      marks: { 'background': '#1e1e2e', 'selection': '#3b3d4f', 'find-match': '#3e5767', 'find-match-current': '#5e3f53', 'line': '#2a2b3c' },
    },
    {
      // GitHub.github-vscode-theme 6.7.0, dark-default.json (Open VSX), MIT © 2020 Primer.
      id: 'github-dark', name: 'GitHub Dark',
      accent: '#1f6feb',
      styles: {},
      syn: { keyword: '#ff7b72', string: '#a5d6ff', number: '#79c0ff', literal: '#79c0ff', comment: '#9198a1', type: '#79c0ff', function: '#d2a8ff', punctuation: '#f0f6fc' },
      marks: { 'background': '#0d1117', 'selection': '#1e4273', 'find-match': '#3b3626', 'find-match-current': '#9e6a03', 'line': '#151b23' },
    },
    {
      // arcticicestudio.nord-visual-studio-code 0.19.0, nord-color-theme.json (Open VSX), MIT © 2017-present Arctic Ice Studio, Sven Greb.
      id: 'nord', name: 'Nord',
      accent: '#88c0d0',
      styles: {},
      syn: { keyword: '#81a1c1', string: '#a3be8c', number: '#b48ead', literal: '#81a1c1', comment: '#616e88', type: '#8fbcbb', function: '#88c0d0', punctuation: '#eceff4' },
      marks: { 'background': '#2e3440', 'selection': '#3f4758', 'find-match': '#40505d', 'find-match-current': '#526c7a', 'line': '#3b4252' },
    },
    {
      // jdinhlife.gruvbox 1.29.2, gruvbox-dark-medium.json (Open VSX), MIT © 2017 JD.
      id: 'gruvbox-dark', name: 'Gruvbox Dark',
      accent: '#458588',
      styles: { comment: 'italic' },
      syn: { keyword: '#fb4934', string: '#b8bb26', number: '#d3869b', literal: '#d3869b', comment: '#928374', type: '#ebdbb2', function: '#83a598', punctuation: '#a89984' },
      marks: { 'background': '#282828', 'selection': '#384539', 'find-match': '#503925', 'find-match-current': '#505f59', 'line': '#302e2d' },
    },
  ],
  light: [
    {
      // GitHub.github-vscode-theme 6.7.0, light-default.json (Open VSX), MIT © 2020 Primer.
      id: 'github-light', name: 'GitHub Light',
      accent: '#0969da',
      styles: {},
      syn: { keyword: '#cf222e', string: '#0a3069', number: '#0550ae', literal: '#0550ae', comment: '#59636e', type: '#0550ae', function: '#6639ba', punctuation: '#1f2328' },
      marks: { 'background': '#ffffff', 'selection': '#bbdfff', 'find-match': '#fdf6d8', 'find-match-current': '#9a6700', 'line': '#f6f8fa' },
    },
    {
      // Catppuccin.catppuccin-vsc 3.19.0, latte.json (Open VSX), MIT © 2021 Catppuccin.
      id: 'catppuccin-latte', name: 'Catppuccin Latte',
      accent: '#8839ef',
      styles: { keyword: '', comment: 'italic', type: 'italic', function: 'italic', punctuation: '' },
      syn: { keyword: '#8839ef', string: '#40a02b', number: '#fe640b', literal: '#179299', comment: '#7c7f93', type: '#df8e1d', function: '#1e66f5', punctuation: '#df8e1d' },
      marks: { 'background': '#eff1f5', 'selection': '#cccfd7', 'find-match': '#a9daf0', 'find-match-current': '#e6adbd', 'line': '#e3e6eb' },
    },
    {
      // enkia.tokyo-night 1.1.2, tokyo-night-light-color-theme.json (Open VSX), MIT © 2018-present Enkia.
      id: 'tokyo-night-light', name: 'Tokyo Night Light',
      accent: '#2959aa',
      styles: { keyword: 'italic', string: '', comment: 'italic' },
      syn: { keyword: '#2959aa', string: '#385f0d', number: '#965027', literal: '#965027', comment: '#888b94', type: '#747ca1', function: '#2959aa', punctuation: '#343b58' },
      marks: { 'background': '#e6e7ed', 'selection': '#d7d9e1', 'find-match': '#cfdee1', 'find-match-current': '#c3d9dc', 'line': '#dcdee3' },
    },
    {
      // jdinhlife.gruvbox 1.29.2, gruvbox-light-medium.json (Open VSX), MIT © 2017 JD.
      id: 'gruvbox-light', name: 'Gruvbox Light',
      accent: '#458588',
      styles: { comment: 'italic' },
      syn: { keyword: '#9d0006', string: '#79740e', number: '#8f3f71', literal: '#8f3f71', comment: '#928374', type: '#3c3836', function: '#076678', punctuation: '#7c6f64' },
      marks: { 'background': '#fbf1c7', 'selection': '#d6dcb0', 'find-match': '#edcfa2', 'find-match-current': '#90b4a4', 'line': '#f5e9bf' },
    },
  ],
}
