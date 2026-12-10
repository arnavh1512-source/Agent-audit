import type { Metadata } from "next";

/** The public URL of this deployment, used for canonicals, the sitemap and the bot info link. */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (explicit) return explicit;
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

export const SITE_NAME = "Agent Audit";

/** Serialise JSON-LD safely for a <script> tag: "<" can't close the script early. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * Complete metadata for a public page. Next.js REPLACES (doesn't merge) a parent's
 * openGraph when a page sets its own, so every page must list its image explicitly.
 * Found by auditing this site with itself (AI-MISTAKES #15).
 */
export function pageMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: SITE_NAME, type: "website", images: ["/opengraph-image"] },
    twitter: { card: "summary_large_image", title, description, images: ["/opengraph-image"] },
  };
}
