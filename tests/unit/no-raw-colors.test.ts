import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lintDesign, problems } from "@/lib/design-lint/lint";

const SRC = path.resolve(import.meta.dirname, "../../src");
// Files allowed to contain raw colours: the token file itself, and files that
// demonstrate violations on purpose (the linter's own patterns, the AI-slop gradient
// detector's colour names, and the sample).
const ALLOWED = new Set(
  ["styles/tokens.css", "styles/og-palette.ts", "lib/design-lint/lint.ts", "lib/checks/slop.ts", "app/design-check/sample.ts"].map((f) => path.join(SRC, f)),
);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(tsx?|css)$/.test(name) ? [full] : [];
  });
}

describe("design tokens rule (dogfooding the Design Check)", () => {
  // Proves: the linter really detects violations. Without this, the codebase-wide
  // test below could pass simply because the linter is broken.
  it("detects a violation in a sample", () => {
    const kinds = problems(lintDesign('<div className="bg-emerald-500" style={{ color: "#fff" }} />')).map((f) => f.kind);
    expect(kinds).toEqual(["palette-class", "hex"]);
  });

  // Proves: no source file outside the allowed list uses raw colours or default
  // palette classes, i.e. our own product passes our own Design Check.
  it("no file in src/ uses raw colours outside tokens.css", () => {
    const offenders = walk(SRC)
      .filter((f) => !ALLOWED.has(f))
      .flatMap((f) => problems(lintDesign(readFileSync(f, "utf8"))).map((h) => `${path.relative(SRC, f)}:${h.line} ${h.match}`));
    expect(offenders).toEqual([]);
  });
});
