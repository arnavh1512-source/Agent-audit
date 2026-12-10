"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AuditForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (url.trim() === "") {
      setError("Enter your site's address, for example yoursite.com.");
      return;
    }
    setPending(true);
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (res.ok && data.id) {
        router.push(`/report/${data.id}`);
        return; // keep the pending state while navigating
      }
      setError(data.error ?? `The audit failed (HTTP ${res.status}).`);
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    }
    setPending(false);
  }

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
      <p id="audit-help" className="text-sm text-muted-foreground">
        {pending
          ? "Crawling up to 30 pages. This usually takes 10–60 seconds."
          : "We crawl up to 30 pages on the same site, respect robots.txt, and never visit private network addresses."}
      </p>
      <p id="audit-error" role="alert" className="text-sm font-medium text-critical empty:hidden">
        {error}
      </p>
    </form>
  );
}
