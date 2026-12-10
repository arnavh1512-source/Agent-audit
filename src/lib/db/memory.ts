import { REPORT_ID, REPORT_TTL_DAYS, type RateLimitResult, type ReportStore, type StoredReport } from "./types";

/** In-memory store for local development and tests. Data is lost on restart. */
export function createMemoryStore(now: () => number = Date.now): ReportStore {
  const reports = new Map<string, StoredReport & { expiresAt: number }>();
  const limits = new Map<string, { windowStart: number; count: number }>();
  return {
    async saveReport(r) {
      const t = now();
      reports.set(r.id, { ...r, createdAt: new Date(t).toISOString(), expiresAt: t + REPORT_TTL_DAYS * 86_400_000 });
    },
    async getReport(id) {
      if (!REPORT_ID.test(id)) return null;
      const r = reports.get(id);
      if (!r || r.expiresAt <= now()) return null;
      const { expiresAt: _expiresAt, ...rest } = r;
      return rest;
    },
    async hitRateLimit(key, windowSeconds, limit): Promise<RateLimitResult> {
      const t = now();
      const cur = limits.get(key);
      const fresh = !cur || cur.windowStart <= t - windowSeconds * 1000;
      const next = fresh ? { windowStart: t, count: 1 } : { windowStart: cur.windowStart, count: cur.count + 1 };
      limits.set(key, next);
      return { allowed: next.count <= limit, remaining: Math.max(limit - next.count, 0), resetAt: new Date(next.windowStart + windowSeconds * 1000) };
    },
  };
}
