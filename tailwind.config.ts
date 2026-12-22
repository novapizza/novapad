import type { Config } from "tailwindcss";

// Nova colour roles (src/renderer/src/styles/tailwind.css). Restyled code
// names only these. Structure copied from NovaGitX's tailwind.config.ts on
// 2026-12-05.
const role = (name: string) => `var(--color-${name})`;

const NOVA = {
  background: role("background"),
  content: role("content"),
  elevated: { DEFAULT: role("elevated"), hover: role("elevated-hover") },
  "hover-overlay": role("hover-overlay"),
  scrim: role("scrim"),
  line: { DEFAULT: role("line"), subtle: role("line-subtle"), strong: role("line-strong") },
  fg: {
    DEFAULT: role("fg"),
    secondary: role("fg-secondary"),
    tertiary: role("fg-tertiary"),
    disabled: role("fg-disabled"),
    faint: role("fg-faint"),
  },
  "on-accent": role("on-accent"),
  focus: role("focus"),
  tooltip: { DEFAULT: role("tooltip"), ring: role("tooltip-ring") },
  "on-tooltip": role("on-tooltip"),
  danger: {
    DEFAULT: role("danger"),
    hover: role("danger-hover"),
    subtle: role("danger-subtle"),
    text: role("danger-text"),
    "text-hover": role("danger-text-hover"),
  },
  "on-danger": role("on-danger"),
  warning: {
    subtle: role("warning-subtle"),
    text: role("warning-text"),
    "text-hover": role("warning-text-hover"),
    line: role("warning-line"),
  },
  claude: { DEFAULT: role("claude"), fill: role("claude-fill") },
  success: { subtle: role("success-subtle"), text: role("success-text") },
  // NovaPad's own roles (design/STYLEGUIDE.md › Extra colours)
  syn: {
    keyword: role("syn-keyword"),
    string: role("syn-string"),
    number: role("syn-number"),
    literal: role("syn-literal"),
    comment: role("syn-comment"),
    type: role("syn-type"),
    function: role("syn-function"),
    punctuation: role("syn-punctuation"),
  },
  editor: role("editor"),
  "editor-selection": role("editor-selection"),
  "find-match": { DEFAULT: role("find-match"), current: role("find-match-current") },
  diff: {
    add: role("diff-add"),
    "add-text": role("diff-add-text"),
    "add-word": role("diff-add-word"),
    del: role("diff-del"),
    "del-text": role("diff-del-text"),
    "del-word": role("diff-del-word"),
  },
};

export default {
  darkMode: ["class"],
  content: ["./src/renderer/src/**/*.{ts,tsx}", "./src/renderer/index.html"],
  prefix: "",
  theme: {
    container: { center: true, padding: "2rem", screens: { "2xl": "1400px" } },
    extend: {
      colors: {
        ...NOVA,
        // Grouped with their hover steps.
        toolbar: {
          DEFAULT: role("toolbar"),
          hover: role("toolbar-hover"),
        },
        accent: {
          DEFAULT: role("accent"),
          hover: role("accent-hover"),
          text: role("accent-text"),
          "text-hover": role("accent-text-hover"),
        },
      },
      fontFamily: {
        sans: ["'Manrope Variable'", "Manrope", "sans-serif"],
      },
      zIndex: {
        dialog: "60",
        "dialog-2": "70",
        toast: "80",
        menu: "100",
        drag: "200",
        tooltip: "1000",
      },
    },
  },
  plugins: [],
} satisfies Config;
