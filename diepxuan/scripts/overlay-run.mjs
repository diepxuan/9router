// Shared helper: inject the overlay into THIS repo, run a command, restore.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "../..");

function injectInPlaceJson() {
  const res = spawnSync(process.execPath, [path.join(HERE, "inject.mjs"), "--inplace", "--json"], {
    cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 100e6,
  });
  if (res.status !== 0) throw new Error(`inject --inplace failed: ${(res.stderr || res.stdout || "").trim()}`);
  return JSON.parse(res.stdout.trim().split("\n").pop());
}

/** Remove exactly what injection added; rewrite the pre-injection text of touched files. */
export function restore(stats) {
  // 1. overlay-added files -> delete
  const dirs = new Set();
  for (const rel of stats.added || []) {
    try { fs.rmSync(path.join(REPO_ROOT, rel), { force: true }); } catch { /* ignore */ }
    let d = path.dirname(rel);
    while (d && d !== ".") { dirs.add(d); d = path.dirname(d); }
  }
  // 2. touched files -> put the pre-injection content back (no git dependency)
  const backupDir = stats.backupDir;
  for (const rel of stats.touched || []) {
    try {
      const saved = path.join(backupDir, rel.replace(/[\\/]/g, "__"));
      if (fs.existsSync(saved)) fs.writeFileSync(path.join(REPO_ROOT, rel), fs.readFileSync(saved));
    } catch (err) {
      console.warn(`[overlay] could not restore ${rel}: ${err.message}`);
    }
  }
  // 3. prune dirs left empty by removing overlay files
  for (const d of [...dirs].sort((a, b) => b.length - a.length)) {
    const abs = path.join(REPO_ROOT, d);
    try { if (fs.existsSync(abs) && fs.readdirSync(abs).length === 0) fs.rmdirSync(abs); } catch { /* ignore */ }
  }
  if (backupDir) { try { fs.rmSync(backupDir, { recursive: true, force: true }); } catch { /* ignore */ } }
}

/** Inject in-place, run `cmd args`, always restore. Returns the command exit status. */
export function runInPlace(cmd, args, opts = {}) {
  const stats = injectInPlaceJson();
  try {
    const res = spawnSync(cmd, args, { cwd: REPO_ROOT, stdio: "inherit", ...opts });
    return res.status === null ? 1 : res.status;
  } finally {
    restore(stats);
  }
}
