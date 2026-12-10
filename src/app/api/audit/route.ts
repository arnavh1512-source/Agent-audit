import { z } from "zod";
import { newReportId, withScheme } from "@/lib/audit/input";
import { runAudit } from "@/lib/audit/run";
import { getStore, StorageNotConfiguredError } from "@/lib/db/store";
import { buildReport } from "@/lib/report/build";
import { AUDITS_PER_WINDOW, clientIp, rateLimitKey, rateLimitSalt, SaltNotConfiguredError, WINDOW_SECONDS } from "@/lib/security/rate-limit";
import { SafeFetchError, testOptionsFromEnv, validateUrl } from "@/lib/security/safe-fetch";

// An audit crawls up to 30 pages with a 60 s budget, plus link checks.
export const maxDuration = 120;

const Body = z.object({ url: z.string().trim().min(1, "Enter a URL").max(2048, "That URL is too long") });

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => Response.json(body, { status, headers });

export async function POST(request: Request) {
  // 1. Validate input (before the rate limit, so typos don't use up the quota).
  let raw: unknown;
  try {
    raw = await request.json();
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

  try {
    // 2. Rate limit.
    const store = getStore();
    const limit = await store.hitRateLimit(rateLimitKey(clientIp(request.headers), rateLimitSalt()), WINDOW_SECONDS, AUDITS_PER_WINDOW);
    if (!limit.allowed) {
      const retryAfter = Math.max(1, Math.ceil((limit.resetAt.getTime() - Date.now()) / 1000));
      return json(429, { error: `You've run ${AUDITS_PER_WINDOW} audits this hour. Try again in ${Math.ceil(retryAfter / 60)} minutes.` }, { "Retry-After": String(retryAfter) });
    }

    // 3. Audit.
    const audit = await runAudit(url.href, { crawl: { fetchOptions } });
    if (audit.crawl.stoppedReason === "start_failed") {
      const first = audit.crawl.pages[0];
      return json(422, { error: `Couldn't load ${url.href}: ${first?.errorReason ?? first?.error ?? "unknown error"}.` });
    }

    // 4. Save and return the shareable id.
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
    return json(201, { id });
  } catch (err) {
    if (err instanceof StorageNotConfiguredError || err instanceof SaltNotConfiguredError) {
      console.error(err.message);
      return json(503, { error: "Audits are temporarily unavailable (server not configured)." });
    }
    console.error("audit failed", err);
    return json(500, { error: "Something went wrong while auditing. Please try again." });
  }
}
