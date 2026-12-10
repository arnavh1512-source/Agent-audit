import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { RENDER_SCRIPT } from "./script";
import { RenderUnavailableError, type Renderer } from "./types";

const run = promisify(execFile);

/**
 * Runs the render script as a child process on this machine (tests and local development
 * only, never in production: production renders in an isolated Vercel Sandbox). The script
 * lives inside the project so `playwright-core` and `robots-parser` resolve from node_modules.
 */
export const localRenderer: Renderer = async (input) => {
  const base = path.join(process.cwd(), "node_modules/.cache/agent-audit-render");
  await mkdir(base, { recursive: true });
  const dir = await mkdtemp(path.join(base, "run-"));
  try {
    const script = path.join(dir, "render.mjs");
    await writeFile(script, RENDER_SCRIPT);
    await writeFile(path.join(dir, "in.json"), JSON.stringify(input));
    await run(process.execPath, [script, path.join(dir, "in.json"), path.join(dir, "out.json")], { timeout: input.timeBudgetMs + 30_000 });
    return JSON.parse(await readFile(path.join(dir, "out.json"), "utf8"));
  } catch (err) {
    throw new RenderUnavailableError(`local rendering failed: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};
