import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "../vitest.config.mts";

// `npm run eval` (spec 19): runs eval/run.eval.ts only, never part of `npm test` or CI.
// Reuses the main config's path aliases but replaces its test file list (mergeConfig would
// add to it and run every test too).
export default defineConfig({
  root: path.resolve(import.meta.dirname, ".."),
  resolve: base.resolve,
  test: { environment: "node", include: ["eval/**/*.eval.ts"], testTimeout: 600_000 },
});
