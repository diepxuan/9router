#!/usr/bin/env node
// DiepXuan fork — custom-features guard.
//
// For the build-time-overlay architecture the guard has three jobs:
//   1. Every git-tracked base file is byte-identical to the base ref (master).
//      No fork change may live in a tracked base file — it belongs in
//      diepxuan/overlay/** (whole file) or diepxuan/hooks/*.mjs (anchor).
//   2. Every overlay file listed in diepxuan/manifest.json exists, and no
//      overlay file is unclaimed by the manifest.
//   3. Every hook anchor matches exactly once in the BASE REF's copy of its
//      file (checked via `git show <base>:<file>` — no working tree read).
//      A stale anchor fails here instead of at build time.
//
// Usage: node diepxuan/scripts/check-custom-features.mjs [--base master]

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FORK_ROOT = path.resolve(HERE, "..");
const repoRoot = path.resolve(FORK_ROOT, "..");
const manifestPath = path.join(FORK_ROOT, "manifest.json");
const overlayDir = path.join(FORK_ROOT, "overlay");
const hooksDir = path.join(FORK_ROOT, "hooks");

const argv = process.argv.slice(2);
const baseIdx = argv.indexOf("--base");
const baseRef = baseIdx >= 0 ? argv[baseIdx + 1] : (process.env.DIEPXUAN_BASE || "master");

const results = [];
function record(status, scope, message) {
  results.push({ status, scope, message });
}

function listFiles(dir, rel = "", predicate = () => true) {
  const out = [];
  for (const e of readFileSyncDir(dir)) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (["node_modules", ".next", ".git"].includes(e.name)) continue;
      out.push(...listFiles(path.join(dir, e.name), r, predicate));
    } else if (predicate(r, e.name)) out.push(r);
  }
  return out;
}

function readFileSyncDir(dir) {
  if (!existsSync(dir)) return [];
  return statSync(dir).isDirectory() ? readdirSync(dir, { withFileTypes: true }) : [];
}

