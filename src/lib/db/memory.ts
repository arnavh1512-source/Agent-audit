import { REPORT_ID, REPORT_TTL_DAYS, type RateLimitResult, type ReportStore, type StoredReport } from "./types";

/** In-memory store for local development and tests. Data is lost on restart. */
export function createMemoryStore(now: () => number = Date.now): ReportStore {
  const reports = new Map<string, StoredReport & { expiresAt: number; seq: number }>();
  let seq = 0; // breaks ties between reports saved in the same millisecond
  const limits = new Map<string, { windowStart: number; count: number }>();
  return {
    async saveReport(r) {
      const t = now();
      reports.set(r.id, { ...r, createdAt: new Date(t).toISOString(), expiresAt: t + REPORT_TTL_DAYS * 86_400_000, seq: seq++ });
    },
    async getReport(id) {
      if (!REPORT_ID.test(id)) return null;
      const r = reports.get(id);
      if (!r || r.expiresAt <= now()) return null;
      return { id: r.id, targetUrl: r.targetUrl, finalUrl: r.finalUrl, score: r.score, pagesAudited: r.pagesAudited, createdAt: r.createdAt, meta: r.meta, report: r.report };
    },
    async latestReportFor(finalUrl, before) {
      const t = now();
      const matches = [...reports.values()]
        .filter((r) => r.finalUrl === finalUrl && r.expiresAt > t && (!before || r.createdAt < before))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.seq - a.seq);
      return matches[0] ? this.getReport(matches[0].id) : null;
    },
    async deleteExpired() {
      let n = 0;
      for (const [id, r] of reports) if (r.expiresAt <= now()) n += Number(reports.delete(id));
      return n;
    },
    async hitRateLimit(key, windowSeconds, limit): Promise<RateLimitResult> {
      // Like the SQL version: drop windows older than a day, so hashes aren't kept forever.
      for (const [k, v] of limits) if (v.windowStart < now() - 86_400_000) limits.delete(k);
      const t = now();
      const cur = limits.get(key);
      const fresh = !cur || cur.windowStart <= t - windowSeconds * 1000;
      const next = fresh ? { windowStart: t, count: 1 } : { windowStart: cur.windowStart, count: cur.count + 1 };
      limits.set(key, next);
      return { allowed: next.count <= limit, remaining: Math.max(limit - next.count, 0), resetAt: new Date(next.windowStart + windowSeconds * 1000) };
    },
  };
}
