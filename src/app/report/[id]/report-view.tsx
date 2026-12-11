import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CopyButton } from "@/components/copy-button";
import { SeverityBar } from "@/components/severity-bar";
import type { Severity } from "@/lib/checks/types";
import { getStore } from "@/lib/db/store";
import type { StoredReport } from "@/lib/db/types";
import type { Coverage } from "@/lib/report/build";
import { changesFor, type ChangedIssue, type ReportChanges } from "@/lib/report/diff";
import { buildAllFixesPrompt } from "@/lib/report/prompt";
import { SEVERITY_LABEL } from "@/lib/report/catalog";
import { scoreBand } from "@/lib/report/band";
import { PENALTY } from "@/lib/report/score";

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

/** What this audit could and couldn't see (spec 21). Every URL listed is the audited site's own, shown as text. */
function CoverageBox({ coverage: c }: { coverage: Coverage }) {
  const notes: string[] = [];
  if (c.likelyClientRendered && c.renderingNote) notes.push(`Browser rendering wasn't possible: ${c.renderingNote}.`);
  if (c.likelyClientRendered)
    notes.push("Only the start page was found: its HTML links to no other page, so this site is probably built in the browser with JavaScript. Other pages weren't audited.");
  if (c.notCrawled.length > 0) notes.push(`${c.notCrawled.length} page${c.notCrawled.length === 1 ? " was" : "s were"} found but not audited (limit: ${c.maxPages} pages and 60 seconds per audit).`);
  if ((c.scriptsNotScanned ?? 0) > 0) notes.push(`${c.scriptsNotScanned} of the site's own JavaScript files were not scanned for leaked keys (limit: 20 per audit).`);
  if ((c.imagesNotChecked ?? 0) > 0) notes.push(`${c.imagesNotChecked} of the site's own images were not checked for file size (limit: 30 per audit).`);
  if (c.linksNotChecked > 0) notes.push(`${c.linksNotChecked} internal link${c.linksNotChecked === 1 ? " was" : "s were"} not checked (limit: 150 link checks per audit).`);
  if (c.skippedByRobots.length > 0) notes.push(`${c.skippedByRobots.length} page${c.skippedByRobots.length === 1 ? " was" : "s were"} skipped because the site's robots.txt asks crawlers not to visit ${c.skippedByRobots.length === 1 ? "it" : "them"}.`);
  return (
    <div className="mt-4 rounded-md border border-border bg-background p-4 text-sm" data-testid="coverage">
      <h2 className="font-semibold">What this audit covered</h2>
      <p className="mt-1 text-muted-foreground">
        {c.complete
          ? `Everything we could reach: ${c.pagesAudited} page${c.pagesAudited === 1 ? "" : "s"}, with every internal link checked${c.scriptsScanned ? ` and ${c.scriptsScanned} JavaScript file${c.scriptsScanned === 1 ? "" : "s"} scanned for leaked keys` : ""}.`
          : `${c.pagesAudited} page${c.pagesAudited === 1 ? "" : "s"} audited. The score only covers these.`}
        {c.rendering === "used" && " This site is built with JavaScript, so its pages were opened in an isolated browser and audited as a visitor sees them."}
      </p>
      {notes.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-warning">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {c.notCrawled.length + c.skippedByRobots.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer font-medium">Pages not audited</summary>
          <ul className="mt-2 space-y-1 break-all font-mono text-muted-foreground">
            {[...c.notCrawled, ...c.skippedByRobots].map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

const day = (iso: string) => new Date(iso).toUTCString().slice(5, 16);

function IssueList({ label, issues, tone }: { label: string; issues: ChangedIssue[]; tone: string }) {
  if (issues.length === 0) return null;
  return (
    <details className="mt-2">
      <summary className={`cursor-pointer font-medium ${tone}`}>
        {issues.length} {label}
      </summary>
      <ul className="mt-2 space-y-1 text-muted-foreground">
        {issues.map((i) => (
          <li key={`${i.id} ${i.url}`}>
            <span className="font-medium text-foreground">{i.title}</span> <span className="break-all font-mono text-xs">{i.url}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Spec 26: what changed since the previous audit of the same start page. URLs are the site's own, shown as text. */
function ChangesBox({ changes: c }: { changes: ReportChanges }) {
  const delta = c.scoreChange > 0 ? `up ${c.scoreChange}` : c.scoreChange < 0 ? `down ${-c.scoreChange}` : "unchanged";
  const tone = c.scoreChange > 0 ? "text-success" : c.scoreChange < 0 ? "text-critical" : "text-muted-foreground";
  return (
    <div className="mt-4 rounded-md border border-border bg-background p-4 text-sm" data-testid="changes">
      <h2 className="font-semibold">Changes since the last audit</h2>
      <p className="mt-1 text-muted-foreground">
        Last audited on <time dateTime={c.previousDate}>{day(c.previousDate)}</time> with a score of {c.previousScore}. Score{" "}
        <span className={`font-semibold ${tone}`}>{delta}</span>.{" "}
        {c.newIssues.length === 0 && c.fixedIssues.length === 0 ? "The same problems were found. " : ""}
        <a className="underline underline-offset-2" href={`/report/${c.previousId}`}>
          Previous report
        </a>
      </p>
      <IssueList label={`problem${c.fixedIssues.length === 1 ? "" : "s"} fixed`} issues={c.fixedIssues} tone="text-success" />
      <IssueList label={`new problem${c.newIssues.length === 1 ? "" : "s"}`} issues={c.newIssues} tone="text-critical" />
    </div>
  );
}

export async function ReportView({ params }: { params: Promise<{ id: string }> }) {
  await connection(); // per-request data: expiry depends on the current time
  const { id } = await params;
  const stored: StoredReport | null = await getStore().getReport(id);
  if (!stored) notFound();
  const { report } = stored;
  const b = scoreBand(report.score);
  const host = new URL(stored.finalUrl).host;
  const partial = report.coverage ? !report.coverage.complete : false;
  // Best-effort: a failed lookup only hides the box, never the report.
  const changes = await changesFor(stored, getStore()).catch(() => null);
  // Spec 27: one prompt for every fix, offered when there are at least 2 fixable problems.
  const fixable = report.groups.flatMap((g) => g.entries).filter((e) => e.fixPrompt).length;
  const allFixes = fixable >= 2 ? buildAllFixesPrompt(report, stored.finalUrl) : null;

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
            {partial && <span className="ml-2 text-sm text-muted-foreground">for the pages we could check</span>}
          </p>
          <div className="w-full max-w-xs">
            <SeverityBar counts={report.counts} />
          </div>
        </div>
        {report.coverage ? (
          <CoverageBox coverage={report.coverage} />
        ) : (
          <>
            {stoppedNote[stored.meta.stoppedReason] && <p className="mt-4 text-sm text-warning">{stoppedNote[stored.meta.stoppedReason]}</p>}
            {stored.meta.skippedByRobots > 0 && (
              <p className="mt-2 text-sm text-muted-foreground">{stored.meta.skippedByRobots} page(s) were skipped because robots.txt disallows them.</p>
            )}
          </>
        )}
        {changes && <ChangesBox changes={changes} />}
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
        <p className="mt-8 rounded-lg border border-border bg-surface p-6 text-lg">
          {partial ? "No problems found in the pages we could check. See what this audit covered above." : "No problems found. Nice work."}
        </p>
      )}

      {allFixes && (
        <section aria-labelledby="all-fixes-heading" className="mt-8 rounded-lg border border-border bg-surface p-6" data-testid="all-fixes">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="all-fixes-heading" className="font-display text-xl font-bold">
                Fix everything at once
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                One prompt with all {fixable} fixes, most important first. Paste it into Claude Code or another coding agent.
              </p>
            </div>
            <CopyButton text={allFixes} label="Copy all fixes" />
          </div>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium">Show the prompt</summary>
            <pre tabIndex={0} aria-label="Prompt with all fixes" className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-surface-muted p-3 font-mono text-sm">
              {allFixes}
            </pre>
          </details>
        </section>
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
                      {/* Every occurrence, never cut short (spec 21); the section stays collapsed until opened. */}
                      {entry.issues.map((issue, i) => (
                        <li key={i} className="break-words">
                          <span className="font-mono text-muted-foreground">{issue.url}</span>
                          <br />
                          {issue.detail}
                        </li>
                      ))}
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
