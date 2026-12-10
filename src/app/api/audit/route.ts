import { z } from "zod";
import { admitAudit, performAudit } from "@/lib/audit/perform";

// An audit crawls up to 30 pages with a 60 s budget, plus link checks.
export const maxDuration = 300; // browser rendering (spec 22) can add up to ~90 s

const MAX_BODY_BYTES = 8 * 1024;

const Body = z.object({ url: z.string().trim().min(1, "Enter a URL").max(2048, "That URL is too long") });

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => Response.json(body, { status, headers });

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
  // 2. Validate the URL, then rate limit (shared with the MCP server: spec 16).
  const admitted = await admitAudit(parsed.data.url, request.headers);
  if (!admitted.ok) return json(admitted.status, { error: admitted.error }, admitted.headers);
  const { url, fetchOptions, store } = admitted;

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
