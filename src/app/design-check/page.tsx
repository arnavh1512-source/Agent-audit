import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { DesignCheck } from "./design-check";
import { EXAMPLE_CLASS } from "./sample";

export const metadata: Metadata = pageMetadata({
  title: "Design Check: find hard-coded colours | Agent Audit",
  description:
    "Paste CSS or Tailwind classes and find raw hex values and default palette classes that should be semantic design tokens. Runs in your browser.",
  path: "/design-check",
});

export default function DesignCheckPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-4xl flex-1 px-6 py-16">
      <h1 className="font-display text-4xl font-bold tracking-[-0.02em] sm:text-5xl">Design Check</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
        AI agents hard-code colours: a hex value here, a <code className="font-mono">{EXAMPLE_CLASS}</code> there. Paste your CSS, Tailwind
        classes or JSX to find every raw colour, with the semantic token to use instead.
      </p>
      <div className="mt-8 rounded-lg border border-border bg-surface p-6">
        <DesignCheck />
      </div>
    </main>
  );
}
