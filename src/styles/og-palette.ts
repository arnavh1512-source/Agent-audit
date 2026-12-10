/**
 * Colours for the generated Open Graph image. The image renderer (next/og) can't read
 * CSS variables or oklch(), so these are the light-theme values from tokens.css converted
 * to sRGB hex by a script (OKLab → linear sRGB → gamma), not by hand.
 * Allowed to contain raw colours: see tests/unit/no-raw-colors.test.ts.
 */
export const OG = {
  background: "#f0f4f7", // background: oklch(0.965 0.006 250)
  foreground: "#111e3b", // foreground: oklch(0.24 0.06 265)
  muted: "#4e5969", // muted-foreground: oklch(0.46 0.03 260)
  primary: "#111e3b", // primary: oklch(0.24 0.06 265)
  highlight: "#f5e562", // highlight: oklch(0.91 0.15 102)
  critical: "#b7191c", // critical: oklch(0.5 0.19 27)
  warning: "#8d5406", // warning: oklch(0.5 0.11 65)
  info: "#125f94", // info: oklch(0.47 0.11 245)
} as const;
