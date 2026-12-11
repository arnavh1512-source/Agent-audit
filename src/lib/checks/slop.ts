import type { Issue, PageData } from "./types";

/**
 * Spec 24: AI slop checks. Pure functions over PageData["slop"], which parse.ts fills.
 *
 * The rules come from Arnav's starred repos and are re-implemented here (no code copied):
 * - blader/humanizer (MIT), built on Wikipedia's "Signs of AI writing": chat leftovers (§22–23),
 *   overused AI words (§12) and sales language (§16).
 * - pbakaus/impeccable (Apache-2.0): the Tailwind purple gradient rule and gradient text;
 *   purple = hue 250°–320°.
 * - heydamir/unslop (CC BY 4.0) and Nutlope/hallmark (MIT): purple-blue/violet-pink gradients,
 *   gradient text, emoji used as icons or label decoration.
 */

type Rule = { re: RegExp };
const rule = (source: string, flags = "giu"): Rule => ({ re: new RegExp(source, flags) });
// Word boundary that also works next to non-ASCII letters.
const B = "(?<![\\p{L}\\p{N}_])";
const E = "(?![\\p{L}\\p{N}_])";

/** Things an AI assistant says to its user, never to a site visitor (humanizer §22–23). */
const CHAT: Rule[] = [
  rule(`${B}as an ai language model${E}`),
  rule(`${B}as an ai developed by${E}`),
  rule(`${B}i hope this helps${E}`),
  rule(`${B}great question!`),
  rule(`${B}you're absolutely right${E}`),
  rule(`${B}certainly! here${E}`),
  rule(`${B}sure! here${E}`),
  rule(`${B}would you like me to${E}`),
  rule(`${B}should i continue\\?`),
  rule(`${B}here's a revised version${E}`),
  rule(`${B}as of my last (?:training |knowledge )?update${E}`),
  rule(`${B}my knowledge cut-?off${E}`),
  rule(`${B}regenerate response${E}`),
];

/** Template filler and fake contact details. TODO/FIXME only in capitals with a colon. */
const PLACEHOLDER: Rule[] = [
  rule(`${B}lorem ipsum${E}`),
  rule(`\\[(?:your|insert|enter|add|company|client|business|placeholder|name)${E}[^\\]\\n]{0,40}\\]`),
  rule(`${B}[\\w.+-]+@example\\.(?:com|org|net)${E}`),
  rule(`${B}(?:john|jane)\\.?doe@[\\w.-]+`),
  rule(`${B}123[-. ]456[-. ]7890${E}`),
  rule(`\\(555\\)\\s?555[-. ]\\d{4}${E}`),
  rule(`${B}TODO:`, "gu"),
  rule(`${B}FIXME:`, "gu"),
];

/**
 * AI-sounding marketing and filler (humanizer §12 strongest words, §16 sales language, and
 * common AI marketing lines). Plain words real copy needs ("key", "crucial") are left out.
 */
const BUZZWORDS: Rule[] = [
  rule(`${B}unlock the power${E}`),
  rule(`${B}harness the power${E}`),
  rule(`${B}seamless\\p{L}*`),
  rule(`${B}elevate your${E}`),
  rule(`${B}in today's fast[- ]paced world${E}`),
  rule(`${B}game[- ]changer\\p{L}*`),
  rule(`${B}revolutioni[sz]\\p{L}*`),
  rule(`${B}cutting[- ]edge${E}`),
  rule(`${B}to the next level${E}`),
  rule(`${B}supercharg\\p{L}*`),
  rule(`${B}unleash\\p{L}*`),
  rule(`${B}delv(?:e|es|ed|ing)${E}`),
  rule(`${B}tapestry${E}`),
  rule(`${B}testament to${E}`),
  rule(`${B}meticulous\\p{L}*`),
  rule(`${B}intricat\\p{L}*`),
  rule(`${B}interplay${E}`),
  rule(`${B}pivotal${E}`),
  rule(`${B}garner\\p{L}*`),
  rule(`${B}showcas\\p{L}*`),
  rule(`${B}vibrant${E}`),
  rule(`${B}bolster\\p{L}*`),
  rule(`${B}underscor(?:e|es|ed|ing)${E}`),
  rule(`${B}nestled${E}`),
  rule(`${B}in the heart of${E}`),
  rule(`${B}groundbreaking${E}`),
  rule(`${B}breathtaking${E}`),
  rule(`${B}renowned${E}`),
  rule(`${B}diverse array${E}`),
  rule(`${B}exemplif\\p{L}*`),
];
export const BUZZWORD_THRESHOLD = 5;
export const EMOJI_THRESHOLD = 3;

