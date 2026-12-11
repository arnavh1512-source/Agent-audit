import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getStore } from "@/lib/db/store";
import { scoreBand } from "@/lib/report/band";
import { changesFor } from "@/lib/report/diff";
import { pageMetadata } from "@/lib/site";
import { WATCHED_SITES } from "@/lib/watch/sites";

export const metadata: Metadata = pageMetadata({
  title: "Watched sites: weekly audits | Agent Audit",
  description:
    "Arnav's live sites and Agent Audit itself, re-audited automatically every week: the latest score of each site, and what changed since the audit before.",
  path: "/watch",
});

const day = (iso: string) => new Date(iso).toUTCString().slice(5, 16);

async function WatchList() {
  await connection(); // per-request data: the latest reports
  const store = getStore();
  const rows = await Promise.all(
    WATCHED_SITES.map(async (site) => {
      const latest = await store.latestReportFor(site.url).catch(() => null);
      const changes = latest ? await changesFor(latest, store).catch(() => null) : null;
      return { site, latest, changes };
    }),
  );
  return (
    <ul className="mt-8 divide-y divide-border rounded-lg border border-border bg-surface" data-testid="watch-list">
      {rows.map(({ site, latest, changes }) => (
        <li key={site.url} className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div>
            <p className="font-semibold">{site.name}</p>
            <p className="break-all font-mono text-xs text-muted-foreground">{site.url}</p>
          </div>
          {latest ? (
            <div className="text-right text-sm">
              <p>
                <span className="font-display text-2xl font-bold">{latest.score}</span>
                <span className="text-muted-foreground">/100 · {scoreBand(latest.score).label}</span>
              </p>
              <p className="text-muted-foreground">
                <time dateTime={latest.createdAt}>{day(latest.createdAt)}</time>
                {changes &&
                  ` · ${changes.scoreChange > 0 ? `up ${changes.scoreChange}` : changes.scoreChange < 0 ? `down ${-changes.scoreChange}` : "no change"}, ${changes.fixedIssues.length} fixed, ${changes.newIssues.length} new`}
                {" · "}
                <Link href={`/report/${latest.id}`} className="underline underline-offset-2">
                  Report
                </Link>
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Not audited yet</p>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function WatchPage() {
  return (
    <main id="main" className="mx-auto min-h-svh w-full max-w-3xl flex-1 px-6 py-16">
      <h1 className="font-display text-4xl font-bold tracking-[-0.02em] sm:text-5xl">Watched sites</h1>
      <p className="mt-4 text-lg text-muted-foreground">
        These sites are re-audited automatically every Monday. Each line shows the latest score and what changed since the audit before it. Reports
        are kept for 30 days.
      </p>
      <Suspense fallback={<p className="mt-8 text-muted-foreground" role="status">Loading the latest results…</p>}>
        <WatchList />
      </Suspense>
    </main>
  );
}
