import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { AuditForm } from "./audit-form";

export const metadata: Metadata = pageMetadata({
  title: "Audit a website for AI agent mistakes | Agent Audit",
  description:
    "Crawl up to 30 pages of your site and get a report of the SEO and HTML mistakes AI coding agents commonly make, with a fix prompt for each.",
  path: "/audit",
});

export default function AuditPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
      <h1 className="font-display text-4xl font-bold tracking-[-0.02em] sm:text-5xl">Audit a website</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        Paste your site&apos;s address. You&apos;ll get a score, the problems grouped by severity, and a ready-to-paste prompt
        for Claude Code to fix each one.
      </p>
      <div className="mt-8 rounded-lg border border-border bg-surface p-6">
        <AuditForm />
      </div>
    </main>
  );
}
