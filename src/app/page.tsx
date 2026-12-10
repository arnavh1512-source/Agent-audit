import type { Metadata } from "next";
import Link from "next/link";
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
  { title: "Accessibility basics", items: ["Images with no alt attribute", "Alt text that's just a filename", "Meta refresh redirects"] },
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

      <section className="mx-auto w-full max-w-5xl px-6 pb-16 pt-20">
        <h1 className="max-w-3xl text-balance text-4xl font-semibold tracking-tight sm:text-5xl">
          Find the mistakes your AI coding agent left on your website.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
          Agents ship fast and miss the boring parts: duplicate titles, a forgotten noindex, canonicals that point in circles, links to pages that were
          never built. Agent Audit crawls your site, finds them, and gives you a prompt that makes Claude Code fix each one.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/audit" className="rounded-md bg-primary px-6 py-3 text-center text-base font-semibold text-primary-foreground hover:opacity-90">
            Audit a website
          </Link>
          <Link href="/design-check" className="rounded-md border border-border bg-surface px-6 py-3 text-center text-base font-medium hover:bg-surface-muted">
            Check your colours
          </Link>
        </div>
      </section>

      <section aria-labelledby="checks" className="border-t border-border bg-surface">
        <div className="mx-auto w-full max-w-5xl px-6 py-16">
          <h2 id="checks" className="text-2xl font-semibold tracking-tight">What it checks</h2>
          <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {CHECKS.map((group) => (
              <div key={group.title}>
                <h3 className="font-semibold">{group.title}</h3>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="how" className="border-t border-border">
        <div className="mx-auto grid w-full max-w-5xl gap-10 px-6 py-16 lg:grid-cols-2">
          <div>
            <h2 id="how" className="text-2xl font-semibold tracking-tight">How it works</h2>
            <ol className="mt-6 space-y-5">
              <li>
                <p className="font-semibold">1. Crawl, politely</p>
                <p className="text-muted-foreground">Up to 30 pages of your site, three at a time, obeying robots.txt and identifying itself as AgentAuditBot.</p>
              </li>
              <li>
                <p className="font-semibold">2. Check</p>
                <p className="text-muted-foreground">Every page, and the site as a whole, against the rules above. Each problem comes with a plain explanation of why it matters.</p>
              </li>
              <li>
                <p className="font-semibold">3. Fix with one paste</p>
                <p className="text-muted-foreground">Each problem type has a prompt naming the exact pages and values, ready for Claude Code. The report has its own link to share.</p>
              </li>
            </ol>
          </div>
          <div>
            <p className="text-sm font-medium text-muted-foreground">An example fix prompt</p>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg border border-border bg-surface p-4 font-mono text-sm">{EXAMPLE_PROMPT}</pre>
          </div>
        </div>
      </section>

      <section aria-labelledby="safe" className="border-t border-border bg-surface">
        <div className="mx-auto grid w-full max-w-5xl gap-10 px-6 py-16 lg:grid-cols-2">
          <div>
            <h2 id="safe" className="text-2xl font-semibold tracking-tight">Built to be safe to point at the internet</h2>
            <p className="mt-4 text-muted-foreground">
              A tool that fetches any URL you type can be tricked into fetching private ones. Agent Audit only fetches public http(s) addresses on
              standard ports, checks every DNS answer and every redirect, pins the address it checked, caps time and size, and limits each
              visitor to five audits an hour.
            </p>
            <a href="https://github.com/arnavh1512-source/ai-crawler-/blob/main/SECURITY.md" className="mt-4 inline-block font-medium text-primary underline underline-offset-4">
              Read the security notes
            </a>
          </div>
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Honest limits</h2>
            <ul className="mt-4 list-disc space-y-1 pl-6 text-muted-foreground">
              <li>It reads the HTML your server sends. Sites that build their pages in the browser with JavaScript will look mostly empty.</li>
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
