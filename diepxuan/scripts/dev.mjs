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
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");

// Persisted inject stats. If this process is killed hard (SIGKILL, OOM) the
// in-memory `stats` is lost but the overlay is still in the worktree; systemd
// then restarts us, and re-injecting over an already injected tree fails on the
// first anchor. Writing the stats to disk lets the next start restore first.
const STATE_FILE = path.join(
  os.tmpdir(),
  `diepxuan-dev-state-${crypto.createHash("sha1").update(REPO_ROOT).digest("hex").slice(0, 12)}.json`,
);

function readState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); } catch { return null; }
}

function writeState(stats) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(stats));
}

function clearState() {
  try { fs.unlinkSync(STATE_FILE); } catch { /* already gone */ }
}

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

  const previous = readState();
  if (previous) {
    console.log("[dev] previous run left the overlay injected; restoring before injecting again");
    try { restore(previous); } catch (err) { console.error(`[dev] restore of previous run failed: ${err.message}`); }
    clearState();
  }

  const stats = inject();
  writeState(stats);

  let restoring = false;
  const finish = (code) => {
    if (restoring) return;
    restoring = true;
    try { restore(stats); } catch (err) { console.error(`[dev] restore failed: ${err.message}`); }
    clearState();
    process.exit(code ?? 0);
  };

  // Set when WE are being asked to stop (systemd stop, Ctrl-C). The child dies
  // from the forwarded signal, so its status is null; without this flag we would
  // report exit 1 and systemd would mark an intentional stop as `failed`.
  let stopSignal = null;

  const child = spawn("npm", ["run", "dev", "--", "--port", String(port)], { cwd: REPO_ROOT, stdio: "inherit" });
  child.on("exit", (code, signal) => finish(stopSignal ? 0 : (code ?? (signal ? 1 : 0))));
  child.on("error", (err) => {
    console.error(`[dev] spawn failed: ${err.message}`);
    finish(stopSignal ? 0 : 1);
  });
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(sig, () => {
      stopSignal = sig;
      try { child.kill(sig); } catch { /* already gone */ }
    });
  }
}

main().catch((err) => {
  console.error(`[dev] FAILED: ${err.message}`);
  process.exit(1);
});
