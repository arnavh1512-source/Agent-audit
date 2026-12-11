import type { Severity } from "@/lib/checks/types";
import type { Report } from "./build";

/** One problem in a diff: which check, on which URL (spec 26). */
export type ChangedIssue = { id: string; title: string; severity: Severity; url: string };

export type ReportChanges = {
  previousId: string;
  previousScore: number;
  previousDate: string; // ISO
  scoreChange: number;
  newIssues: ChangedIssue[];
  fixedIssues: ChangedIssue[];
};

function issuesOf(report: Report): Map<string, ChangedIssue> {
  const out = new Map<string, ChangedIssue>();
  for (const g of report.groups)
    for (const e of g.entries)
      for (const i of e.issues) out.set(`${e.id} ${i.url}`, { id: e.id, title: e.title, severity: i.severity, url: i.url });
  return out;
}

/**
 * Spec 26: what changed between two reports of the same site. An issue is one check on one URL,
 * so the same problem on a new page counts as new. Lists are complete (spec 21).
 */
export function diffReports(previous: { id: string; createdAt: string; report: Report }, current: Report): ReportChanges {
  const before = issuesOf(previous.report);
  const after = issuesOf(current);
  return {
    previousId: previous.id,
    previousScore: previous.report.score,
    previousDate: previous.createdAt,
    scoreChange: current.score - previous.report.score,
    newIssues: [...after].filter(([k]) => !before.has(k)).map(([, v]) => v),
    fixedIssues: [...before].filter(([k]) => !after.has(k)).map(([, v]) => v),
  };
}

/** The changes for a saved report, or null on a site's first audit (within the 30-day retention). */
export async function changesFor(
  saved: { finalUrl: string; createdAt: string; report: Report },
  store: { latestReportFor(finalUrl: string, before?: string): Promise<{ id: string; createdAt: string; report: Report } | null> },
): Promise<ReportChanges | null> {
  const previous = await store.latestReportFor(saved.finalUrl, saved.createdAt);
  return previous ? diffReports(previous, saved.report) : null;
}
