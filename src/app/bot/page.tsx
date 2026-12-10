import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { CRAWL_DEFAULTS } from "@/lib/crawler/crawl";
import { DEFAULTS, USER_AGENT } from "@/lib/security/safe-fetch";

export const metadata: Metadata = pageMetadata({
  title: "About AgentAuditBot, the Agent Audit crawler",
  description:
    "What AgentAuditBot fetches, the limits it follows (robots.txt, 30 pages, 3 requests at a time) and how to block it from your website with robots.txt.",
  path: "/bot",
});

export default function BotPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
      <h1 className="font-display text-4xl font-bold tracking-[-0.02em] sm:text-5xl">About AgentAuditBot</h1>
      <p className="mt-4 text-lg text-muted-foreground">
        AgentAuditBot visits a website only when a person asks Agent Audit to audit it. It isn&apos;t a search engine and doesn&apos;t keep
        copies of your pages, only the list of problems it found.
      </p>
      <h2 className="mt-10 font-display text-2xl font-bold">How it identifies itself</h2>
      <p className="mt-2">Every request sends this user agent:</p>
      <pre className="mt-2 overflow-x-auto rounded-md bg-surface-muted p-3 font-mono text-sm">{USER_AGENT}</pre>
      <h2 className="mt-10 font-display text-2xl font-bold">The limits it follows</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li>Obeys robots.txt rules for AgentAuditBot (or *). If robots.txt returns a server error, it stops.</li>
        <li>At most {CRAWL_DEFAULTS.maxPages} pages per audit, on the same site only.</li>
        <li>At most {CRAWL_DEFAULTS.concurrency} requests at a time, spaced {CRAWL_DEFAULTS.delayMs} ms apart, plus up to 150 quick link checks.</li>
        <li>Gives up on a page after {DEFAULTS.timeoutMs / 1000} seconds and reads at most {DEFAULTS.maxBytes / 1_000_000} MB of it.</li>
        <li>Never visits private network addresses.</li>
      </ul>
      <h2 className="mt-10 font-display text-2xl font-bold">How to block it</h2>
      <p className="mt-2">Add this to your site&apos;s robots.txt:</p>
      <pre className="mt-2 overflow-x-auto rounded-md bg-surface-muted p-3 font-mono text-sm">{`User-agent: AgentAuditBot\nDisallow: /`}</pre>
    </main>
  );
}