type Hit = { text: string; count: number; first: number };

/** Every rule that matches, with the first matched text as written on the page, in page order. */
function findAll(text: string, rules: Rule[]): Hit[] {
  const hits: Hit[] = [];
  for (const { re } of rules) {
    const matches = [...text.matchAll(re)];
    if (matches.length) hits.push({ text: matches[0][0], count: matches.length, first: matches[0].index ?? 0 });
  }
  return hits.sort((a, b) => a.first - b.first);
}
const list = (hits: Hit[]) => hits.map((h) => `"${h.text}" (${h.count})`).join(", ");

// ---- Gradients ----

const PURPLE_STOP = /(?:^|:)from-(?:purple|violet|indigo)-\d+(?:\/\d+)?$/; // impeccable TW_FROM_PURPLE
const PURPLE_TO = /(?:^|:)to-(?:purple|violet|indigo|blue|cyan|pink|fuchsia)-\d+(?:\/\d+)?$/; // impeccable TW_TO_PURPLE
const GRADIENT_BG = /(?:^|:)bg-(?:gradient|linear)-to-/;
const STOP = /(?:^|:)(?:from|via|to)-/;

function classFinding(classes: string): string | null {
  const tokens = classes.split(/\s+/).filter(Boolean);
  if (tokens.some((t) => /(?:^|:)bg-clip-text$/.test(t)) && tokens.some((t) => GRADIENT_BG.test(t))) {
    return `gradient text (${tokens.filter((t) => /bg-clip-text$/.test(t) || GRADIENT_BG.test(t) || STOP.test(t)).join(" ")})`;
  }
  const from = tokens.find((t) => PURPLE_STOP.test(t));
  const to = tokens.find((t) => PURPLE_TO.test(t));
  return from && to ? `purple gradient (${tokens.filter((t) => STOP.test(t)).join(" ")})` : null;
}

const NAMED: Record<string, string> = {
  purple: "#800080", violet: "#ee82ee", indigo: "#4b0082", fuchsia: "#ff00ff", magenta: "#ff00ff",
  blueviolet: "#8a2be2", mediumpurple: "#9370db", darkviolet: "#9400d3", rebeccapurple: "#663399", darkorchid: "#9932cc",
  blue: "#0000ff", royalblue: "#4169e1", dodgerblue: "#1e90ff", deepskyblue: "#00bfff", skyblue: "#87ceeb", cyan: "#00ffff", aqua: "#00ffff",
  pink: "#ffc0cb", hotpink: "#ff69b4", deeppink: "#ff1493",
};

type Hsl = { h: number; s: number; l: number; key: string };
function rgbToHsl(r: number, g: number, b: number): Hsl {
  const [R, G, Bl] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, Bl);
  const min = Math.min(R, G, Bl);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === R) h = ((G - Bl) / d) % 6;
    else if (max === G) h = (Bl - R) / d + 2;
    else h = (R - G) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h, s, l, key: `${r},${g},${b}` };
}

