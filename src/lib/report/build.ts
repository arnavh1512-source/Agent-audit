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

/** What one audit could and couldn't see (spec 21), so a score is never misleading. */
export type Coverage = {
  pagesAudited: number;
  maxPages: number;
  /** Same-site pages found but not audited because of the page or time limit. */
  notCrawled: string[];
  /** Pages the site's robots.txt asks crawlers not to visit. */
  skippedByRobots: string[];
  linksNotChecked: number;
  /** The site's own script files scanned for leaked keys, and those left out by the limit (spec 23). Missing on older reports. */
  scriptsScanned?: number;
  scriptsNotScanned?: number;
  /** Spec 25: the site's own images checked for file size, and those left out by the limit. Missing on older reports. */
  imagesChecked?: number;
  imagesNotChecked?: number;
  /** Spec 22: whether the site was rendered in a browser. Missing on older reports. */
  rendering?: "not-needed" | "used" | "unavailable";
  renderingNote?: string;
  /** Only the start page was found and its HTML links nowhere on the site: probably built in the browser. */
  likelyClientRendered: boolean;
  /** True when nothing reachable was left out by a limit. */
  complete: boolean;
};

export type Report = {
  score: number;
  counts: Record<Severity, number>;
  groups: { severity: Severity; entries: ReportEntry[] }[];
  /** Missing on reports saved before spec 21. */
  coverage?: Coverage;
};

const SEVERITIES: Severity[] = ["critical", "warning", "info"];

export function buildReport(issues: Issue[], siteUrl: string, coverage?: Coverage): Report {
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
    ...(coverage ? { coverage } : {}),
  };
}
