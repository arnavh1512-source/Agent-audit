/** Spec 22: a renderer loads pages in a real, isolated browser and returns the rendered HTML. */

export type RenderInput = {
  startUrl: string;
  maxPages: number;
  timeBudgetMs: number;
  perPageTimeoutMs: number;
  robotsTxt: string | null;
  userAgent: string;
};

export type RenderedPage = { url: string; finalUrl: string; status: number | null; html: string };
export type RenderOutput = { pages: RenderedPage[]; blocked: string[]; notRendered: string[] };

export type Renderer = (input: RenderInput) => Promise<RenderOutput>;

/** Rendering couldn't happen (warming up, quota paused, error). The audit falls back to HTML-only. */
export class RenderUnavailableError extends Error {
  constructor(public readonly reason: string) {
    super(reason);
    this.name = "RenderUnavailableError";
  }
}

export const RENDER_DEFAULTS = { maxPages: 10, timeBudgetMs: 60_000, perPageTimeoutMs: 10_000 } as const;