/** Colours in a gradient's arguments: hex, rgb()/rgba(), hsl()/hsla() and a few named colours. */
function colours(args: string): Hsl[] {
  const out: Hsl[] = [];
  const re = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)[^)]*\)|hsla?\(\s*(\d+(?:\.\d+)?)(?:deg)?[\s,]+(\d+(?:\.\d+)?)%[\s,]+(\d+(?:\.\d+)?)%[^)]*\)|\b([a-z]+)\b/gi;
  for (const m of args.matchAll(re)) {
    if (m[1]) {
      let hex = m[1];
      if (hex.length <= 4) hex = [...hex.slice(0, 3)].map((c) => c + c).join("");
      out.push(rgbToHsl(parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)));
    } else if (m[2]) {
      out.push(rgbToHsl(+m[2], +m[3], +m[4]));
    } else if (m[5]) {
      out.push({ h: +m[5] % 360, s: +m[6] / 100, l: +m[7] / 100, key: `hsl${m[5]},${m[6]},${m[7]}` });
    } else if (m[8] && NAMED[m[8].toLowerCase()]) {
      out.push(...colours(NAMED[m[8].toLowerCase()]));
    }
  }
  return out;
}

const chromatic = (c: Hsl) => c.s >= 0.25 && c.l > 0.1 && c.l < 0.95;
const isPurple = (c: Hsl) => chromatic(c) && c.h >= 250 && c.h <= 320;
const isBlueOrPink = (c: Hsl) => chromatic(c) && ((c.h >= 180 && c.h < 250) || (c.h > 320 && c.h <= 350));

/** Each gradient(...) call in a CSS snippet, with balanced parentheses. */
function gradientCalls(css: string): string[] {
  const calls: string[] = [];
  const re = /(?:repeating-)?(?:linear|radial|conic)-gradient\(/gi;
  for (const m of css.matchAll(re)) {
    let depth = 0;
    let end = -1;
    for (let i = (m.index ?? 0) + m[0].length - 1; i < css.length; i++) {
      if (css[i] === "(") depth++;
      else if (css[i] === ")" && --depth === 0) {
        end = i;
        break;
      }
    }
    if (end > 0) calls.push(css.slice(m.index, end + 1));
  }
  return calls;
}

const short = (s: string, max = 120) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

function cssFindings(css: string): string[] {
  const calls = gradientCalls(css);
  if (calls.length === 0) return [];
  if (/background-clip\s*:\s*text/i.test(css)) return [`gradient text in CSS (${short(calls[0])})`];
  return calls
    .filter((call) => {
      const cs = colours(call.slice(call.indexOf("(") + 1, -1));
      return cs.some((p) => isPurple(p) && cs.some((o) => o.key !== p.key && (isPurple(o) || isBlueOrPink(o))));
    })
    .map((call) => `purple gradient in CSS (${short(call)})`);
}

/** The AI slop issues for one page (spec 24). */
export function slopIssues(page: PageData): Issue[] {
  const issues: Issue[] = [];
  const add = (id: string, severity: Issue["severity"], detail: string) => issues.push({ id, severity, url: page.url, detail });
  const { text, classLists, css, emojiLabels } = page.slop;

  const chat = findAll(text, CHAT);
  if (chat.length) add("ai-chat-leftover", "warning", `Found ${chat.length} AI chat phrase${chat.length > 1 ? "s" : ""}: ${list(chat)}`);

  const filler = findAll(text, PLACEHOLDER);
  if (filler.length) add("placeholder-text", "warning", `Found ${filler.length} kind${filler.length > 1 ? "s" : ""} of placeholder text: ${list(filler)}`);

  const buzz = findAll(text, BUZZWORDS);
  if (buzz.length >= BUZZWORD_THRESHOLD) add("ai-buzzword-copy", "info", `Found ${buzz.length} different AI-sounding phrases: ${list(buzz)}`);

  const gradients = [...new Set([...classLists.map(classFinding), ...css.flatMap(cssFindings)].filter((f): f is string => f !== null))];
  if (gradients.length) add("ai-gradient-cliche", "info", `Found ${gradients.length} AI-style gradient${gradients.length > 1 ? "s" : ""}: ${gradients.join("; ")}`);

  if (emojiLabels.length >= EMOJI_THRESHOLD)
    add("emoji-icons", "info", `Found ${emojiLabels.length} labels that start with an emoji: ${emojiLabels.map((l) => `"${l}"`).join(", ")}`);

  return issues;
}
