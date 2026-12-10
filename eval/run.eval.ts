/**
 * Spec 19: run Agent Audit and claude-seo on the labelled corpus and score both.
 * `npm run eval` (needs Python 3 with claude-seo's requirements; CLAUDE_SEO_DIR points at
 * claude-seo's skills/seo folder, default ~/.claude/skills/seo).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { it } from "vitest";
import { parsePage } from "@/lib/checks/parse";
import { runPageChecks } from "@/lib/checks/page";
import { securityPageIssues } from "@/lib/checks/security";
import { metrics, type Metrics } from "./score";

const ROOT = import.meta.dirname;
const SEO = process.env.CLAUDE_SEO_DIR ?? path.join(os.homedir(), ".claude/skills/seo");
type Entry = { url: string; labels: Record<string, string>; headers?: Record<string, string> };

it("runs both tools on the corpus", () => {
  const labels: Record<string, Entry> = JSON.parse(readFileSync(path.join(ROOT, "corpus/labels.json"), "utf8"));
  const mapping: Record<string, { agentAudit: string[]; claudeSeo: string[] }> = Object.fromEntries(
    Object.entries(JSON.parse(readFileSync(path.join(ROOT, "categories.json"), "utf8"))).filter(([k]) => !k.startsWith("_")),
  ) as never;
  const categories = Object.keys(mapping);
  const toCategories = (ids: string[], tool: "agentAudit" | "claudeSeo") =>
    [...new Set(ids.flatMap((id) => categories.filter((c) => mapping[c][tool].includes(id))))].sort();

  const script = path.join(SEO, "scripts/page_checks.py");
  if (!existsSync(script)) throw new Error(`claude-seo not found at ${script}. Set CLAUDE_SEO_DIR.`);
  const seoVersion = (() => {
    try {
      return JSON.parse(readFileSync(path.join(SEO, "runtime-state.json"), "utf8")).plugin_version ?? "unknown";
    } catch {
      return "unknown";
    }
  })();

  const truth: Record<string, string[]> = {};
  const aa: Record<string, string[]> = {};
  const seo: Record<string, string[]> = {};
  const raw: Record<string, { agentAudit: string[]; claudeSeo: string[] }> = {};
  for (const [page, entry] of Object.entries(labels)) {
    const file = path.join(ROOT, "corpus", `${page}.html`);
    truth[page] = Object.keys(entry.labels).sort();

    // Agent Audit: the same pure functions the live audit uses (page checks + page security checks).
    const data = parsePage(readFileSync(file, "utf8"), entry.url);
    const aaIds = [...runPageChecks(data, { isHomepage: false, xRobotsTag: entry.headers?.["x-robots-tag"] ?? "" }), ...securityPageIssues(data)].map((i) => i.id);

    // claude-seo: its deterministic page checker on the same file (no model, no network).
    const args = [script, "--file", file, "--base-url", entry.url];
    if (entry.headers) args.push("--headers-json", JSON.stringify(entry.headers));
    let out = "";
    try {
      out = execFileSync("python3", args, { encoding: "utf8" });
    } catch (err) {
      out = (err as { stdout?: string }).stdout ?? "";
    }
    const seoIds = (JSON.parse(out).findings ?? []).map((f: { id: string }) => f.id);

    raw[page] = { agentAudit: [...new Set(aaIds)].sort(), claudeSeo: [...new Set(seoIds as string[])].sort() };
    aa[page] = toCategories(aaIds, "agentAudit");
    seo[page] = toCategories(seoIds, "claudeSeo");
  }

  const results = { date: new Date().toISOString().slice(0, 10), tools: { claudeSeo: seoVersion }, agentAudit: metrics(categories, truth, aa), claudeSeo: metrics(categories, truth, seo), raw };
  writeFileSync(path.join(ROOT, "results.json"), `${JSON.stringify({ ...results, date: undefined }, null, 2)}\n`);
  writeFileSync(path.join(ROOT, "results-table.md"), table(categories, results.agentAudit, results.claudeSeo, seoVersion));
});

const pct = (v: number | null) => (v === null ? "n/a" : `${Math.round(v * 100)}%`);
function table(categories: string[], a: Metrics, s: Metrics, seoVersion: string): string {
  const row = (name: string, x: Metrics["overall"], y: Metrics["overall"]) =>
    `| ${name} | ${pct(x.precision)} | ${pct(x.recall)} | ${x.fp} | ${x.fn} | ${pct(y.precision)} | ${pct(y.recall)} | ${y.fp} | ${y.fn} |`;
  const lines = [
    `Tools: Agent Audit (this repo) and claude-seo ${seoVersion} (scripts/page_checks.py).`,
    "",
    "| Category | Agent Audit precision | Agent Audit recall | AA false alarms | AA missed | claude-seo precision | claude-seo recall | CS false alarms | CS missed |",
    "|---|---|---|---|---|---|---|---|---|",
    ...categories.map((c) => row(`\`${c}\``, a.byCategory[c], s.byCategory[c])),
    row("**Overall**", a.overall, s.overall),
    "",
    "Disagreements with the labels:",
    "",
    "| Tool | Page | Category | Kind |",
    "|---|---|---|---|",
    ...a.disagreements.map((d) => `| Agent Audit | \`${d.page}\` | \`${d.category}\` | ${d.kind} |`),
    ...s.disagreements.map((d) => `| claude-seo | \`${d.page}\` | \`${d.category}\` | ${d.kind} |`),
  ];
  return `${lines.join("\n")}\n`;
}
