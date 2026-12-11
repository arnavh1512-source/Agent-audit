import "server-only";
import { REPORT_ID, type RateLimitResult, type ReportStore, type StoredReport } from "./types";

type Row = { id: string; target_url: string; final_url: string; score: number; pages_audited: number; created_at: string; report: { meta: StoredReport["meta"]; report: StoredReport["report"] } };

function toStored(rows: Row[]): StoredReport | null {
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    targetUrl: row.target_url,
    finalUrl: row.final_url,
    score: row.score,
    pagesAudited: row.pages_audited,
    createdAt: row.created_at,
    meta: row.report.meta,
    report: row.report.report,
  };
}

/**
 * Supabase via its REST API (PostgREST). Uses the SECRET key, server-side only.
 * Requests go to our own configured Supabase project, never to a user-supplied URL.
 */
export function createSupabaseStore(url: string, secretKey: string, fetchImpl: typeof fetch = fetch): ReportStore {
  const base = url.replace(/\/+$/, "");
  const headers = { apikey: secretKey, Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" };
  const call = async (path: string, init: RequestInit) => {
    const res = await fetchImpl(`${base}/rest/v1/${path}`, { ...init, headers: { ...headers, ...init.headers }, cache: "no-store" });
    if (!res.ok) {
      // Supabase's error body (e.g. {"code":"42501","message":"permission denied for function ..."})
      // goes to the server log only. It never contains our key.
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      throw new Error(`Supabase ${init.method ?? "GET"} ${path.split("?")[0]} failed with ${res.status}: ${detail}`);
    }
    return res;
  };

  return {
    async saveReport(r) {
      await call("reports", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          id: r.id,
          target_url: r.targetUrl,
          final_url: r.finalUrl,
          score: r.score,
          pages_audited: r.pagesAudited,
          report: { meta: r.meta, report: r.report },
        }),
      });
    },
    async getReport(id) {
      if (!REPORT_ID.test(id)) return null;
      const res = await call(
        `reports?id=eq.${encodeURIComponent(id)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=*`,
        { method: "GET" },
      );
      return toStored((await res.json()) as Row[]);
    },
    async latestReportFor(finalUrl, before) {
      const query = [
        `final_url=eq.${encodeURIComponent(finalUrl)}`,
        `expires_at=gt.${encodeURIComponent(new Date().toISOString())}`,
        ...(before ? [`created_at=lt.${encodeURIComponent(before)}`] : []),
        "order=created_at.desc",
        "limit=1",
        "select=*",
      ].join("&");
      const res = await call(`reports?${query}`, { method: "GET" });
      return toStored((await res.json()) as Row[]);
    },
    async deleteExpired() {
      const res = await call("rpc/delete_expired_reports", { method: "POST", body: "{}" });
      return Number(await res.json());
    },
    async hitRateLimit(key, windowSeconds, limit): Promise<RateLimitResult> {
      const res = await call("rpc/hit_rate_limit", {
        method: "POST",
        body: JSON.stringify({ p_key: key, p_window_seconds: windowSeconds, p_limit: limit }),
      });
      const [row] = (await res.json()) as Array<{ allowed: boolean; remaining: number; reset_at: string }>;
      return { allowed: row.allowed, remaining: row.remaining, resetAt: new Date(row.reset_at) };
    },
  };
}
