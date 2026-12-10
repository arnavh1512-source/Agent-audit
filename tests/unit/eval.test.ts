import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { metrics } from "../../eval/score";

const ROOT = path.resolve(import.meta.dirname, "../../eval");
const labels: Record<string, { url: string; labels: Record<string, string> }> = JSON.parse(readFileSync(path.join(ROOT, "corpus/labels.json"), "utf8"));
const categories: Record<string, { agentAudit: string[]; claudeSeo: string[] } | string> = JSON.parse(readFileSync(path.join(ROOT, "categories.json"), "utf8"));
const CATEGORY_NAMES = Object.keys(categories).filter((k) => !k.startsWith("_"));

describe("accuracy scoring (spec 19)", () => {
  // Proves (T1): precision, recall and F1 are computed exactly on a hand-checked case.
  // Truth: p1 {a}, p2 {a, b}, p3 {}. Predicted: p1 {a}, p2 {b}, p3 {a}.
  // a: TP 1 (p1), FP 1 (p3), FN 1 (p2) → P 0.5, R 0.5, F1 0.5.
  // b: TP 1 → P 1, R 1. Overall (micro): TP 2, FP 1, FN 1 → P 2/3, R 2/3.
  it("computes per-category and overall metrics exactly", () => {
    const m = metrics(["a", "b"], { p1: ["a"], p2: ["a", "b"], p3: [] }, { p1: ["a"], p2: ["b"], p3: ["a"] });
    expect(m.byCategory.a).toEqual({ tp: 1, fp: 1, fn: 1, precision: 0.5, recall: 0.5, f1: 0.5 });
    expect(m.byCategory.b).toEqual({ tp: 1, fp: 0, fn: 0, precision: 1, recall: 1, f1: 1 });
    expect(m.overall.tp).toBe(2);
    expect(m.overall.precision).toBeCloseTo(2 / 3, 10);
    expect(m.overall.recall).toBeCloseTo(2 / 3, 10);
    expect(m.disagreements).toEqual([
      { page: "p2", category: "a", kind: "missed" },
      { page: "p3", category: "a", kind: "false alarm" },
    ]);
  });

  // Proves: a category with no predictions and no truth isn't scored as 0% (it's "n/a").
  it("reports n/a instead of dividing by zero", () => {
    const m = metrics(["a"], { p1: [] }, { p1: [] });
    expect(m.byCategory.a).toEqual({ tp: 0, fp: 0, fn: 0, precision: null, recall: null, f1: null });
  });
});

describe("labelled corpus (spec 19)", () => {
  // Proves (T2): every page file has labels, every label is a known category, and every
  // label carries a reason, so the answer key is complete and explained.
  it("every page is labelled with known categories and reasons", () => {
    expect(Object.keys(labels).length).toBeGreaterThanOrEqual(30);
    for (const [page, entry] of Object.entries(labels)) {
      expect(existsSync(path.join(ROOT, "corpus", `${page}.html`)), page).toBe(true);
      for (const [category, reason] of Object.entries(entry.labels)) {
        expect(CATEGORY_NAMES, `${page}: ${category}`).toContain(category);
        expect(reason.length, `${page}: ${category} needs a reason`).toBeGreaterThan(5);
      }
    }
  });

  // Proves (T3): every category is mapped for BOTH tools, so no category can be silently
  // dropped (for example one Agent Audit loses on), and every category is tested by at
  // least one page.
  it("every category is mapped for both tools and used by a page", () => {
    for (const name of CATEGORY_NAMES) {
      const c = categories[name] as { agentAudit: string[]; claudeSeo: string[] };
      expect(c.agentAudit.length, `${name} agentAudit`).toBeGreaterThan(0);
      expect(c.claudeSeo.length, `${name} claudeSeo`).toBeGreaterThan(0);
      expect(Object.values(labels).some((e) => name in e.labels), `${name} is never labelled`).toBe(true);
    }
  });
});
