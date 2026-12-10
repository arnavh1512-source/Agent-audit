import "server-only";
import { RENDER_SCRIPT } from "./script";
import { RenderUnavailableError, type RenderOutput, type Renderer } from "./types";

/**
 * Production renderer (spec 22, option B): the browser runs in an isolated Vercel Sandbox,
 * a throwaway micro-VM with none of our secrets, whose network policy allows ONLY the
 * audited site's host. A persistent "base" sandbox holds the installed browser; each
 * audit forks it, renders, and is deleted.
 *
 * Authentication is Vercel OIDC (automatic on Vercel). Any failure, including Hobby's
 * paused quota, becomes RenderUnavailableError and the audit falls back to HTML-only.
 */

const BASE = "agent-audit-renderer-base";
const DIR = "/vercel/sandbox";
const BROWSERS = `${DIR}/browsers`;
// Pinned to the versions this repo tests with locally.
const INSTALL = `#!/bin/bash
set -euo pipefail
export PLAYWRIGHT_BROWSERS_PATH=${BROWSERS}
cd ${DIR}
npm init -y >/dev/null
npm install --no-audit --no-fund playwright-core@1.63.0 robots-parser@3.1.2
npx playwright-core install --with-deps chromium
chmod -R a+rwX ${DIR}
touch ${DIR}/.ready
`;

// Private, loopback, link-local and reserved ranges: denied even if a DNS answer points there.
const PRIVATE_SUBNETS = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "169.254.0.0/16", "100.64.0.0/10", "0.0.0.0/8", "fc00::/7", "fe80::/10", "::1/128"];

type SandboxModule = typeof import("@vercel/sandbox");

const isNotFound = (err: unknown) => typeof err === "object" && err !== null && "response" in err && (err as { response?: Response }).response?.status === 404;

/** Makes sure the base sandbox with the browser exists and is ready, or explains why not. */
async function ensureBase({ Sandbox }: SandboxModule): Promise<void> {
  let base;
  try {
    base = await Sandbox.get({ name: BASE });
  } catch (err) {
    if (!isNotFound(err)) throw err;
    // First use: create the base and install the browser in the background (a few minutes).
    const created = await Sandbox.create({
      name: BASE,
      persistent: true,
      timeout: 30 * 60_000,
      resources: { vcpus: 2 },
      networkPolicy: "allow-all", // needed to download the browser; renders never use this policy
      keepLastSnapshots: { count: 1 },
      tags: { role: "renderer-base" },
    });
    await created.writeFiles([{ path: `${DIR}/install.sh`, content: Buffer.from(INSTALL), mode: 0o755 }]);
    await created.runCommand({ cmd: "bash", args: [`${DIR}/install.sh`], sudo: true, detached: true });
    throw new RenderUnavailableError("browser rendering is being set up for the first time; try again in a few minutes");
  }
  if (base.tags?.ready === "1") return;
  if (base.status === "running") {
    const done = await base.fs.stat(`${DIR}/.ready`).then(
      () => true,
      () => false,
    );
    if (!done) throw new RenderUnavailableError("browser rendering is still being set up; try again in a few minutes");
    await base.stop(); // snapshots the installed browser
    await base.update({ tags: { role: "renderer-base", ready: "1" } });
    return;
  }
  if (base.status === "stopping" || base.status === "snapshotting" || base.status === "pending")
    throw new RenderUnavailableError("browser rendering is finishing its setup; try again in a minute");
  // Stopped without finishing the install: start the setup again.
  await base.delete().catch(() => {});
  throw new RenderUnavailableError("browser rendering setup is restarting; try again in a few minutes");
}

export const sandboxRenderer: Renderer = async (input) => {
  let sdk: SandboxModule;
  try {
    sdk = await import("@vercel/sandbox");
    await ensureBase(sdk);
  } catch (err) {
    if (err instanceof RenderUnavailableError) throw err;
    console.error("sandbox setup failed", err);
    throw new RenderUnavailableError("browser rendering isn't available right now");
  }

  const host = new URL(input.startUrl).hostname.toLowerCase().replace(/^www\./, "");
  let sbx;
  try {
    sbx = await sdk.Sandbox.fork({
      sourceSandbox: BASE,
      persistent: false,
      timeout: 3 * 60_000,
      resources: { vcpus: 2 },
      env: {}, // no environment variables, no credentials
      tags: { role: "renderer" },
      networkPolicy: { allow: [host, `www.${host}`], subnets: { deny: PRIVATE_SUBNETS } },
    });
  } catch (err) {
    console.error("sandbox fork failed", err);
    // A stale or expired base: rebuild it on a later audit.
    if (isNotFound(err)) await sdk.Sandbox.get({ name: BASE }).then((b) => b.delete()).catch(() => {});
    throw new RenderUnavailableError("browser rendering isn't available right now (the daily allowance may be used up)");
  }

  try {
    await sbx.writeFiles([
      { path: `${DIR}/render.mjs`, content: Buffer.from(RENDER_SCRIPT) },
      { path: `${DIR}/in.json`, content: Buffer.from(JSON.stringify(input)) },
    ]);
    const cmd = await sbx.runCommand({
      cmd: "node",
      args: ["render.mjs", "in.json", "out.json"],
      cwd: DIR,
      env: { PLAYWRIGHT_BROWSERS_PATH: BROWSERS },
      signal: AbortSignal.timeout(input.timeBudgetMs + 30_000),
    });
    if (cmd.exitCode !== 0) {
      console.error("render script failed", (await cmd.stderr()).slice(0, 2000));
      throw new RenderUnavailableError("the browser couldn't render this site");
    }
    const out = await sbx.readFileToBuffer({ path: `${DIR}/out.json` });
    if (!out) throw new RenderUnavailableError("the browser produced no result");
    return JSON.parse(out.toString("utf8")) as RenderOutput;
  } catch (err) {
    if (err instanceof RenderUnavailableError) throw err;
    console.error("sandbox render failed", err);
    throw new RenderUnavailableError("browser rendering failed for this site");
  } finally {
    await sbx.stop().catch(() => {});
    await sbx.delete().catch(() => {});
  }
};
