#!/usr/bin/env node
// DiepXuan fork — overlay build entry point.
//
//   isolated (default): inject into a throwaway dir and build there. The
//                       repository is never modified.
//   --inplace        : inject into this repo, run `npm run build`, then restore
//                       the repo to its git state. CI needs this because its
//                       packaging script reads .next/standalone from the root.
//
// Usage:
//   node diepxuan/scripts/build.mjs [--base <ref>] [--workdir DIR] [--keep]
//                                   [--out DIR] [--inplace]
//
// --base defaults to diepxuan/manifest.json architecture.baseRef (pinned v0.6.3).

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");
const INJECT = path.join(HERE, "inject.mjs");

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { cwd: REPO_ROOT, stdio: "inherit", ...opts });
  if (res.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (status ${res.status})`);
}

async function main() {
  const argv = process.argv.slice(2);
  const inplace = argv.includes("--inplace");
  const pass = argv.filter((a) => a !== "--inplace");

  if (!inplace) {
    run(process.execPath, [INJECT, "--build", ...pass]);
    console.log("[build] isolated overlay build complete");
    return;
  }

  // Imported lazily so isolated mode never touches git state.
  const { runInPlace } = await import("./overlay-run.mjs");
  const status = runInPlace("npm", ["run", "build"]);
  if (status !== 0) throw new Error(`npm run build failed (status ${status})`);
  console.log("[build] in-place overlay build complete (repo restored)");
}

main().catch((err) => {
  console.error(`[build] FAILED: ${err.message}`);
  process.exit(1);
});
