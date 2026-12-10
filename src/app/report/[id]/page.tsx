import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportSkeleton, ReportView } from "./report-view";

// Reports are user-generated, so they're kept out of search results.
export const metadata: Metadata = {
  title: "Audit report | Agent Audit",
  description: "An Agent Audit report: SEO and HTML problems found on a website, with fix prompts.",
  robots: { index: false, follow: false },
};

export default function ReportPage({ params }: PageProps<"/report/[id]">) {
  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <Suspense fallback={<ReportSkeleton />}>
        <ReportView params={params} />
      </Suspense>
    </main>
  );
}
