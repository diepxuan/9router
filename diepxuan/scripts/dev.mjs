#!/usr/bin/env node
// DiepXuan fork — overlay dev server entry point.
//
// Injects the overlay into this repo, runs `npm run dev`, and restores the repo
// when the dev server exits (normal exit or Ctrl+C). Git state is clean again
// once you stop it — the same inject/restore pair as build.mjs --inplace.
//
// Usage: node diepxuan/scripts/dev.mjs [--port 3000]

import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}

const port = arg("--port", process.env.PORT || "3000");

async function main() {
  const { runInPlace } = await import("./overlay-run.mjs");
  const status = runInPlace("npm", ["run", "dev", "--", "--port", String(port)]);
  process.exit(status);
}

main().catch((err) => {
  console.error(`[dev] FAILED: ${err.message}`);
  process.exit(1);
});
