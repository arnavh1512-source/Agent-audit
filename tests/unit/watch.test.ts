import { describe, expect, it, vi } from "vitest";

// Outside a Next.js request, connection() has nothing to wait for; resolve it so the route runs.
vi.mock("next/server", () => ({ connection: async () => {} }));
import { GET } from "@/app/api/reaudit/route";
import { createMemoryStore } from "@/lib/db/memory";
import { setStoreForTests } from "@/lib/db/store";
import { REAUDIT_MIN_AGE_MS, reauditSites } from "@/lib/watch/reaudit";

const record = (id: string, url: string) => ({ id, targetUrl: url, finalUrl: url, score: 90, pagesAudited: 1, meta: { stoppedReason: "complete", skippedByRobots: 0, robotsStatus: "ok" }, report: { score: 90, counts: { critical: 0, warning: 0, info: 0 }, groups: [] } });

describe("weekly re-audits (spec 26)", () => {
  // Proves (T5): a site audited 2 days ago is skipped; one audited 8 days ago and one never
  // audited are audited; calling again straight away audits nothing (harmless repeat calls).
  // Changing the 6-day rule to 0 turns the second half red (PR).
  it("only re-audits sites without a recent report", async () => {
    let t = Date.parse("2026-12-01T00:00:00Z");
    const store = createMemoryStore(() => t);
    await store.saveReport(record("old000000000", "https://old.test/"));
    t += 6 * 86_400_000;
    await store.saveReport(record("recent000000", "https://recent.test/"));
    t += 2 * 86_400_000;
    const sites = [{ url: "https://recent.test/" }, { url: "https://old.test/" }, { url: "https://new.test/" }];
    const audited: string[] = [];
    let n = 0;
    const audit = async (url: string): Promise<[number, Record<string, unknown>]> => {
      audited.push(url);
      const id = `fresh${String(n++).padStart(7, "0")}`;
      await store.saveReport(record(id, url));
      return [201, { id }];
    };
    const first = await reauditSites(sites, store, audit, t);
    expect(first.map((r) => [r.url, r.status])).toEqual([
      ["https://recent.test/", "skipped"],
      ["https://old.test/", "audited"],
      ["https://new.test/", "audited"],
    ]);
    const again = await reauditSites(sites, store, audit, t + 60_000);
    expect(again.map((r) => r.status)).toEqual(["skipped", "skipped", "skipped"]);
    expect(audited.sort()).toEqual(["https://new.test/", "https://old.test/"]); // in parallel, so any order
    expect(REAUDIT_MIN_AGE_MS).toBe(6 * 86_400_000);
  });

  // Proves: a failed audit is reported as failed without stopping the others.
  it("reports failures per site", async () => {
    const store = createMemoryStore();
    const res = await reauditSites([{ url: "https://a.test/" }, { url: "https://b.test/" }], store, async (u) => (u.includes("a.") ? [422, { error: "Couldn't load it" }] : [201, { id: "bbbbbbbbbbbb" }]));
    expect(res).toEqual([
      { url: "https://a.test/", status: "failed", error: "Couldn't load it" },
      { url: "https://b.test/", status: "audited", reportId: "bbbbbbbbbbbb" },
    ]);
  });

  // Proves (T6): with CRON_SECRET set, a request without it (or with a wrong one) is refused
  // before any work starts.
  it("requires CRON_SECRET when one is configured", async () => {
    setStoreForTests(createMemoryStore());
    process.env.CRON_SECRET = "s".repeat(32);
    try {
      expect((await GET(new Request("http://localhost/api/reaudit"))).status).toBe(401);
      expect((await GET(new Request("http://localhost/api/reaudit", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
    } finally {
      delete process.env.CRON_SECRET;
      setStoreForTests(null);
    }
  });
});
