import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/lib/mcp/server";

// audit_site runs a full audit (up to 30 pages with a 60 s budget, plus link checks).
export const maxDuration = 300; // browser rendering (spec 22) can add up to ~90 s

// Just above check_design's 100,000-character limit; every other MCP request is tiny.
const MAX_BODY_BYTES = 128 * 1024;

/**
 * Agent Audit's MCP endpoint (spec 16): stateless Streamable HTTP, so only POST.
 * A new server and transport per request: no sessions, nothing shared between callers.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await request.text();
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large." } }, { status: 413 });
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = createMcpServer(request.headers);
  await server.connect(transport);
  try {
    return await transport.handleRequest(new Request(request.url, { method: "POST", headers: request.headers, body }));
  } finally {
    await server.close();
  }
}

/** No sessions and no server-sent stream, so GET (and anything else) isn't supported. */
export function GET(): Response {
  return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Method not allowed: this server is stateless, use POST." } }, { status: 405, headers: { Allow: "POST" } });
}

export const DELETE = GET;
