import Link from "next/link";

// Placeholder home page. The real landing page is milestone 10 (specs/10-landing-seo.md).
export default function Home() {
  return (
    <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">Agent Audit</h1>
      <p className="text-lg text-muted-foreground">
        Audits websites for the mistakes AI coding agents commonly make. Under construction.
      </p>
      <Link href="/audit" className="w-fit rounded-md bg-primary px-5 py-2.5 font-semibold text-primary-foreground">
        Audit a website
      </Link>
      <div className="rounded-lg border border-border bg-surface p-4">
        <p className="text-sm">
          <span className="font-medium text-critical">Critical</span> ·{" "}
          <span className="font-medium text-warning">Warning</span> ·{" "}
          <span className="font-medium text-info">Info</span>
        </p>
      </div>
    </main>
  );
}
