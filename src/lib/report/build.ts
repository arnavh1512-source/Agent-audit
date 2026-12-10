import type { Issue, Severity } from "@/lib/checks/types";
import { CATALOG } from "./catalog";
import { buildFixPrompt } from "./prompt";
import { score } from "./score";

export type ReportEntry = {
  id: string;
  severity: Severity;
  title: string;
  explanation: string;
  issues: Issue[];
  fixPrompt: string | null;
};

export type Report = {
  score: number;
  counts: Record<Severity, number>;
  groups: { severity: Severity; entries: ReportEntry[] }[];
};

const SEVERITIES: Severity[] = ["critical", "warning", "info"];

export function buildReport(issues: Issue[], siteUrl: string): Report {
  const byId = new Map<string, Issue[]>();
  for (const i of issues) byId.set(i.id, [...(byId.get(i.id) ?? []), i]);

  const entries: ReportEntry[] = [...byId.entries()].map(([id, list]) => {
    const entry = CATALOG[id] ?? { title: id, explanation: "", instructions: null, verify: null };
    // An id's group severity is its most severe occurrence (e.g. noindex can be critical or warning).
    const severity = SEVERITIES.find((s) => list.some((i) => i.severity === s)) ?? "info";
    return { id, severity, title: entry.title, explanation: entry.explanation, issues: list, fixPrompt: buildFixPrompt(entry, list, siteUrl) };
  });

  const counts = { critical: 0, warning: 0, info: 0 } as Record<Severity, number>;
  for (const i of issues) counts[i.severity]++;

  return {
    score: score(issues),
    counts,
    groups: SEVERITIES.map((severity) => ({ severity, entries: entries.filter((e) => e.severity === severity) })).filter((g) => g.entries.length > 0),
  };
}
