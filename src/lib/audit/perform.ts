import { withScheme, newReportId } from "@/lib/audit/input";
import { runAudit } from "@/lib/audit/run";
import { describeProblems, settingProblems } from "@/lib/config";
import type { ProgressEvent } from "@/lib/crawler/crawl";
import { getStore, StorageNotConfiguredError } from "@/lib/db/store";
import type { ReportStore } from "@/lib/db/types";
import { buildReport } from "@/lib/report/build";
import type { Renderer } from "@/lib/render/types";
import { AUDITS_PER_WINDOW, clientIp, rateLimitKey, rateLimitSalt, SaltNotConfiguredError, WINDOW_SECONDS } from "@/lib/security/rate-limit";
import { SafeFetchError, testOptionsFromEnv, validateUrl, type SafeFetchOptions } from "@/lib/security/safe-fetch";

/**
 * The one audit pipeline, shared by the website (POST /api/audit) and the MCP server
 * (POST /api/mcp), so both apply the same checks, limits and messages (spec 16).
 */

type FetchOptions = Pick<SafeFetchOptions, "allowLoopback" | "allowAnyPort">;

export type Admitted = { ok: true; url: URL; fetchOptions: FetchOptions; store: ReportStore };
export type Refused = { ok: false; status: number; error: string; headers?: Record<string, string> };

/**
 * Validates the URL, then applies the per-IP rate limit. Validation comes first so typos
 * don't use up the quota. The caller has already checked the raw input's length.
 */
export async function admitAudit(rawUrl: string, headers: Headers): Promise<Admitted | Refused> {
  const fetchOptions = testOptionsFromEnv(process.env);
  let url: URL;
  try {
    url = validateUrl(withScheme(rawUrl), fetchOptions);
  } catch (err) {
    if (err instanceof SafeFetchError) return { ok: false, status: 400, error: `That URL can't be audited: ${err.reason}.` };
    throw err;
  }
  try {
    const store = getStore();
    const limit = await store.hitRateLimit(rateLimitKey(clientIp(headers), rateLimitSalt()), WINDOW_SECONDS, AUDITS_PER_WINDOW);
    if (!limit.allowed) {
      const retryAfter = Math.max(1, Math.ceil((limit.resetAt.getTime() - Date.now()) / 1000));
      return {
        ok: false,
        status: 429,
        error: `You've run ${AUDITS_PER_WINDOW} audits this hour. Try again in ${Math.ceil(retryAfter / 60)} minutes.`,
        headers: { "Retry-After": String(retryAfter) },
      };
    }
    return { ok: true, url, fetchOptions, store };
  } catch (err) {
    const [status, body] = failure(err);
    return { ok: false, status, error: String(body.error) };
  }
}

/**
 * What we tell the caller when the start page fails. A DNS-based block must NOT echo the
 * private address the hostname resolved to: that would let anyone use us as an oracle
 * to map internal hostnames ("db.internal resolves to 10.0.3.7").
 */
function publicFailureReason(page: { error: string | null; errorReason: string | null } | undefined): string {
  if (!page) return "unknown error";
  if (page.error === "blocked") return "it points to a private or reserved network address";
  if (page.error === "timeout") return "the site took too long to respond";
  if (page.error === "redirect_loop" || page.error === "too_many_redirects") return "it redirects in a loop or too many times";
  return "the site couldn't be reached";
}

/**
 * Spec 22: on Vercel, sites built in the browser are rendered in an isolated Vercel Sandbox.
 * AGENT_AUDIT_RENDERER=off disables it; =local uses a local browser (development only).
 */
async function chooseRenderer(): Promise<Renderer | undefined> {
  const mode = process.env.AGENT_AUDIT_RENDERER;
  if (mode === "off") return undefined;
  if (mode === "local") return (await import("@/lib/render/local")).localRenderer;
  if (process.env.VERCEL) return (await import("@/lib/render/sandbox")).sandboxRenderer;
  return undefined;
}

/** Runs the audit and saves the report. Never throws: returns [status, body]. */
export async function performAudit(
  url: URL,
  fetchOptions: FetchOptions,
  store: ReportStore,
  onProgress?: (event: ProgressEvent) => void,
): Promise<[number, Record<string, unknown>]> {
  try {
    const audit = await runAudit(url.href, { crawl: { fetchOptions, onProgress }, render: await chooseRenderer() });
    if (audit.crawl.stoppedReason === "start_failed") {
      return [422, { error: `Couldn't load ${url.href}: ${publicFailureReason(audit.crawl.pages[0])}.` }];
    }
    onProgress?.({ phase: "saving" });
    const report = buildReport(audit.issues, audit.crawl.siteOrigin, audit.coverage);
    const id = newReportId();
    await store.saveReport({
      id,
      targetUrl: url.href,
      finalUrl: audit.crawl.pages[0].finalUrl,
      score: report.score,
      pagesAudited: audit.pagesAudited,
      meta: { stoppedReason: audit.crawl.stoppedReason, skippedByRobots: audit.crawl.skipped.length, robotsStatus: audit.crawl.robots.status },
      report,
    });
    // Retention: expired reports are deleted, not just hidden. Cheap (indexed) and
    // best-effort, so a cleanup failure never fails the audit.
    await store.deleteExpired().catch((err) => console.error("cleanup failed", err));
    return [201, { id }];
  } catch (err) {
    return failure(err);
  }
}

export function failure(err: unknown): [number, Record<string, unknown>] {
  if (err instanceof StorageNotConfiguredError || err instanceof SaltNotConfiguredError) {
    console.error(err.message);
    // Only setting NAMES are shown (never values), so the site owner can fix it from the error.
    const missing = describeProblems(settingProblems(process.env));
    return [503, { error: `Audits are temporarily unavailable: the server isn't fully configured (${missing || "storage"}).` }];
  }
  console.error("audit failed", err);
  return [500, { error: "Something went wrong while auditing. Please try again." }];
}
