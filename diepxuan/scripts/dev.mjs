#!/usr/bin/env node
// DiepXuan fork — overlay dev server entry point.
//
// Injects the overlay into this repo, runs `npm run dev`, and restores the repo
// when the dev server exits (normal exit or SIGINT/SIGTERM/SIGHUP). Git state is
// clean again once you stop it — the same inject/restore pair as build.mjs --inplace.
//
// Spawn (not spawnSync) is deliberate: signals MUST be caught so the restore
// still runs when systemd stops `9router-dev` (dev.sh writes this file into the
// unit's ExecStart).
//
// Usage: node diepxuan/scripts/dev.mjs [--port 3000]

import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}

const port = arg("--port", process.env.PORT || "3000");

function inject() {
  const res = spawnSync(process.execPath, [path.join(HERE, "inject.mjs"), "--inplace", "--json"], {
    cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 100e6,
  });
  if (res.status !== 0) throw new Error(`inject --inplace failed: ${(res.stderr || res.stdout || "").trim()}`);
  return JSON.parse(res.stdout.trim().split("\n").pop());
}

async function main() {
  const { restore } = await import("./overlay-run.mjs");
  const stats = inject();

  let restoring = false;
  const finish = (code) => {
    if (restoring) return;
    restoring = true;
    try { restore(stats); } catch (err) { console.error(`[dev] restore failed: ${err.message}`); }
    process.exit(code ?? 0);
  };

  const child = spawn("npm", ["run", "dev", "--", "--port", String(port)], { cwd: REPO_ROOT, stdio: "inherit" });
  child.on("exit", (code, signal) => finish(code ?? (signal ? 1 : 0)));
  child.on("error", (err) => {
    console.error(`[dev] spawn failed: ${err.message}`);
    finish(1);
  });
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(sig, () => {
      try { child.kill(sig); } catch { /* already gone */ }
    });
  }
}

main().catch((err) => {
  console.error(`[dev] FAILED: ${err.message}`);
  process.exit(1);
});
