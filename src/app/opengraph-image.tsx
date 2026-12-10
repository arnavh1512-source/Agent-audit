import { ImageResponse } from "next/og";
import { OG } from "@/styles/og-palette";

export const alt = "Agent Audit: find the mistakes AI coding agents leave on websites";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: OG.background, color: OG.foreground }}>
        <div style={{ fontSize: 36, fontWeight: 700, color: OG.primary }}>Agent Audit</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 76, fontWeight: 700, lineHeight: 1.05 }}><span>Your agent shipped it.</span><span style={{ background: OG.highlight, alignSelf: "flex-start", padding: "0 12px" }}>Now check its work.</span></div>
          <div style={{ fontSize: 32, color: OG.muted }}>SEO, canonicals, redirects, broken links, alt text and design tokens, with a fix prompt for each.</div>
        </div>
        <div style={{ display: "flex", gap: 16, fontSize: 28 }}>
          <span style={{ color: OG.critical }}>Critical</span>
          <span style={{ color: OG.warning }}>Warning</span>
          <span style={{ color: OG.info }}>Info</span>
        </div>
      </div>
    ),
    size,
  );
}
