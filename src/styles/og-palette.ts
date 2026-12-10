/**
 * Colours for the generated Open Graph image. The image renderer (next/og) can't read
 * CSS variables or oklch(), so these are the light-theme values from tokens.css converted
 * to sRGB hex by a script (OKLab → linear sRGB → gamma), not by hand.
 * Allowed to contain raw colours: see tests/unit/no-raw-colors.test.ts.
 */
export const OG = {
  background: "#f8fafc", // oklch(0.985 0.003 230)
  foreground: "#10171c", // oklch(0.2 0.015 240)
  muted: "#4e575d", // oklch(0.45 0.015 240)
  primary: "#006667", // oklch(0.46 0.085 195)
  critical: "#b7191c", // oklch(0.5 0.19 27)
  warning: "#975800", // oklch(0.52 0.12 65)
  info: "#236292", // oklch(0.48 0.1 245)
} as const;
