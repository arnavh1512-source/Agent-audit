# Spec 14: Live audit progress

## Plain-English goal
An audit takes 10–60 seconds. Instead of a blind "Auditing…", show what's happening: pages crawled so far (and the latest one), link checks, then "saving". People wait more patiently when they can see progress, and it shows the tool is actually working.

## Requirements
1. `crawl()` and `collect()` accept an optional `onProgress(event)` callback:
   - `{ phase: "crawl", pages, maxPages, url }` after each fetched page
   - `{ phase: "links", done, total }` as link and canonical checks finish
   - The pipeline adds `{ phase: "checks" }` and the route adds `{ phase: "saving" }`.
2. `POST /api/audit` streams **NDJSON** (one JSON object per line) when the request sends `Accept: application/x-ndjson`: progress lines, then a final `{ "type": "done", "id" }` or `{ "type": "error", "status", "error" }`. Without that header it behaves exactly as before (one JSON response), so tests, scripts and the future MCP server stay simple.
3. Validation and rate-limit failures happen **before** streaming starts and keep their normal status codes (400/413/429).
4. The form shows progress in a `role="status"` live region plus a `<progress>` bar (pages / max pages), and still navigates to the report when done.
5. Progress URLs are the audited site's own pages, shown as text.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | crawl with onProgress on the `basic` fixture → one crawl event per fetched page, counts ascending | Progress is real, not cosmetic |
| T2 | Route with the NDJSON Accept header → progress lines (crawl, checks, saving), then `done` with an id that loads | The streaming protocol end to end |
| T3 | Route without the header → unchanged JSON 201 `{id}` | Backwards compatible |
| T4 | Streaming request with a bad URL → normal 400 JSON (no stream) | Errors before work stay simple |
| T5 | e2e: the existing browser audit flow still passes (now streaming) | The UI handles the stream |
