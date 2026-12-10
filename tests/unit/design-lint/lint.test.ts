import { describe, expect, it } from "vitest";
import { lintDesign, problems, suggestFor } from "@/lib/design-lint/lint";

const rows = (src: string) => lintDesign(src).map((f) => [f.kind, f.match, f.line, f.column]);

describe("lintDesign", () => {
  // Proves: every detector fires, with exact positions, on a realistic mixed sample.
  it("finds every kind of raw colour", () => {
    const src = [
      ".card { color: #333; background: rgb(255 255 255); }",
      ".alert { border-color: red; }",
      '<div className="bg-emerald-500 hover:text-slate-700 dark:border-zinc-800/50 !bg-red-600 text-white">',
      '<p className="bg-[#fafafa] text-[rgb(1,2,3)]">',
      "const brand = '#22c55e';",
    ].join("\n");
    expect(rows(src)).toEqual([
      ["hex", "#333", 1, 16],
      ["color-function", "rgb(", 1, 34],
      ["named-color", "red", 2, 24],
      ["palette-class", "bg-emerald-500", 3, 17],
      ["palette-class", "hover:text-slate-700", 3, 32],
      ["palette-class", "dark:border-zinc-800/50", 3, 53],
      ["palette-class", "!bg-red-600", 3, 77],
      ["palette-class", "text-white", 3, 89],
      ["arbitrary-color", "bg-[#fafafa]", 4, 15],
      ["arbitrary-color", "text-[rgb(1,2,3)]", 4, 28],
      ["hex", "#22c55e", 5, 16],
    ]);
  });

  // Proves: the "patient test". Correct code produces no problems: semantic classes,
  // var(), id selectors, HTML entities, arbitrary var() values, and class names that
  // merely contain palette words.
  it("ignores correct code", () => {
    const src = [
      "#add, #fab { display: block; }",
      ".x { color: var(--color-primary); background: var(--color-surface); }",
      '<p className="bg-surface text-muted-foreground border-border bg-[var(--brand)] text-red">&#123;</p>',
      '<div className="red-500 slate-header green-button">',
    ].join("\n");
    expect(problems(lintDesign(src))).toEqual([]);
  });

  // Proves: raw values in token definitions are reported as fine (info), not problems.
  it("treats custom property definitions as token definitions", () => {
    const f = lintDesign("  --color-primary: oklch(0.46 0.085 195);\n  --brand: #0a7;");
    expect(f.map((x) => x.kind)).toEqual(["token-definition", "token-definition"]);
    expect(problems(f)).toEqual([]);
  });

  // Proves: responsive and arbitrary variants are understood.
  it("handles stacked and arbitrary variants", () => {
    expect(rows('<a className="md:hover:bg-blue-600 [&>svg]:text-gray-400">')).toEqual([
      ["palette-class", "md:hover:bg-blue-600", 1, 15],
      ["palette-class", "[&>svg]:text-gray-400", 1, 36],
    ]);
  });
});

describe("suggestFor", () => {
  // Proves: suggestions keep the utility prefix and map colour families to our tokens.
  it.each([
    ["bg-emerald-500", "bg-success"],
    ["hover:text-red-600", "text-critical"],
    ["border-amber-300", "border-warning"],
    ["text-slate-500", "text-muted-foreground"],
    ["text-gray-900", "text-foreground"],
    ["border-zinc-200", "border-border"],
    ["bg-gray-100", "bg-surface-muted"],
    ["bg-white", "bg-surface"],
    ["text-white", "text-primary-foreground"],
    ["bg-indigo-600", "bg-primary"],
  ])("%s → %s", (cls, expected) => {
    expect(suggestFor("palette-class", cls)).toBe(expected);
  });
});

describe("hex context", () => {
  // Proves: id selectors are never mistaken for colours, while every hex in a
  // multi-value declaration (box-shadow with two colours) is still found.
  it("separates selectors from values", () => {
    expect(problems(lintDesign("#nav > #fab:hover, #add { margin: 0 }"))).toEqual([]);
    expect(rows(".x { box-shadow: 0 0 1px #fff, 0 0 2px #000; }")).toEqual([
      ["hex", "#fff", 1, 26],
      ["hex", "#000", 1, 40],
    ]);
  });
});
