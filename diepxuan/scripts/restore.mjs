#!/usr/bin/env node
// Restore the repository after an in-place overlay injection.
//
// Used by CI: inject ONCE (inject.mjs --inplace --json > stats.json), run every
// build that must see the fork layer (app build + CLI build), then restore here.
// Restoring between the two builds would silently ship a CLI package without
// the fork layer, because cli/scripts/build-cli.js runs `npm run build` again.
//
// Usage: node diepxuan/scripts/restore.mjs --from <stats.json> [--quiet]

import fs from "node:fs";
import path from "node:path";
import { restore } from "./overlay-run.mjs";

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

const from = arg("--from") || process.env.DIEPXUAN_INJECT_STATS || null;
const quiet = process.argv.includes("--quiet");

if (!from) {
  console.error("[restore] missing --from <stats.json>");
  process.exit(2);
}
if (!fs.existsSync(from)) {
  console.error(`[restore] stats file not found: ${from}`);
  process.exit(2);
}

const stats = JSON.parse(fs.readFileSync(from, "utf8"));
restore(stats);
if (!quiet) {
  console.log(`[restore] restored ${stats.touched?.length ?? 0} touched, removed ${stats.added?.length ?? 0} added file(s)`);
}
void path;
