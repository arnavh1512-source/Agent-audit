import type { Issue } from "@/lib/checks/types";
import { buildReport } from "@/lib/report/build";
import { scoreBand } from "@/lib/report/band";
import { SEVERITY_LABEL } from "@/lib/report/catalog";
import { SeverityBar } from "./severity-bar";

/**
 * A sample report on the landing page, built with the REAL report builder, catalog and
 * fix-prompt templates from made-up findings on a reserved example domain. What you see
 * here is exactly what a real report looks like.
 */
const SITE = "https://bright-smile.example";
const ISSUES: Issue[] = [
  { id: "noindex", severity: "critical", url: `${SITE}/`, detail: 'Search engines are told not to index this homepage (<meta name="robots"> "noindex").' },
  { id: "broken-link", severity: "critical", url: `${SITE}/book-online`, detail: `${SITE}/book-online returns 404. Linked from ${SITE}/, ${SITE}/services.` },
  { id: "title-duplicate", severity: "warning", url: `${SITE}/`, detail: `3 pages share the title "Home | Bright Smile": ${SITE}/, ${SITE}/services, ${SITE}/contact` },
  { id: "img-alt-missing", severity: "warning", url: `${SITE}/team`, detail: "4 images have no alt attribute: /team/dr-rao.jpg, /team/dr-mehta.jpg, /team/front-desk.jpg, /clinic.jpg" },
  { id: "redirect-chain", severity: "warning", url: `${SITE}/old-prices`, detail: `${SITE}/old-prices takes 2 redirects: ${SITE}/old-prices (301) → ${SITE}/prices (301) → ${SITE}/fees.` },
  { id: "og-incomplete", severity: "info", url: `${SITE}/contact`, detail: "Missing Open Graph tags: og:description, og:url." },
];

const tagClass = { critical: "bg-critical-subtle text-critical", warning: "bg-warning-subtle text-warning", info: "bg-info-subtle text-info" } as const;

export function SampleReport() {
  const report = buildReport(ISSUES, SITE);
  const entries = report.groups.flatMap((g) => g.entries);
  const open = entries.find((e) => e.id === "broken-link")!;
  const band = scoreBand(report.score);
  return (
    <figure className="overflow-hidden rounded-lg border border-border bg-surface shadow-paper">
      <figcaption className="sr-only">An example report for a sample dental clinic site</figcaption>
      <div className="flex flex-wrap items-end justify-between gap-6 border-b border-border p-6">
        <div>
          <p className="text-sm text-muted-foreground">Audit report for bright-smile.example · 14 pages</p>
          <p className="mt-2 flex items-baseline gap-2">
            <span className={`font-display text-7xl font-bold leading-none tabular-nums ${band.className}`}>{report.score}</span>
            <span className="text-muted-foreground">/ 100</span>
            <span className="mark ml-2 px-1.5 font-semibold">{band.label}</span>
          </p>
        </div>
        <div className="w-full max-w-xs">
          <SeverityBar counts={report.counts} />
        </div>
      </div>
      <ul className="divide-y divide-border">
        {entries.map((e) => (
          <li key={e.id} className={`px-6 py-3.5 ${e === open ? "bg-background" : ""}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className="flex items-baseline gap-2.5">
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${tagClass[e.severity]}`}>{SEVERITY_LABEL[e.severity]}</span>
                <span className="font-semibold">{e.title}</span>
              </span>
              <span className="text-sm text-muted-foreground">{e.issues.length === 1 ? e.issues[0].url.replace(SITE, "") || "/" : `${e.issues.length} pages`}</span>
            </div>
            {e === open && (
              <div className="mt-3">
                <p className="text-sm text-muted-foreground">{e.explanation}</p>
                <pre tabIndex={0} aria-label="Example fix prompt" className="mt-3 max-h-44 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-surface p-3 font-mono text-xs leading-5">
                  {e.fixPrompt}
                </pre>
              </div>
            )}
          </li>
        ))}
      </ul>
    </figure>
  );
}
