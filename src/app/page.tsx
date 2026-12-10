import type { Metadata } from "next";
import Link from "next/link";
import { AuditForm } from "@/app/audit/audit-form";
import { Specimen } from "@/components/specimen";
import { jsonLdScript, pageMetadata, SITE_NAME, siteUrl } from "@/lib/site";

const TITLE = "Agent Audit: find the mistakes AI agents leave on sites";
const DESCRIPTION =
  "Audit your website for the SEO, canonical, redirect, link, alt text and design-token mistakes AI coding agents make, with a ready-to-paste fix prompt for each.";

export const metadata: Metadata = pageMetadata({ title: TITLE, description: DESCRIPTION, path: "/" });

const CHECKS = [
  { title: "Search basics", items: ["Missing, duplicate or overlong titles", "Missing or duplicate meta descriptions", "A noindex left on from staging", "Missing or multiple h1 headings"] },
  { title: "Canonicals and redirects", items: ["Missing, multiple or misdirected canonicals", "Canonicals that loop or point at broken pages", "Redirect chains, loops and temporary redirects", "HTTP that doesn't redirect to HTTPS"] },
  { title: "Links and site files", items: ["Internal links to pages that don't exist", "Missing sitemap.xml or robots.txt", "Pages in the sitemap that say noindex"] },
  { title: "Sharing and structured data", items: ["Missing Open Graph image, title or URL", "Broken or incomplete JSON-LD", "og:url that disagrees with the canonical"] },
  { title: "Accessibility and mobile", items: ["Images with no alt attribute", "Alt text that's just a filename", "No page language or mobile viewport tag"] },
  { title: "Design tokens", items: ["Hard-coded hex and RGB colour values", "Default palette classes instead of semantic tokens", "Checked in your browser: paste and go"] },
];

const EXAMPLE_PROMPT = `Fix this issue on my website https://yourclinic.com/: Several pages share one title.

Affected:
- https://yourclinic.com/: 3 pages share the title "Home | Bright Smile": /, /services, /contact

What to do: Give each listed page its own unique title (30–60 characters) describing that page's specific content.

When you're done: List each URL with its new title and confirm no two titles are the same.`;

export default function Home() {
  const url = siteUrl();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: SITE_NAME,
    url,
    description: DESCRIPTION,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Any (runs in the browser)",
  };

  return (
    <main id="main" className="flex-1">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />

      <section className="mx-auto grid w-full max-w-6xl gap-12 px-6 pb-20 pt-14 sm:pt-20 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)] lg:items-center lg:gap-12">
        <div>
          <h1 className="text-balance font-display text-5xl font-bold leading-[0.95] tracking-[-0.02em] sm:text-6xl lg:text-7xl">
            <span className="block">Your agent shipped it.</span> <span className="block">Now check its work.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Coding agents build fast and skip the dull parts. Agent Audit crawls your site, finds what they missed, and writes a prompt that gets
            Claude Code to fix each problem.
          </p>
          <div className="mt-8 max-w-xl">
            <AuditForm />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Hard-coding colours instead?{" "}
            <Link href="/design-check" className="font-medium text-foreground underline decoration-highlight decoration-[3px] underline-offset-4">
              Run the Design Check
            </Link>
          </p>
        </div>
        <Specimen />
      </section>

      <section aria-labelledby="checks" className="border-t border-border bg-surface">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-6 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div>
            <h2 id="checks" className="font-display text-3xl font-bold tracking-[-0.01em] sm:text-4xl">
              What it looks for
            </h2>
            <p className="mt-4 max-w-sm text-muted-foreground">
              The mistakes we kept finding in sites built with agents. Every one comes with a plain explanation and a fix prompt.
            </p>
          </div>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {CHECKS.map((group) => (
              <div key={group.title} className="border-t border-border pt-4">
                <dt className="font-semibold">{group.title}</dt>
                <dd>
                  <ul className="mt-2 space-y-1.5 text-muted-foreground">
                    {group.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section aria-labelledby="how" className="border-t border-border">
        <div className="mx-auto w-full max-w-6xl px-6 py-20">
          <h2 id="how" className="font-display text-3xl font-bold tracking-[-0.01em] sm:text-4xl">
            From URL to fixed in three steps
          </h2>
          <ol className="mt-10 grid gap-10 md:grid-cols-3">
            {[
              ["Crawl, politely", "Up to 30 pages of your site, three at a time. It obeys robots.txt and introduces itself as AgentAuditBot."],
              ["Check", "Each page, then the site as a whole: titles, canonicals, redirects, links, sitemap, sharing tags, alt text."],
              ["Fix with one paste", "Every problem type gets a prompt naming the exact pages and values. Paste it into Claude Code. Share the report link with your team."],
            ].map(([title, text], i) => (
              <li key={title} className="grid grid-cols-[auto_1fr] gap-x-4">
                <span aria-hidden="true" className="font-display text-5xl font-bold leading-none text-muted-foreground tabular-nums">
                  {i + 1}
                </span>
                <div>
                  <p className="font-semibold">{title}</p>
                  <p className="mt-1 text-muted-foreground">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <figure className="mt-14 max-w-3xl">
            <figcaption className="text-sm text-muted-foreground">What a fix prompt looks like</figcaption>
            <pre tabIndex={0} aria-label="Example fix prompt" className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg border border-border bg-surface p-5 font-mono text-sm leading-6">
              {EXAMPLE_PROMPT}
            </pre>
          </figure>
        </div>
      </section>

      <section aria-labelledby="safe" className="border-t border-border bg-surface">
        <div className="mx-auto grid w-full max-w-6xl gap-12 px-6 py-20 lg:grid-cols-2">
          <div>
            <h2 id="safe" className="font-display text-3xl font-bold tracking-[-0.01em]">
              Safe to point at the internet
            </h2>
            <p className="mt-4 max-w-prose text-muted-foreground">
              A tool that fetches any address you type can be tricked into fetching private ones. Agent Audit only visits public http(s) addresses on
              standard ports, checks every DNS answer and every redirect, connects to exactly the address it checked, caps time and size, and allows
              five audits an hour per visitor.
            </p>
            <a
              href="https://github.com/arnavh1512-source/ai-crawler-/blob/main/SECURITY.md"
              className="mt-4 inline-block font-medium underline decoration-highlight decoration-[3px] underline-offset-4"
            >
              Read the security notes
            </a>
          </div>
          <div>
            <h2 className="font-display text-3xl font-bold tracking-[-0.01em]">What it can&apos;t do</h2>
            <ul className="mt-4 max-w-prose list-disc space-y-1.5 pl-5 text-muted-foreground">
              <li>It reads the HTML your server sends. Pages built in the browser with JavaScript will look mostly empty.</li>
              <li>At most 30 pages and 150 extra link checks per audit.</li>
              <li>Length limits and the score are guidelines, not Google rules.</li>
              <li>Structured data is checked for shape, not against every schema.org type.</li>
            </ul>
          </div>
        </div>
      </section>
    </main>
  );
}
