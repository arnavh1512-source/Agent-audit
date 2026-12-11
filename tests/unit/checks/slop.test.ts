import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsePage } from "@/lib/checks/parse";
import { runPageChecks } from "@/lib/checks/page";

const fixture = (name: string) => readFileSync(path.resolve(__dirname, "../../fixtures/pages", name), "utf8");
const ctx = { isHomepage: false, xRobotsTag: "" };
const SLOP = new Set(["ai-chat-leftover", "placeholder-text", "ai-buzzword-copy", "ai-gradient-cliche", "emoji-icons"]);
const slop = (html: string) => runPageChecks(parsePage(html, "https://page.test/"), ctx).filter((i) => SLOP.has(i.id));
const body = (inner: string, head = "") => `<!doctype html><html lang="en"><head>${head}</head><body>${inner}</body></html>`;
const ids = (inner: string, head = "") => slop(body(inner, head)).map((i) => i.id);

describe("AI slop checks (spec 24)", () => {
  // Proves (T1): every detector fires on a page full of slop, nothing else fires, and each
  // detail lists everything that was found, with counts (spec 21: no cut-off lists).
  it("slop.html produces exactly the expected issues", () => {
    const issues = runPageChecks(parsePage(fixture("slop.html"), "https://slop.test/"), { isHomepage: true, xRobotsTag: "" });
    expect(issues.map((i) => [i.id, i.severity, i.detail])).toEqual([
      ["ai-chat-leftover", "warning", 'Found 2 AI chat phrases: "Certainly! Here" (1), "I hope this helps" (1)'],
      ["placeholder-text", "warning", 'Found 4 kinds of placeholder text: "[Your Phone Number]" (1), "jane@example.com" (1), "Lorem ipsum" (2), "TODO:" (1)'],
      ["ai-buzzword-copy", "info", 'Found 6 different AI-sounding phrases: "Unlock the power" (1), "seamless" (1), "cutting-edge" (1), "elevate your" (1), "In today\'s fast-paced world" (1), "game-changer" (1)'],
      ["ai-gradient-cliche", "info", "Found 3 AI-style gradients: gradient text (bg-clip-text bg-gradient-to-r from-sky-400 to-emerald-400); purple gradient (from-purple-600 to-blue-500); purple gradient in CSS (linear-gradient(135deg, #7c3aed, #3b82f6))"],
      ["emoji-icons", "info", 'Found 3 labels that start with an emoji: "🏠 Home", "📅 Book", "✨ Why choose us"'],
    ]);
  });

  // Proves (T2): a normal page, and the existing clean fixture, produce no slop issues.
  it("clean pages have no slop", () => {
    expect(slop(fixture("clean.html"))).toEqual([]);
    expect(ids("<h1>Family dentist in Ahmedabad</h1><p>Check-ups from ₹500. Open 9 to 6, Monday to Saturday. Email hello@brightsmile.in.</p>")).toEqual([]);
  });

  // Proves (T3): quoting or teaching about AI text isn't punished: code, pre, blockquote, q,
  // scripts and styles are skipped. Breaking the blockquote skip turns this red (PR).
  it("ignores quoted and code text", () => {
    const quoted = [
      "<blockquote>As an AI language model, I can't do that.</blockquote>",
      "<p>The bot said <q>I hope this helps</q> again.</p>",
      "<pre>lorem ipsum</pre><code>[Your Name]</code><kbd>TODO: x</kbd>",
      "<script>const s = 'Certainly! Here is your code';</script>",
      "<noscript>Lorem ipsum</noscript><template><p>As an AI language model</p></template>",
    ].join("");
    expect(ids(quoted, "<style>/* lorem ipsum */</style>")).toEqual([]);
  });

  // Proves (T4): the buzzword threshold is exactly 5 different phrases; repeats don't count twice.
  it("needs 5 different buzzwords", () => {
    const four = "<p>Unlock the power. Seamless. Cutting-edge. Game-changer. Seamless seamless seamless.</p>";
    expect(ids(four)).toEqual([]);
    expect(ids(four.replace("</p>", " Supercharge it.</p>"))).toEqual(["ai-buzzword-copy"]);
  });

  // Proves (T5): whole-word matching. Near words and real contact details aren't flagged.
  it("matches whole words only", () => {
    const html = "<p>Take the elevator. Elevated floors. Our groundwork is solid. Email hello@arnav.dev or call +91 98765 43210. Lorem is a name. Todo list app.</p>";
    expect(ids(html)).toEqual([]);
    expect(slop(body("<p>Seamlessly done. Revolutionized. Delving deep. Unleashed. Supercharged.</p>"))[0]?.detail).toBe(
      'Found 5 different AI-sounding phrases: "Seamlessly" (1), "Revolutionized" (1), "Delving" (1), "Unleashed" (1), "Supercharged" (1)',
    );
  });

  // Proves (T6): the gradient rule matches the AI cliché, not every gradient.
  it("flags only the stock purple gradient and gradient text", () => {
    expect(ids('<div class="bg-gradient-to-r from-purple-500 to-blue-500">x</div>')).toEqual(["ai-gradient-cliche"]);
    expect(ids('<div class="bg-linear-to-r md:from-violet-500 to-pink-500/50">x</div>')).toEqual(["ai-gradient-cliche"]);
    expect(ids('<div class="bg-gradient-to-r from-emerald-500 to-teal-500">x</div>')).toEqual([]);
    expect(ids('<div class="bg-gradient-to-r from-blue-500 to-purple-500">x</div>')).toEqual([]); // impeccable: the from- stop must be purple
    expect(ids('<span class="bg-clip-text bg-gradient-to-r from-sky-400 to-emerald-400">x</span>')).toEqual(["ai-gradient-cliche"]);
    expect(ids('<span style="background: linear-gradient(#f00,#00f); -webkit-background-clip: text">x</span>')).toEqual(["ai-gradient-cliche"]);
    expect(ids('<div style="background: linear-gradient(#7c3aed, #3b82f6)">x</div>')).toEqual(["ai-gradient-cliche"]);
    expect(ids('<div style="background: radial-gradient(circle, rgb(139, 92, 246), hsl(330, 80%, 60%))">x</div>')).toEqual(["ai-gradient-cliche"]);
    expect(ids('<div style="background: linear-gradient(purple, blue)">x</div>')).toEqual(["ai-gradient-cliche"]);
    expect(ids('<div style="background: linear-gradient(#fff, #eee)">x</div>')).toEqual([]);
    expect(ids('<div style="background: linear-gradient(#7c3aed, #f59e0b)">x</div>')).toEqual([]); // purple to amber
    expect(ids('<div style="background: linear-gradient(#7c3aed, #7c3aed)">x</div>')).toEqual([]); // one colour isn't a gradient
  });

  // Proves (T7): 3 labels starting with an emoji are needed; emoji mid-text, ©, ✔ and a label
  // repeated inside its own list item don't count.
  it("counts labels that start with an emoji", () => {
    expect(ids("<h2>🚀 Fast</h2><h2>✨ Easy</h2><h2>Safe 🔒</h2><li>© 2026 Bright Smile</li><li>✔ Free check-up</li>")).toEqual([]);
    expect(ids('<ul><li><a href="/">🏠 Home</a></li><li>📥 Inbox</li></ul><button>🔥 Hot</button>')).toEqual(["emoji-icons"]);
  });
});