function safeGit(args) {
  return spawnSync("git", args, { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function baseFileContent(file) {
  const res = safeGit(["show", `${baseRef}:${file}`]);
  return res.status === 0 ? res.stdout : null;
}

// ── 1. base cleanliness ──────────────────────────────────────────────────
function checkBaseClean() {
  const res = safeGit(["diff", "--name-only", baseRef]);
  if (res.status !== 0) {
    record("FAIL", "base", `git diff against ${baseRef} failed: ${(res.stderr || res.stdout).trim()}`);
    return;
  }
  const allowed = (f) => f.startsWith("diepxuan/") || f === ".github/workflows/build-and-deploy.yml";
  const dirty = res.stdout.split("\n").filter(Boolean).filter((f) => !allowed(f));
  if (dirty.length) {
    record("FAIL", "base", `tracked base files modified:\n  ${dirty.join("\n  ")}`);
  } else {
    record("PASS", "base", `no tracked base file differs from ${baseRef}`);
  }
}

// ── 2. manifest ↔ overlay coverage ───────────────────────────────────────
function overlayFileSet() {
  return new Set(listFiles(overlayDir));
}

function checkOverlayCoverage(manifest) {
  const actual = overlayFileSet();
  const claimed = new Set((manifest.features || []).flatMap((f) => f.overlayFiles || []));

  const missing = [...claimed].filter((f) => !actual.has(f));
  if (missing.length) record("FAIL", "overlay", `manifest lists missing overlay files: ${missing.join(", ")}`);
  else record("PASS", "overlay", `all ${claimed.size} manifest overlay files exist`);

  const unclaimed = [...actual].filter((f) => !claimed.has(f));
  if (unclaimed.length) record("FAIL", "overlay", `overlay files not claimed by manifest: ${unclaimed.join(", ")}`);
  else record("PASS", "overlay", `all ${actual.size} overlay files are claimed by the manifest`);
}

// ── 3. hooks → base ref anchors ──────────────────────────────────────────
async function checkHooks() {
  const hookFiles = listFiles(hooksDir, "", (r) => r.endsWith(".mjs"));
  if (!hookFiles.length) {
    record("FAIL", "hooks", "no hook files found under diepxuan/hooks");
    return;
  }
  let anchors = 0;
  for (const h of hookFiles) {
    const mod = await import(path.join("file://", path.join(hooksDir, h)));
    const list = mod.default;
    if (!Array.isArray(list)) {
      record("FAIL", `hook:${h}`, "default export is not an array");
      continue;
    }
    for (const entry of list) {
      const base = baseFileContent(entry.file);
      if (base === null) {
        if (entry.optional) { record("PASS", `hook:${h}`, `optional base missing (ok): ${entry.file}`); continue; }
        record("FAIL", `hook:${h}`, `base file missing on ${baseRef}: ${entry.file}`);
        continue;
      }
      let ok = true;
      for (const edit of entry.edits || []) {
        if (!edit.find) { record("FAIL", `hook:${h}`, `edit without 'find' in ${entry.file}`); ok = false; continue; }
        const occurrences = base.split(edit.find).length - 1;
        const expected = edit.count ?? 1;
        anchors++;
        if (occurrences === 0) {
          if (edit.optional) continue;
          record("FAIL", `hook:${h}`, `anchor not found in ${baseRef}:${entry.file}: ${JSON.stringify(edit.find).slice(0, 120)}`);
          ok = false;
        } else if (occurrences !== expected) {
          if (edit.optional) continue;
          record("FAIL", `hook:${h}`, `anchor matched ${occurrences}x (expected ${expected}) in ${baseRef}:${entry.file}: ${JSON.stringify(edit.find).slice(0, 120)}`);
          ok = false;
        }
      }
      if (ok) record("PASS", `hook:${h}`, `${entry.file}: ${(entry.edits || []).length} anchor(s) match ${baseRef}`);
    }
  }
  record("PASS", "hooks", `${hookFiles.length} hook file(s), ${anchors} anchors checked against ${baseRef}`);
}

// ── 4. syntax of hook/overlay JS ─────────────────────────────────────────
function checkSyntax() {
  const files = [
    ...listFiles(hooksDir, "", (r) => /\.m?js$/.test(r)).map((r) => path.join("diepxuan/hooks", r)),
    ...listFiles(overlayDir, "", (r) => /\.m?js$/.test(r)).map((r) => path.join("diepxuan/overlay", r)),
    "diepxuan/scripts/inject.mjs",
    "diepxuan/scripts/build.mjs",
    "diepxuan/scripts/overlay-run.mjs",
    "diepxuan/scripts/check-custom-features.mjs",
  ];
  let bad = 0;
  for (const rel of files) {
    const res = spawnSync(process.execPath, ["--check", path.join(repoRoot, rel)], { encoding: "utf8" });
    if (res.status !== 0) {
      record("FAIL", "syntax", `${rel}: ${(res.stderr || "").trim().split("\n")[0]}`);
      bad++;
    }
  }
  if (!bad) record("PASS", "syntax", `${files.length} fork JS file(s) parse`);
}

// ── 5. conflict markers in fork-owned files ──────────────────────────────
function checkConflictMarkers() {
  const files = listFiles(FORK_ROOT, "", (r) => /\.(m?js|mjs|json|jsx|md)$/.test(r));
  const hits = [];
  for (const f of files) {
    const text = readFileSync(path.join(FORK_ROOT, f), "utf8");
    text.split("\n").forEach((line, i) => {
      if (/^(<<<<<<<|>>>>>>>)/.test(line)) hits.push(`${f}:${i + 1}`);
    });
  }
  if (hits.length) record("FAIL", "conflict-markers", `markers found: ${hits.join(", ")}`);
  else record("PASS", "conflict-markers", "no conflict markers in diepxuan/");
}

// ── main ─────────────────────────────────────────────────────────────────
if (!existsSync(manifestPath)) {
  console.error(`FAIL manifest missing: ${manifestPath}`);
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
} catch (error) {
  console.error(`FAIL invalid manifest JSON: ${error.message}`);
  process.exit(1);
}

record("PASS", "manifest", `loaded schema v${manifest.schemaVersion}, ${manifest.features?.length || 0} features`);

checkBaseClean();
checkOverlayCoverage(manifest);
await checkHooks();
checkSyntax();
checkConflictMarkers();

const counts = results.reduce((acc, item) => {
  acc[item.status] = (acc[item.status] || 0) + 1;
  return acc;
}, {});

for (const item of results) console.log(`${item.status.padEnd(4)} [${item.scope}] ${item.message}`);
console.log("\nSummary:");
console.log(`PASS: ${counts.PASS || 0}`);
console.log(`WARN: ${counts.WARN || 0}`);
console.log(`FAIL: ${counts.FAIL || 0}`);

process.exit(counts.FAIL ? 1 : 0);
