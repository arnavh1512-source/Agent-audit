import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
      <h1 className="font-display text-4xl font-bold tracking-[-0.02em] sm:text-5xl">Page not found</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        This page doesn&apos;t exist, or it was a report that has expired (reports are kept for 30 days).
      </p>
      <Link href="/audit" className="mt-6 inline-block rounded-md bg-primary px-5 py-2.5 font-semibold text-primary-foreground">
        Run a new audit
      </Link>
    </main>
  );
}
