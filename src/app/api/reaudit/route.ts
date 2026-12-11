import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { performAudit } from "@/lib/audit/perform";
import { getStore } from "@/lib/db/store";
import { testOptionsFromEnv } from "@/lib/security/safe-fetch";
import { reauditSites } from "@/lib/watch/reaudit";
import { WATCHED_SITES } from "@/lib/watch/sites";

// Six audits run in parallel; each takes up to ~90 s with browser rendering.
export const maxDuration = 300;

/**
 * Spec 26: the weekly Vercel Schedule calls this. Sites audited in the last 6 days are
 * skipped, so calling it again does nothing: no new secret is needed to keep it harmless.
 * If CRON_SECRET is set, only requests that carry it (as Vercel's scheduler does) are run.
 */
export async function GET(request: Request) {
  // Without this, Next.js prerenders a GET handler at BUILD time, i.e. runs the re-audit during
  // the build (AI-MISTAKES #36). connection() makes it run only when a request arrives.
  await connection();
  const secret = process.env.CRON_SECRET;
  if (secret && !sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const store = getStore();
  const fetchOptions = testOptionsFromEnv(process.env);
  const results = await reauditSites(WATCHED_SITES, store, (url) => performAudit(new URL(url), fetchOptions, store));
  return Response.json({ results }, { headers: { "cache-control": "no-store" } });
}

/** Constant-time comparison, so response timing doesn't reveal how much of the secret matched. */
function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
