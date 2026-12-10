// A sample with typical AI-agent colour mistakes, shown on the Design Check page.
// (Allowed to contain raw colours: see tests/unit/no-raw-colors.test.ts.)
export const SAMPLE = `.hero { background: #0f172a; color: white; }
.badge { border-color: rgb(34 197 94); }
<button className="bg-emerald-500 hover:bg-emerald-600 text-white">
<p className="text-slate-500 dark:text-gray-400">
<div className="bg-[#fafafa] border-zinc-200">
:root { --color-primary: oklch(0.46 0.085 195); }`;
export const EXAMPLE_CLASS = "bg-emerald-500";
