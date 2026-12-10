import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SKILL = readFileSync(path.join(ROOT, ".claude/skills/add-audit-check/SKILL.md"), "utf8");

describe("add-audit-check skill", () => {
  // Proves: every file the recipe tells an agent to edit really exists, so the skill
  // can't silently go stale when files move.
  it("only references files that exist", () => {
    const paths = [...new Set([...SKILL.matchAll(/`((?:src|tests|\.github)\/[^`\s]+?\.(?:ts|tsx|md|html))`/g)].map((m) => m[1]))];
    expect(paths.length).toBeGreaterThan(8);
    expect(paths.filter((p) => !existsSync(path.join(ROOT, p)))).toEqual([]);
  });

  // Proves: the frontmatter has the fields Claude Code uses to discover the skill.
  it("has a name and a specific description", () => {
    expect(SKILL).toMatch(/^---\nname: add-audit-check\ndescription: Use when adding a new audit check/);
  });
});
