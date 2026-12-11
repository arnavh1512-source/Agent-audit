import { afterEach, describe, expect, it } from "vitest";
import { runAudit } from "@/lib/audit/run";
import { startFixtureServer, TEST_FETCH_OPTIONS, type FixtureServer } from "../../helpers/fixture-server";

let server: FixtureServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const NEW = ["orphan-page", "hreflang-invalid", "hreflang-no-self", "hreflang-no-return", "img-dimensions-missing", "img-too-large"];
const options = (collect = {}, crawl = {}) => ({
  crawl: { fetchOptions: TEST_FETCH_OPTIONS, delayMs: 0, ...crawl },
  collect: { checkHttps: false, ...collect },
});

describe("spec 25 checks on a real crawl", () => {
  // Proves (T1, T5, T6, T7): over real HTTP, the orphan page, the missing hreflang return link,
  // the unsized image and the 600 KB image are each reported exactly once, on the right URL,
  // and the off-site image is never requested (no relay to third parties, AI-MISTAKES #22).
  it("finds orphans, missing return links and image problems", async () => {
    server = await startFixtureServer("more");
    const o = server.origin();
    const res = await runAudit(`${o}/`, options());
    const rows = res.issues.filter((i) => NEW.includes(i.id)).map((i) => [i.id, i.url.replace(o, ""), i.detail.replaceAll(o, "")]);
    expect(rows).toEqual([
      ["hreflang-no-return", "/fr", '/en lists this page as its "fr" version, but this page doesn\'t link back to /en.'],
      ["img-too-large", "/img/big.png", "/img/big.png is 586 KB (aim for under 500 KB). Used on /, /en"],
      ["img-dimensions-missing", "/en", "1 image has no width and height attributes: /img/small.png"],
      ["orphan-page", "/forgotten", "/forgotten is in the sitemap, but no page on the site links to it."],
    ]);
    expect(server.requests).not.toContain("/logo.png");
    expect(res.coverage).toMatchObject({ imagesChecked: 2, imagesNotChecked: 0 });
  });

  // Proves (T2): when the crawl is cut short, no page is called an orphan, because a page we
  // didn't crawl might link to it. Removing the "crawl complete" condition turns this red (PR).
  it("doesn't claim orphans after an incomplete crawl", async () => {
    server = await startFixtureServer("more");
    const res = await runAudit(`${server.origin()}/`, options({}, { maxPages: 2 }));
    expect(res.coverage.notCrawled.length).toBeGreaterThan(0);
    expect(res.issues.filter((i) => i.id === "orphan-page")).toEqual([]);
  });

  // Proves (T8): the image limit is respected and visible in the coverage box, never silent.
  it("checks at most maxImages images and reports the rest", async () => {
    server = await startFixtureServer("more");
    const res = await runAudit(`${server.origin()}/`, options({ maxImages: 1 }));
    const heads = server.requests.filter((r) => r.startsWith("/img/"));
    expect(heads).toEqual(["/img/big.png"]);
    expect(res.coverage).toMatchObject({ imagesChecked: 1, imagesNotChecked: 1, complete: false });
  });
});
