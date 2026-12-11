/**
 * Spec 26: the sites re-audited every week and shown on /watch. Arnav's own live sites
 * (docs/real-site-audits.md) and Agent Audit itself. Each URL is the start page exactly as
 * reports store it (final URL, with the trailing slash), so their history can be looked up.
 */
export const WATCHED_SITES: { name: string; url: string }[] = [
  { name: "Agent Audit", url: "https://ai-crawler-seven.vercel.app/" },
  { name: "AdjudoAI", url: "https://adjudoai-five.vercel.app/" },
  { name: "Bib Finder", url: "https://bib-finder.vercel.app/" },
  { name: "Scram", url: "https://scram-kappa.vercel.app/" },
  { name: "Smash Board", url: "https://smash-board.vercel.app/" },
  { name: "Second Skool", url: "https://tution-management-taupe.vercel.app/" },
];
