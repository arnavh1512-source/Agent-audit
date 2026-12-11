import Link from "next/link";
import { Suspense } from "react";
import { NavLinks, NavLinksFallback } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="whitespace-nowrap font-display text-xl font-bold tracking-[-0.01em] text-foreground">
          Agent Audit
        </Link>
        <nav aria-label="Main" className="flex items-center gap-0.5 whitespace-nowrap text-sm sm:gap-1">
          <Suspense fallback={<NavLinksFallback />}>
            <NavLinks />
          </Suspense>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-6 py-10 text-sm sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className="font-display text-lg font-bold">Agent Audit</p>
          <p className="mt-2 max-w-xs text-muted-foreground">
            Finds the mistakes AI coding agents leave on websites. A portfolio project by Arnav. Reports expire after 30 days.
          </p>
        </div>
        <nav aria-label="Product">
          <p className="font-semibold">Product</p>
          <ul className="mt-2 space-y-1.5 text-muted-foreground">
            <li><Link href="/audit" className="hover:text-foreground">Audit a site</Link></li>
            <li><Link href="/design-check" className="hover:text-foreground">Design check</Link></li>
            <li><Link href="/watch" className="hover:text-foreground">Watched sites</Link></li>
            <li><Link href="/bot" className="hover:text-foreground">About our crawler</Link></li>
          </ul>
        </nav>
        <nav aria-label="Project">
          <p className="font-semibold">Project</p>
          <ul className="mt-2 space-y-1.5 text-muted-foreground">
            <li><a href="https://github.com/arnavh1512-source/Agent-audit" className="hover:text-foreground">Source on GitHub</a></li>
            <li><a href="https://github.com/arnavh1512-source/Agent-audit/blob/main/SECURITY.md" className="hover:text-foreground">Security notes</a></li>
            <li><a href="https://github.com/arnavh1512-source/Agent-audit/blob/main/AI-MISTAKES.md" className="hover:text-foreground">What the agents got wrong</a></li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
