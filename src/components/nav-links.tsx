"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/audit", short: "Audit", long: " a site" },
  { href: "/design-check", short: "Design check", long: "" },
];

/** Main navigation with the current page marked (aria-current + a highlighter underline). */
export function NavLinks() {
  return <Links path={usePathname()} />;
}

/**
 * The same links with no page marked. Used as the <Suspense> fallback: reading the URL
 * (usePathname) on dynamic routes like /report/[id] must stream in after prerendering.
 */
export function NavLinksFallback() {
  return <Links path={null} />;
}

function Links({ path }: { path: string | null }) {
  return (
    <>
      {LINKS.map((l) => {
        const current = path === l.href;
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={current ? "page" : undefined}
            className={`rounded-md px-2 py-1.5 hover:bg-surface-muted hover:text-foreground sm:px-3 ${
              current ? "font-medium text-foreground underline decoration-highlight decoration-[3px] underline-offset-[6px]" : "text-muted-foreground"
            }`}
          >
            {l.short}
            {l.long && <span className="hidden sm:inline">{l.long}</span>}
          </Link>
        );
      })}
    </>
  );
}
