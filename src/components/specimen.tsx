/**
 * The hero's specimen: the <head> of a page an AI agent shipped, marked up the way
 * Agent Audit sees it. Faulty lines get the highlighter; notes sit in the margin.
 * Static and illustrative: the faults match real checks Agent Audit runs.
 */
type Line = { code: string; note?: { text: string; severity: "Critical" | "Warning" | "Info" } };

const LINES: Line[] = [
  { code: "<head>" },
  { code: '  <title>Home | Bright Smile</title>', note: { text: "Same title on 3 pages", severity: "Warning" } },
  { code: '  <meta name="robots" content="noindex">', note: { text: "Left on from staging: Google won't list this page", severity: "Critical" } },
  { code: '  <link rel="canonical" href="/services">', note: { text: "Points to a different page", severity: "Info" } },
  { code: '  <meta property="og:title" content="Home">' },
  { code: "</head>" },
  { code: "<body>" },
  { code: '  <img src="/team.jpg">', note: { text: "No alt text", severity: "Warning" } },
  { code: '  <a href="/book-online">Book now</a>', note: { text: "Links to a page that doesn't exist (404)", severity: "Critical" } },
];

const severityClass = { Critical: "text-critical", Warning: "text-warning", Info: "text-info" } as const;

export function Specimen() {
  let markIndex = 0;
  return (
    <figure className="rounded-lg border border-border bg-surface shadow-paper">
      <figcaption className="border-b border-border px-4 py-2.5 text-sm text-muted-foreground">
        index.html, as an agent shipped it
      </figcaption>
      <ol className="py-3 font-mono text-[0.8rem] leading-6">
        {LINES.map((line, i) => {
          const i2 = line.note ? markIndex++ : 0;
          return (
            <li key={i} className="grid grid-cols-[2rem_1fr] gap-x-2 px-2 xl:grid-cols-[2rem_minmax(0,1fr)_12.5rem]">
              <span aria-hidden="true" className="select-none text-right text-muted-foreground tabular-nums">
                {i + 1}
              </span>
              <code className="overflow-x-auto whitespace-pre">
                {line.note ? (
                  <span className="mark mark-draw px-0.5" style={{ ["--i" as string]: i2 }}>
                    {line.code}
                  </span>
                ) : (
                  line.code
                )}
              </code>
              {line.note && (
                <span className="col-start-2 pb-1.5 font-sans text-[0.8rem] leading-5 xl:col-start-3 xl:pb-0 xl:pl-2 xl:leading-6">
                  <span className={`font-semibold ${severityClass[line.note.severity]}`}>{line.note.severity}:</span> {line.note.text}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
