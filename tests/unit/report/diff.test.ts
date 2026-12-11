import { describe, expect, it } from "vitest";
import type { Issue } from "@/lib/checks/types";
import { createMemoryStore } from "@/lib/db/memory";
import { createSupabaseStore } from "@/lib/db/supabase";
import { buildReport } from "@/lib/report/build";
import { changesFor, diffReports } from "@/lib/report/diff";

const S = "https://a.test";
const issue = (id: string, path: string, severity: Issue["severity"] = "warning"): Issue => ({ id, severity, url: `${S}${path}`, detail: "d" });
const report = (issues: Issue[]) => buildReport(issues, S);
const record = (id: string, finalUrl: string, issues: Issue[]) => {
  const r = report(issues);
  return { id, targetUrl: finalUrl, finalUrl, score: r.score, pagesAudited: 1, meta: { stoppedReason: "complete", skippedByRobots: 0, robotsStatus: "ok" }, report: r };
};

describe("diffReports (spec 26)", () => {
  // Proves (T1): new and fixed problems are matched by check id AND url, so the same problem on
  // a new page is new; the score change is exact; lists are complete.
  it("lists every new and fixed issue", () => {
    const before = report([issue("canonical-missing", "/"), issue("canonical-missing", "/a"), issue("h1-missing", "/a")]);
    const after = report([issue("canonical-missing", "/"), issue("canonical-missing", "/b"), issue("broken-link", "/x", "critical")]);
    const d = diffReports({ id: "prevprevprev", createdAt: "2026-12-01T00:00:00.000Z", report: before }, after);
    expect(d.scoreChange).toBe(after.score - before.score);
    expect(d.newIssues.map((i) => [i.id, i.url.replace(S, ""), i.severity])).toEqual([
      ["broken-link", "/x", "critical"],
      ["canonical-missing", "/b", "warning"],
    ]);
    expect(d.fixedIssues.map((i) => [i.id, i.url.replace(S, "")])).toEqual([
      ["canonical-missing", "/a"],
      ["h1-missing", "/a"],
    ]);
    expect(d).toMatchObject({ previousId: "prevprevprev", previousScore: before.score, previousDate: "2026-12-01T00:00:00.000Z" });
  });
});

describe("latestReportFor (spec 26)", () => {
  // Proves (T2): the newest EARLIER report of the same start page is found; other sites,
  // later reports and expired reports are ignored; a first audit has no changes.
  it("finds the previous report of the same site", async () => {
    let t = Date.parse("2026-12-01T00:00:00Z");
    const store = createMemoryStore(() => t);
    await store.saveReport(record("old000000000", `${S}/`, [issue("h1-missing", "/")]));
    t += 86_400_000;
    await store.saveReport(record("other0000000", "https://b.test/", []));
    await store.saveReport(record("mid000000000", `${S}/`, [issue("h1-missing", "/"), issue("canonical-missing", "/")]));
    t += 86_400_000;
    await store.saveReport(record("new000000000", `${S}/`, [issue("canonical-missing", "/")]));

    const latest = (await store.getReport("new000000000"))!;
    expect((await store.latestReportFor(`${S}/`))?.id).toBe("new000000000");
    expect((await store.latestReportFor(`${S}/`, latest.createdAt))?.id).toBe("mid000000000");
    const changes = await changesFor(latest, store);
    expect(changes?.fixedIssues.map((i) => i.id)).toEqual(["h1-missing"]);
    expect(changes?.newIssues).toEqual([]);
    expect(await changesFor((await store.getReport("old000000000"))!, store)).toBeNull();

    t += 29 * 86_400_000; // "old" and "mid" have expired, "new" hasn't
    expect(await store.latestReportFor(`${S}/`, latest.createdAt)).toBeNull();
  });

  // Proves (T3): the Supabase query asks for exactly this site, unexpired, before the time,
  // newest first, one row.
  it("sends the right Supabase query", async () => {
    const urls: string[] = [];
    const fakeFetch = (async (url: string) => {
      urls.push(url);
      return new Response("[]", { status: 200 });
    }) as unknown as typeof fetch;
    const store = createSupabaseStore("https://p.supabase.co", "k", fakeFetch);
    expect(await store.latestReportFor("https://a.test/", "2026-12-10T00:00:00.000Z")).toBeNull();
    const u = new URL(urls[0]);
    expect(u.pathname).toBe("/rest/v1/reports");
    expect(u.searchParams.get("final_url")).toBe("eq.https://a.test/");
    expect(u.searchParams.get("created_at")).toBe("lt.2026-12-10T00:00:00.000Z");
    expect(u.searchParams.get("expires_at")).toMatch(/^gt\.\d{4}-\d\d-\d\dT/);
    expect([u.searchParams.get("order"), u.searchParams.get("limit"), u.searchParams.get("select")]).toEqual(["created_at.desc", "1", "*"]);
  });
});
