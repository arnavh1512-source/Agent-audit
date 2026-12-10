import robotsParser from "robots-parser";
import { SafeFetchError, type SafeFetchResult } from "@/lib/security/safe-fetch";

export const ROBOTS_USER_AGENT = "AgentAuditBot";

export type RobotsInfo = {
  url: string;
  /** "ok" = 200 with rules; "missing" = 4xx; "unavailable" = 5xx or network error. */
  status: "ok" | "missing" | "unavailable";
  httpStatus: number | null;
  sitemaps: string[];
  isAllowed: (url: string) => boolean;
};

export type Fetcher = (url: string) => Promise<SafeFetchResult>;

/**
 * Fetch and interpret robots.txt the way Google does:
 * 200 → obey; 4xx → no rules (allow all); 5xx / network error → disallow all.
 */
export async function loadRobots(siteOrigin: string, fetcher: Fetcher): Promise<RobotsInfo> {
  const url = new URL("/robots.txt", siteOrigin).href;
  try {
    const res = await fetcher(url);
    if (res.status >= 200 && res.status < 300) {
      const parsed = robotsParser(url, res.body);
      return {
        url,
        status: "ok",
        httpStatus: res.status,
        sitemaps: parsed.getSitemaps(),
        // robots-parser returns undefined for URLs on another host; treat as allowed
        // (the crawler never requests other hosts anyway).
        isAllowed: (u) => parsed.isAllowed(u, ROBOTS_USER_AGENT) !== false,
      };
    }
    if (res.status >= 400 && res.status < 500) {
      return { url, status: "missing", httpStatus: res.status, sitemaps: [], isAllowed: () => true };
    }
    return { url, status: "unavailable", httpStatus: res.status, sitemaps: [], isAllowed: () => false };
  } catch (err) {
    if (!(err instanceof SafeFetchError)) throw err;
    return { url, status: "unavailable", httpStatus: null, sitemaps: [], isAllowed: () => false };
  }
}
