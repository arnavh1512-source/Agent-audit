/**
 * Design Check: finds raw colours and Tailwind default-palette classes in pasted
 * CSS / class lists / JSX. Pure function; runs in the browser (code never leaves it).
 */

export type FindingKind = "hex" | "color-function" | "named-color" | "palette-class" | "arbitrary-color" | "token-definition";

export type Finding = {
  kind: FindingKind;
  match: string;
  line: number; // 1-based
  column: number; // 1-based
  suggestion: string;
};

const PALETTE = [
  "slate", "gray", "zinc", "neutral", "stone", "red", "orange", "amber", "yellow", "lime", "green", "emerald",
  "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose",
] as const;

const PREFIXES = [
  "bg", "text", "border", "border-t", "border-r", "border-b", "border-l", "border-x", "border-y", "border-s", "border-e",
  "ring", "ring-offset", "outline", "divide", "fill", "stroke", "from", "via", "to", "decoration", "placeholder",
  "caret", "accent", "shadow", "inset-shadow", "inset-ring",
];

const NAMED = [
  "black", "white", "red", "green", "blue", "yellow", "orange", "purple", "pink", "gray", "grey", "silver", "maroon",
  "navy", "teal", "olive", "lime", "aqua", "fuchsia", "brown", "gold", "indigo", "violet", "crimson", "coral",
  "salmon", "tomato", "khaki", "beige", "ivory", "lavender", "turquoise", "tan", "plum", "orchid", "rebeccapurple",
];

const prefixRe = PREFIXES.sort((a, b) => b.length - a.length).join("|");
const variant = "(?:[a-z0-9-]+:|\\[[^\\]]+\\]:)*"; // hover:, md:, dark:, [&>p]:
const PATTERNS: { kind: Exclude<FindingKind, "token-definition">; re: RegExp }[] = [
  // Any #hex not part of a word or an entity (&#123;). isColorValue() then rules out selectors.
  { kind: "hex", re: /(?<![\w&#-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])/g },
  { kind: "color-function", re: /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/g },
  {
    kind: "named-color",
    re: new RegExp(`(?<=(?:^|[\\s;{])(?:color|background|background-color|border(?:-[a-z]+)?-color|fill|stroke|outline-color|text-decoration-color)\\s*:\\s*)(?:${NAMED.join("|")})(?![\\w-])`, "gi"),
  },
  {
    kind: "arbitrary-color",
    re: new RegExp(`(?<![\\w-])${variant}!?(?:${prefixRe})-\\[(?!var\\(|color:var\\()(?:#|rgb|hsl|oklch|oklab|lab|lch|color:)[^\\]\\s]*\\]`, "g"),
  },
  {
    kind: "palette-class",
    re: new RegExp(`(?<![\\w-])${variant}!?(?:${prefixRe})-(?:(?:${PALETTE.join("|")})-(?:50|[1-9]00|950)|white|black)(?:\\/\\d{1,3})?!?(?![\\w-])`, "g"),
  },
];

const FAMILY: Record<string, string> = {
  red: "critical", rose: "critical", pink: "critical",
  orange: "warning", amber: "warning", yellow: "warning",
  green: "success", emerald: "success", lime: "success", teal: "success",
  blue: "primary", sky: "info", cyan: "info", indigo: "primary", violet: "primary", purple: "primary", fuchsia: "primary",
};
const GRAYS = new Set(["slate", "gray", "zinc", "neutral", "stone"]);

function stripVariants(cls: string): string {
  return cls.replace(/^(?:[a-z0-9-]+:|\[[^\]]+\]:)*!?/, "").replace(/!$/, "");
}

/** A semantic token suggestion that keeps the utility prefix. */
export function suggestFor(kind: FindingKind, match: string): string {
  if (kind === "token-definition") return "Fine: this defines a token. Raw values belong in token definitions.";
  if (kind !== "palette-class" && kind !== "arbitrary-color") {
    return "Replace with a semantic token, e.g. var(--color-primary) in CSS, or a class like bg-primary / text-muted-foreground.";
  }
  const base = stripVariants(match);
  const prefix = PREFIXES.find((p) => base.startsWith(`${p}-`)) ?? "bg";
  if (kind === "arbitrary-color") return `Use a semantic token class such as ${prefix}-primary or ${prefix}-surface instead of an arbitrary colour.`;
  const rest = base.slice(prefix.length + 1);
  const [family, shadeStr] = rest.split("-");
  const shade = Number(shadeStr?.split("/")[0]);
  let token: string;
  if (family === "white") token = prefix === "text" ? "primary-foreground" : "surface";
  else if (family === "black") token = "foreground";
  else if (GRAYS.has(family)) {
    if (prefix === "text") token = shade >= 700 ? "foreground" : "muted-foreground";
    else if (prefix.startsWith("border") || prefix === "divide" || prefix.startsWith("ring")) token = "border";
    else token = shade <= 200 ? "surface-muted" : shade >= 800 ? "foreground" : "surface-muted";
  } else token = FAMILY[family] ?? "primary";
  return `${prefix}-${token}`;
}

const TOKEN_DEFINITION = /^\s*--[\w-]+\s*:/;

export function lintDesign(source: string): Finding[] {
  const findings: Finding[] = [];
  source.split(/\r?\n/).forEach((text, i) => {
    const isTokenDefinition = TOKEN_DEFINITION.test(text);
    for (const { kind, re } of PATTERNS) {
      for (const m of text.matchAll(re)) {
        const col = m.index ?? 0;
        // A hex or rgb() inside bg-[#fff] is reported once, as the arbitrary class.
        if ((kind === "hex" || kind === "color-function") && insideArbitrary(text, col)) continue;
        if (overlaps(findings, i + 1, col)) continue;
        if (kind === "hex" && !isColorValue(text, col, m[0].length)) continue;
        const finalKind: FindingKind = isTokenDefinition ? "token-definition" : kind;
        findings.push({ kind: finalKind, match: m[0], line: i + 1, column: col + 1, suggestion: suggestFor(finalKind, m[0]) });
      }
    }
  });
  return findings.sort((a, b) => a.line - b.line || a.column - b.column);
}

/**
 * Is a #hex at this position a colour value rather than a CSS id selector (#nav)?
 * Selector: what follows reaches "{" before any ";" ":" or "(" ("#add, #fab {").
 * Value: anything else that looks like a declaration, a string, an argument or an assignment.
 */
function isColorValue(text: string, col: number, len: number): boolean {
  const after = text.slice(col + len);
  if (/^[^;:()"'`]*\{/.test(after)) return false;
  const before = text.slice(0, col);
  return /[:([=,"'`]\s*$/.test(before) || /:[^;{}]*$/.test(before);
}

function insideArbitrary(text: string, col: number): boolean {
  const open = text.lastIndexOf("-[", col);
  const close = text.indexOf("]", col);
  return open !== -1 && close !== -1 && open < col && !text.slice(open, col).includes("]");
}

function overlaps(findings: Finding[], line: number, col: number): boolean {
  return findings.some((f) => f.line === line && col + 1 > f.column && col + 1 < f.column + f.match.length);
}

export const PROBLEM_KINDS: FindingKind[] = ["hex", "color-function", "named-color", "palette-class", "arbitrary-color"];

export function problems(findings: Finding[]): Finding[] {
  return findings.filter((f) => f.kind !== "token-definition");
}
