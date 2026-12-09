import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { scanForRawColors } from "../helpers/color-scan";

const SRC = path.resolve(__dirname, "../../src");
const ALLOWED = new Set([path.join(SRC, "styles/tokens.css")]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(tsx?|css)$/.test(name) ? [full] : [];
  });
}

describe("design tokens rule", () => {
  // Proves: the scanner really detects each kind of violation. Without this,
  // the codebase-wide test below could pass simply because the scanner is broken.
  it("detects hex, colour functions and palette classes", () => {
    const sample = [
      'const a = "#fff";',
      "color: rgb(0 0 0);",
      '<div className="bg-emerald-500 text-white hover:border-slate-200" />',
    ].join("\n");
    const kinds = scanForRawColors(sample).map((h) => `${h.kind}:${h.match}`);
    expect(kinds).toEqual([
      "hex:#fff",
      "color-function:rgb(",
      "palette-class:bg-emerald-500",
      "palette-class:text-white",
      "palette-class:border-slate-200",
    ]);
  });

  // Proves: semantic token classes and HTML entities are NOT flagged (no false positives).
  it("allows semantic tokens and HTML entities", () => {
    const ok = '<p className="bg-surface text-muted-foreground border-border text-critical">&#123;</p>';
    expect(scanForRawColors(ok)).toEqual([]);
  });

  // Proves: no source file outside tokens.css uses raw colours or default palette classes.
  it("no file in src/ uses raw colours outside tokens.css", () => {
    const offenders = walk(SRC)
      .filter((f) => !ALLOWED.has(f))
      .flatMap((f) =>
        scanForRawColors(readFileSync(f, "utf8")).map(
          (h) => `${path.relative(SRC, f)}:${h.line} ${h.match}`,
        ),
      );
    expect(offenders).toEqual([]);
  });
});
