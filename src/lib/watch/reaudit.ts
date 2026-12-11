import type { ReportStore } from "@/lib/db/types";

/** A site audited less than this long ago is skipped, so repeat calls do nothing (spec 26). */
export const REAUDIT_MIN_AGE_MS = 6 * 86_400_000;

export type ReauditResult = { url: string; status: "audited" | "skipped" | "failed"; reportId?: string; error?: string };

/**
 * Re-audits every watched site that has no report from the last 6 days, in parallel.
 * The audit itself is injected, so this can be tested without the network.
 */
export async function reauditSites(
  sites: { url: string }[],
  store: Pick<ReportStore, "latestReportFor">,
  audit: (url: string) => Promise<[number, Record<string, unknown>]>,
  now: number = Date.now(),
): Promise<ReauditResult[]> {
  return Promise.all(
    sites.map(async ({ url }): Promise<ReauditResult> => {
      try {
        const latest = await store.latestReportFor(url);
        if (latest && now - Date.parse(latest.createdAt) < REAUDIT_MIN_AGE_MS) return { url, status: "skipped", reportId: latest.id };
        const [status, body] = await audit(url);
        return status === 201 ? { url, status: "audited", reportId: String(body.id) } : { url, status: "failed", error: String(body.error) };
      } catch (err) {
        console.error("re-audit failed", url, err);
        return { url, status: "failed", error: "unexpected error" };
      }
    }),
  );
}
