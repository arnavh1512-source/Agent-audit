import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CopyButton } from "@/components/copy-button";
import { SeverityBar } from "@/components/severity-bar";
import type { Severity } from "@/lib/checks/types";
import { getStore } from "@/lib/db/store";
import type { StoredReport } from "@/lib/db/types";
import { SEVERITY_LABEL } from "@/lib/report/catalog";
import { scoreBand } from "@/lib/report/band";
import { PENALTY } from "@/lib/report/score";

const MAX_ISSUES_SHOWN = 50;

const severityStyles: Record<Severity, string> = {
  critical: "bg-critical-subtle text-critical",
  warning: "bg-warning-subtle text-warning",
  info: "bg-info-subtle text-info",
};


const stoppedNote: Record<string, string> = {
  max_pages: "The crawl stopped at the 30-page limit, so some pages weren't audited.",
  deadline: "The crawl hit the 60-second time limit, so some pages weren't audited.",
  robots_unavailable: "robots.txt returned a server error, so only the start page was audited.",
};

export async function ReportView({ params }: { params: Promise<{ id: string }> }) {
  await connection(); // per-request data: expiry depends on the current time
  const { id } = await params;
  const stored: StoredReport | null = await getStore().getReport(id);
  if (!stored) notFound();
  const { report } = stored;
  const b = scoreBand(report.score);
  const host = new URL(stored.finalUrl).host;

  return (
    <>
      <section aria-labelledby="summary-heading" className="rounded-lg border border-border bg-surface p-6 shadow-paper sm:p-8">
        <h1 id="summary-heading" className="font-display text-3xl font-bold tracking-[-0.02em] sm:text-4xl">
          Audit report for <span className="break-all">{host}</span>
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {stored.pagesAudited} page{stored.pagesAudited === 1 ? "" : "s"} audited on{" "}
          <time dateTime={stored.createdAt}>{new Date(stored.createdAt).toUTCString().slice(5, 16)}</time> · started from{" "}
          <span className="break-all">{stored.targetUrl}</span>
        </p>
        <div className="mt-6 flex flex-wrap items-end gap-8">
          <p className="flex items-baseline gap-2">
            <span className={`font-display text-7xl font-bold leading-none tabular-nums sm:text-8xl ${b.className}`} data-testid="score">
              {report.score}
            </span>
            <span className="text-lg text-muted-foreground">/ 100</span>
            <span className="mark ml-3 px-1.5 text-lg font-semibold">{b.label}</span>
          </p>
          <div className="w-full max-w-xs">
            <SeverityBar counts={report.counts} />
          </div>
        </div>
        {stoppedNote[stored.meta.stoppedReason] && <p className="mt-4 text-sm text-warning">{stoppedNote[stored.meta.stoppedReason]}</p>}
        {stored.meta.skippedByRobots > 0 && (
          <p className="mt-2 text-sm text-muted-foreground">{stored.meta.skippedByRobots} page(s) were skipped because robots.txt disallows them.</p>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <span className="text-sm text-muted-foreground">Share this report:</span>
          <code className="break-all rounded bg-surface-muted px-2 py-1 text-sm">/report/{stored.id}</code>
          <CopyButton text={`/report/${stored.id}`} label="Copy link" />
        </div>
        <details className="mt-4 text-sm text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground">How the score works</summary>
          <p className="mt-2">
            Start at 100 and subtract per type of problem, not per page: critical −{PENALTY.critical.first} (−{PENALTY.critical.extra} for each extra
            page, max −{PENALTY.critical.cap}), warning −{PENALTY.warning.first} (−{PENALTY.warning.extra}, max −{PENALTY.warning.cap}), info −
            {PENALTY.info.first} (max −{PENALTY.info.cap}). So one problem repeated on 30 pages can&apos;t drive the score to zero.
          </p>
        </details>
      </section>

      {report.groups.length === 0 && (
        <p className="mt-8 rounded-lg border border-border bg-surface p-6 text-lg">No problems found. Nice work.</p>
      )}

      {report.groups.map((group) => (
        <section key={group.severity} aria-labelledby={`h-${group.severity}`} className="mt-10">
          <h2 id={`h-${group.severity}`} className="flex items-center gap-3 font-display text-2xl font-bold">
            <span className={`rounded px-2 py-0.5 text-sm ${severityStyles[group.severity]}`}>{SEVERITY_LABEL[group.severity]}</span>
            {group.entries.length} type{group.entries.length === 1 ? "" : "s"} of problem
          </h2>
          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
            {group.entries.map((entry) => (
              <li key={entry.id}>
                <details>
                  <summary className="cursor-pointer list-none p-4 hover:bg-surface-muted sm:px-6">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold">{entry.title}</span>
                      <span className="text-sm text-muted-foreground">
                        {entry.issues.length} occurrence{entry.issues.length === 1 ? "" : "s"}
                      </span>
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">{entry.explanation}</span>
                  </summary>
                  <div className="border-t border-border bg-background p-4 sm:px-6">
                    <h3 className="text-sm font-semibold">Where</h3>
                    {/* Scraped values are rendered as plain text (React escapes them). Never as HTML. */}
                    <ul className="mt-2 flex flex-col gap-2 text-sm">
                      {entry.issues.slice(0, MAX_ISSUES_SHOWN).map((issue, i) => (
                        <li key={i} className="break-words">
                          <span className="font-mono text-muted-foreground">{issue.url}</span>
                          <br />
                          {issue.detail}
                        </li>
                      ))}
                      {entry.issues.length > MAX_ISSUES_SHOWN && <li>…and {entry.issues.length - MAX_ISSUES_SHOWN} more</li>}
                    </ul>
                    {entry.fixPrompt && (
                      <>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold">Fix prompt for Claude Code</h3>
                          <CopyButton text={entry.fixPrompt} label="Copy prompt" />
                        </div>
                        <pre tabIndex={0} aria-label={`Fix prompt: ${entry.title}`} className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-surface-muted p-3 font-mono text-sm">{entry.fixPrompt}</pre>
                      </>
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/**
 * Same shape and size as the real summary card, so nothing jumps when the report streams in
 * (Lighthouse measured CLS 0.245 on production with the old, smaller placeholder).
 */
export function ReportSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading report" className="rounded-lg border border-border bg-surface p-6 shadow-paper sm:p-8">
      <div className="h-9 w-2/3 rounded bg-surface-muted sm:h-10" />
      <div className="mt-2 h-5 w-1/2 rounded bg-surface-muted" />
      <div className="mt-6 flex flex-wrap items-end gap-8">
        <div className="h-[4.5rem] w-48 rounded bg-surface-muted sm:h-24" />
        <div className="h-16 w-full max-w-xs rounded bg-surface-muted" />
      </div>
      <div className="mt-6 h-[3.25rem] border-t border-border pt-4">
        <div className="h-8 w-72 max-w-full rounded bg-surface-muted" />
      </div>
      <div className="mt-4 h-5 w-40 rounded bg-surface-muted" />
    </div>
  );
}
