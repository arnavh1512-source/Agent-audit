import type { Report } from "@/lib/report/build";

export type StoredReport = {
  id: string;
  targetUrl: string;
  finalUrl: string;
  score: number;
  pagesAudited: number;
  createdAt: string; // ISO
  /** Extra context shown on the report page. */
  meta: { stoppedReason: string; skippedByRobots: number; robotsStatus: string };
  report: Report;
};

export type RateLimitResult = { allowed: boolean; remaining: number; resetAt: Date };

export interface ReportStore {
  saveReport(report: Omit<StoredReport, "createdAt">): Promise<void>;
  getReport(id: string): Promise<StoredReport | null>;
  /** Spec 26: the newest unexpired report for the same start page, optionally created before a time. */
  latestReportFor(finalUrl: string, before?: string): Promise<StoredReport | null>;
  hitRateLimit(key: string, windowSeconds: number, limit: number): Promise<RateLimitResult>;
  /** Permanently delete expired reports. Returns how many were removed. */
  deleteExpired(): Promise<number>;
}

export const REPORT_ID = /^[A-Za-z0-9_-]{12}$/;
export const REPORT_TTL_DAYS = 30;
