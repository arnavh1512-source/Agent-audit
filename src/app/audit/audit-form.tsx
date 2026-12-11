"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Progress =
  | { phase: "crawl"; pages: number; maxPages: number; url: string }
  | { phase: "links"; done: number; total: number }
  | { phase: "rendering" }
  | { phase: "checks" }
  | { phase: "saving" };

function describe(p: Progress | null): string {
  if (!p) return "Starting the crawl…";
  if (p.phase === "crawl") return `Crawled ${p.pages} page${p.pages === 1 ? "" : "s"} (up to ${p.maxPages}). Latest: ${new URL(p.url).pathname}`;
  if (p.phase === "links") return p.total ? `Checking links and canonicals: ${p.done} of ${p.total}` : "Checking links and canonicals…";
  if (p.phase === "rendering") return "This site is built with JavaScript: opening it in an isolated browser…";
  if (p.phase === "checks") return "Running the checks…";
  return "Saving your report…";
}

export function AuditForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  // With cacheComponents, Next.js keeps this page mounted but hidden after navigating to the
  // report, and shows it again (state intact) on Back. Effects are cleaned up when the page is
  // hidden, so reset here: Back shows an empty form, ready for the next site (Arnav, 2026-12-11).
  useEffect(
    () => () => {
      inFlight.current?.abort();
      inFlight.current = null;
      setPending(false);
      setProgress(null);
      setError(null);
      setUrl("");
    },
    [],
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (url.trim() === "") {
      setError("Enter your site's address, for example yoursite.com.");
      return;
    }
    setPending(true);
    setProgress(null);
    const controller = new AbortController();
    inFlight.current = controller;
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", accept: "application/x-ndjson" },
        body: JSON.stringify({ url }),
      });
      // Errors before the audit starts (bad URL, rate limit) come back as plain JSON.
      if (!res.headers.get("content-type")?.includes("application/x-ndjson") || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? `The audit failed (HTTP ${res.status}).`);
        setPending(false);
        return;
      }
      // Otherwise read the stream: one JSON object per line.
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const msg = JSON.parse(line) as { type: string; id?: string; error?: string } & Progress;
          if (msg.type === "progress") setProgress(msg);
          if (msg.type === "done" && msg.id) {
            router.push(`/report/${msg.id}`);
            return; // keep the pending state while navigating
          }
          if (msg.type === "error") {
            setError(msg.error ?? "The audit failed.");
            setPending(false);
            return;
          }
        }
        if (done) break;
      }
      setError("The audit stopped unexpectedly. Please try again.");
    } catch {
      // Aborted because the page was hidden (navigated away): not an error to show.
      if (controller.signal.aborted) return;
      setError("Couldn't reach the server. Check your connection and try again.");
    }
    setPending(false);
  }

  const crawled = progress?.phase === "crawl" ? progress : null;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <label htmlFor="audit-url" className="text-sm font-medium">
        Website address
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id="audit-url"
          name="url"
          type="text"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          required
          placeholder="yoursite.com"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-describedby="audit-help audit-error"
          aria-invalid={error ? true : undefined}
          className="min-w-0 flex-1 rounded-md border border-border bg-surface px-3 py-2.5 text-base text-foreground placeholder:text-muted-foreground"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-primary px-5 py-2.5 text-base font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Auditing…" : "Run audit"}
        </button>
      </div>
      {pending ? (
        <div className="flex flex-col gap-2">
          <progress
            aria-label="Audit progress"
            max={crawled?.maxPages ?? 30}
            value={progress && progress.phase !== "crawl" ? (crawled?.maxPages ?? 30) : (crawled?.pages ?? 0)}
            className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted [&::-moz-progress-bar]:bg-highlight [&::-webkit-progress-bar]:bg-surface-muted [&::-webkit-progress-value]:bg-highlight"
          />
          <p id="audit-help" role="status" className="truncate text-sm text-muted-foreground">
            {describe(progress)}
          </p>
        </div>
      ) : (
        <p id="audit-help" className="text-sm text-muted-foreground">
          We crawl up to 30 pages on the same site, respect robots.txt, and never visit private network addresses.
        </p>
      )}
      <p id="audit-error" role="alert" className="text-sm font-medium text-critical empty:hidden">
        {error}
      </p>
    </form>
  );
}
