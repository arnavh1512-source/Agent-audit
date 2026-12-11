import { afterEach, describe, expect, it, vi } from "vitest";

// connection() is Next.js's signal that the handler needs a real request. Here it throws, so
// we can see whether the handler reaches it BEFORE touching storage.
vi.mock("next/server", () => ({ connection: vi.fn(async () => { throw new Error("connection() reached"); }) }));

import { GET } from "@/app/api/reaudit/route";
import { createMemoryStore } from "@/lib/db/memory";
import { setStoreForTests } from "@/lib/db/store";

afterEach(() => setStoreForTests(null));

describe("/api/reaudit at build time (AI-MISTAKES #36)", () => {
  // Proves: the handler waits for a real request (connection()) before it reads storage or
  // audits anything. Without it, Next.js runs the handler during the build: on Vercel that
  // crashed the deploy ("Report storage is not configured") and would start re-audits.
  // Removing the connection() call turns this red (PR).
  it("calls connection() before doing any work", async () => {
    const store = createMemoryStore();
    const spy = vi.spyOn(store, "latestReportFor");
    setStoreForTests(store);
    await expect(GET(new Request("http://localhost/api/reaudit"))).rejects.toThrow("connection() reached");
    expect(spy).not.toHaveBeenCalled();
  });
});
