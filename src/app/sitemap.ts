import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return ["/", "/audit", "/design-check", "/bot"].map((path) => ({ url: `${base}${path}` }));
}
