import { z } from "zod";
import { newReportId, withScheme } from "@/lib/audit/input";
import { runAudit } from "@/lib/audit/run";
import { describeProblems, settingProblems } from "@/lib/config";
import { getStore, StorageNotConfiguredError } from "@/lib/db/store";
import type { ReportStore } from "@/lib/db/types";
import type { ProgressEvent } from "@/lib/crawler/crawl";
import { buildReport } from "@/lib/report/build";
import { AUDITS_PER_WINDOW, clientIp, rateLimitKey, rateLimitSalt, SaltNotConfiguredError, WINDOW_SECONDS } from "@/lib/security/rate-limit";
import { SafeFetchError, testOptionsFromEnv, validateUrl, type SafeFetchOptions } from "@/lib/security/safe-fetch";

// An audit crawls up to 30 pages with a 60 s budget, plus link checks.
export const maxDuration = 120;

const MAX_BODY_BYTES = 8 * 1024;

const Body = z.object({ url: z.string().trim().min(1, "Enter a URL").max(2048, "That URL is too long") });

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => Response.json(body, { status, headers });


/**
 * What we tell the visitor when the start page fails. A DNS-based block must NOT echo the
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

export async function POST(request: Request) {
  // 1. Validate input (before the rate limit, so typos don't use up the quota).
  let raw: unknown;
  try {
    // Our requests are tiny ({"url": ...}). Refuse big bodies before parsing them.
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json(413, { error: "Request too large." });
    raw = JSON.parse(text);
  } catch {
    return json(400, { error: "Send JSON like {\"url\": \"https://example.com\"}." });
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json(400, { error: parsed.error.issues[0]?.message ?? "Invalid request" });
  const fetchOptions = testOptionsFromEnv(process.env);
  let url: URL;
  try {
    url = validateUrl(withScheme(parsed.data.url), fetchOptions);
  } catch (err) {
    if (err instanceof SafeFetchError) return json(400, { error: `That URL can't be audited: ${err.reason}.` });
    throw err;
  }

  // 2. Rate limit (and storage configuration).
  let store: ReportStore;
  try {
    store = getStore();
    const limit = await store.hitRateLimit(rateLimitKey(clientIp(request.headers), rateLimitSalt()), WINDOW_SECONDS, AUDITS_PER_WINDOW);
    if (!limit.allowed) {
      const retryAfter = Math.max(1, Math.ceil((limit.resetAt.getTime() - Date.now()) / 1000));
      return json(429, { error: `You've run ${AUDITS_PER_WINDOW} audits this hour. Try again in ${Math.ceil(retryAfter / 60)} minutes.` }, { "Retry-After": String(retryAfter) });
    }
  } catch (err) {
    return json(...failure(err));
  }

  // 3–4. Audit and save, either streaming progress (NDJSON) or as one JSON response.
  if (request.headers.get("accept")?.includes(NDJSON)) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (obj: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
        const [status, body] = await performAudit(url, fetchOptions, store, (event) => send({ type: "progress", ...event }));
        send(status === 201 ? { type: "done", ...body } : { type: "error", status, ...body });
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { "content-type": `${NDJSON}; charset=utf-8`, "cache-control": "no-store" } });
  }
  return json(...(await performAudit(url, fetchOptions, store)));
}

const NDJSON = "application/x-ndjson";

/** Runs the audit and saves the report. Never throws: returns [status, body]. */
async function performAudit(
  url: URL,
  fetchOptions: Pick<SafeFetchOptions, "allowLoopback" | "allowAnyPort">,
  store: ReportStore,
  onProgress?: (event: ProgressEvent) => void,
): Promise<[number, Record<string, unknown>]> {
  try {
    const audit = await runAudit(url.href, { crawl: { fetchOptions, onProgress } });
    if (audit.crawl.stoppedReason === "start_failed") {
      return [422, { error: `Couldn't load ${url.href}: ${publicFailureReason(audit.crawl.pages[0])}.` }];
    }
    onProgress?.({ phase: "saving" });
    const report = buildReport(audit.issues, audit.crawl.siteOrigin);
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

function failure(err: unknown): [number, Record<string, unknown>] {
  if (err instanceof StorageNotConfiguredError || err instanceof SaltNotConfiguredError) {
    console.error(err.message);
    // Only setting NAMES are shown (never values), so the site owner can fix it from the error.
    const missing = describeProblems(settingProblems(process.env));
    return [503, { error: `Audits are temporarily unavailable: the server isn't fully configured (${missing || "storage"}).` }];
  }
  console.error("audit failed", err);
  return [500, { error: "Something went wrong while auditing. Please try again." }];
}
