/**
 * Minimal scanner used by the "no raw colours" guard test.
 * Milestone 9 (Design Check) replaces this with the real, fully tested linter
 * in src/lib/design-lint and this file will be deleted.
 */
const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const PREFIX =
  "bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|via|to|outline|decoration|divide|placeholder|caret|accent|shadow";

const PATTERNS: { kind: string; re: RegExp }[] = [
  // `(?<![\w&])` skips HTML entities like &#123; and identifiers.
  { kind: "hex", re: /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g },
  { kind: "color-function", re: /\b(?:rgba?|hsla?)\(/g },
  {
    kind: "palette-class",
    re: new RegExp(`(?<![\\w-])(?:${PREFIX})-(?:(?:${PALETTE})-(?:50|[1-9]00|950)|white|black)(?![\\w-])`, "g"),
  },
];

export type ColorHit = { kind: string; match: string; line: number };

export function scanForRawColors(source: string): ColorHit[] {
  const hits: ColorHit[] = [];
  source.split("\n").forEach((text, i) => {
    for (const { kind, re } of PATTERNS) {
      for (const m of text.matchAll(re)) hits.push({ kind, match: m[0], line: i + 1 });
    }
  });
  return hits;
}
