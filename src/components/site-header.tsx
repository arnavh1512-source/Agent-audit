import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="whitespace-nowrap font-display text-xl font-bold tracking-[-0.01em] text-foreground">
          Agent Audit
        </Link>
        <nav aria-label="Main" className="flex items-center gap-0.5 whitespace-nowrap text-sm sm:gap-1">
          <Link href="/audit" className="rounded-md px-2 py-1.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground sm:px-3">
            Audit<span className="hidden sm:inline"> a site</span>
          </Link>
          <Link href="/design-check" className="rounded-md px-2 py-1.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground sm:px-3">
            Design check
          </Link>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-8 text-sm text-muted-foreground">
        <p>Agent Audit is a portfolio project by Arnav. Reports expire after 30 days.</p>
        <Link href="/bot" className="underline underline-offset-4 hover:text-foreground">
          About our crawler
        </Link>
      </div>
    </footer>
  );
}
