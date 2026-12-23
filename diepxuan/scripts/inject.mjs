#!/usr/bin/env node
// DiepXuan fork — build-time overlay injector.
//
// The repository's tracked files stay byte-identical to upstream. Injection
// happens into a target directory that is NOT the working tree (isolated mode,
// default) or into the working tree (--inplace) and is restored afterwards.
//
//   1. isolated: git archive <base> -> throwaway dir (fresh upstream source)
//      inplace : use the working tree as target
//   2. copy diepxuan/overlay/** over the target
//   3. apply diepxuan/hooks/*.mjs anchors onto target base files —
//      every anchor MUST match exactly once; a miss aborts (fail-loud)
//   4. isolated: symlink node_modules, optionally `next build --webpack`
//
// Usage:
//   node diepxuan/scripts/inject.mjs [--base master] [--workdir DIR] [--build]
//                                   [--out DIR] [--keep] [--inplace] [--json]

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolveBaseRef } from "./base-ref.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FORK_ROOT = path.resolve(HERE, "..");            // <repo>/diepxuan
const REPO_ROOT = path.resolve(FORK_ROOT, "..");       // repo root
const OVERLAY_DIR = path.join(FORK_ROOT, "overlay");
const HOOKS_DIR = path.join(FORK_ROOT, "hooks");

const USAGE = `Usage: node diepxuan/scripts/inject.mjs [options]
  --base <ref>     Base git ref to inject onto (default: manifest baseRef, pinned to v0.6.3)
  --workdir <dir>  Target directory in isolated mode (default: temp dir)
  --inplace        Inject into the repository working tree (caller must restore)
  --build          Run the Next.js production build after injection
  --out <dir>      Copy the built standalone output here (implies --build)
  --keep           Keep the isolated work directory
  --json           Print a machine-readable summary (touched/added files)
`;

function parseArgs(argv) {
  const args = { base: null, workdir: "", build: false, keep: false, out: "", help: false, inplace: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base") args.base = argv[++i];
    else if (a === "--workdir") args.workdir = argv[++i];
    else if (a === "--build") args.build = true;
    else if (a === "--keep") args.keep = true;
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--inplace") args.inplace = true;
    else if (a === "--json") args.json = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!args.base) args.base = resolveBaseRef(argv);
  return args;
}

function git(args, opts = {}) {
  return execFileSync("git", args, { cwd: REPO_ROOT, encoding: opts.encoding || "utf8", maxBuffer: 400e6, stdio: opts.stdio || ["ignore", "pipe", "pipe"] });
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else if (entry.isSymbolicLink()) fs.copyFileSync(fs.realpathSync(s), d);
    else fs.copyFileSync(s, d);
  }
}

function listHookFiles() {
  return fs.readdirSync(HOOKS_DIR).filter((n) => /\.m?js$/.test(n)).sort();
}

function listOverlayFiles(dir = OVERLAY_DIR, rel = "") {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? path.join(rel, e.name) : e.name;
    if (e.isDirectory()) out.push(...listOverlayFiles(path.join(dir, e.name), r));
    else out.push(r);
  }
  return out.sort();
}

async function loadHooks() {
  const entries = [];
  for (const f of listHookFiles()) {
    const mod = await import(pathToFileURL(path.join(HOOKS_DIR, f)).href);
    const list = mod.default;
    if (!Array.isArray(list)) throw new Error(`${f}: default export must be an array of hook entries`);
    for (const e of list) {
      if (!e || typeof e.file !== "string" || !Array.isArray(e.edits)) {
        throw new Error(`${f}: invalid hook entry ${JSON.stringify(e)?.slice(0, 120)}`);
      }
      entries.push({ ...e, _origin: f });
    }
  }
  return entries;
}

function applyEdit(text, edit, file) {
  const { find, insert = "", mode = "after", count = 1, optional = false } = edit;
  if (!find) throw new Error(`[${file}] edit without 'find'`);
  const occurrences = text.split(find).length - 1;
  if (occurrences === 0) {
    if (optional) return text;
    throw new Error(`[${file}] anchor not found:\n---\n${find}\n---`);
  }
  if (occurrences !== count) {
    if (optional) return text;
    throw new Error(`[${file}] anchor matched ${occurrences} times, expected ${count}:\n---\n${find}\n---`);
  }
  if (mode === "replace") return text.split(find).join(insert);
  const parts = text.split(find);
  let out = "";
  for (let i = 0; i < parts.length - 1; i++) {
    out += parts[i];
    out += mode === "before" ? insert + find : find + insert;
  }
  out += parts[parts.length - 1];
  return out;
}

/** Apply overlay + anchors onto `target`. Returns { touched, added, backupDir? }. */
async function injectInto(target, { skipOverlay = false, backupDir = null } = {}) {
  const hooks = await loadHooks();

  // overlay
  const overlayFiles = listOverlayFiles();
  // An overlay file can OVERWRITE an existing base file (e.g. public/providers/*.png,
  // tests/translator/__snapshots__/*.snap). Those are NOT "added": the original
  // base content must be backed up and reported in `touched` so restore rewrites
  // it instead of deleting the file.
  const overwritten = overlayFiles.filter((rel) => fs.existsSync(path.join(target, rel)));
  if (backupDir) {
    fs.mkdirSync(backupDir, { recursive: true });
    for (const rel of overwritten) {
      const before = fs.readFileSync(path.join(target, rel));
      fs.writeFileSync(path.join(backupDir, rel.replace(/[\\/]/g, "__")), before);
    }
  }
  copyDir(OVERLAY_DIR, target);
  const added = overlayFiles.filter((rel) => !overwritten.includes(rel));

  // anchors
  const touched = [...overwritten];
  let applied = 0, skipped = 0;
  for (const entry of hooks) {
    try {
      const dest = path.join(target, entry.file);
      if (!fs.existsSync(dest)) {
        if (entry.optional) { skipped++; continue; }
        throw new Error(`[${entry._origin}] base file missing: ${entry.file}`);
      }
      let text = fs.readFileSync(dest, "utf8");
      const before = text;
      for (const edit of entry.edits) text = applyEdit(text, edit, entry.file);
      if (text !== before) {
        if (backupDir && !touched.includes(entry.file)) {
          fs.mkdirSync(backupDir, { recursive: true });
          fs.writeFileSync(path.join(backupDir, entry.file.replace(/[\\/]/g, "__")), before);
        }
        fs.writeFileSync(dest, text);
        if (!touched.includes(entry.file)) touched.push(entry.file);
      }
      applied++;
    } catch (err) {
      // In-place injection failed half-way. Leaving the tree half-injected makes
      // every following dev start fail on the same anchor, so unpick what we did.
      if (backupDir) {
        for (const rel of added) {
          try { fs.rmSync(path.join(target, rel), { force: true }); } catch { /* ignore */ }
        }
        for (const rel of touched) {
          try {
            const saved = path.join(backupDir, rel.replace(/[\\/]/g, "__"));
            if (fs.existsSync(saved)) fs.writeFileSync(path.join(target, rel), fs.readFileSync(saved));
          } catch { /* ignore */ }
        }
        const dirs = new Set();
        for (const rel of added) {
          let d = path.dirname(rel);
          while (d && d !== ".") { dirs.add(d); d = path.dirname(d); }
        }
        for (const d of [...dirs].sort((a, b) => b.length - a.length)) {
          const abs = path.join(target, d);
          try { if (fs.existsSync(abs) && fs.readdirSync(abs).length === 0) fs.rmdirSync(abs); } catch { /* ignore */ }
        }
        try { fs.rmSync(backupDir, { recursive: true, force: true }); } catch { /* ignore */ }
      }
      throw err;
    }
  }

  // sanitation: no conflict markers anywhere in JS/JSON/JSX sources
  const bad = [];
  const scan = (p) => {
    const s = fs.readFileSync(p, "utf8");
    if (/^(<<<<<<<|>>>>>>>)/m.test(s)) bad.push(path.relative(target, p));
  };
  if (backupDir) {
    // in-place: only the files we touched can carry a marker
    for (const f of touched) scan(path.join(target, f));
  } else {
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (["node_modules", ".next", ".git", ".build-home", ".build-data"].includes(e.name)) continue;
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(m?js|jsx|json)$/.test(e.name)) scan(p);
      }
    };
    walk(target);
  }
  if (bad.length) throw new Error(`conflict markers in: ${bad.join(", ")}`);

  return { hooks: hooks.length, applied, skipped, added, touched, backupDir };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(USAGE); return; }

  if (args.inplace) {
    const backupDir = path.join(os.tmpdir(), `diepxuan-inplace-backup-${Date.now()}`);
    const stats = await injectInto(REPO_ROOT, { backupDir });
    const result = { mode: "inplace", ...stats };
    if (args.json) console.log(JSON.stringify(result));
    else console.log(`[inject] inplace: ${stats.applied} hook files, ${stats.added.length} overlay files`);
    return;
  }

  const workdir = path.resolve(args.workdir || fs.mkdtempSync(path.join(os.tmpdir(), "diepxuan-build-")));
  fs.mkdirSync(workdir, { recursive: true });
  if (workdir === REPO_ROOT) throw new Error(`--workdir must not be the repository root (use --inplace)`);

  // 1) clean upstream tree
  for (const entry of fs.readdirSync(workdir)) {
    if (entry === "node_modules") continue;
    fs.rmSync(path.join(workdir, entry), { recursive: true, force: true });
  }
  const archive = git(["archive", "--format=tar", args.base], { encoding: "buffer" });
  const res = spawnSync("tar", ["-xf", "-", "-C", workdir], { input: archive, stdio: ["pipe", "inherit", "inherit"] });
  if (res.status !== 0) throw new Error(`git archive extraction failed (status ${res.status})`);
  console.log(`[inject] base ${args.base} extracted -> ${workdir}`);

  // 2+3) overlay + anchors
  const stats = await injectInto(workdir);
  console.log(`[inject] hooks: ${stats.hooks} file entries; applied: ${stats.applied}, skipped optional: ${stats.skipped}`);
  console.log(`[inject] overlay files: ${stats.added.length}`);

  // 4) node_modules
  const repoModules = path.join(REPO_ROOT, "node_modules");
  if (!fs.existsSync(repoModules)) throw new Error(`dependencies missing: ${repoModules} (run npm install first)`);
  const targetModules = path.join(workdir, "node_modules");
  if (fs.existsSync(targetModules)) fs.rmSync(targetModules, { recursive: true, force: true });
  fs.symlinkSync(repoModules, targetModules, "dir");
  console.log(`[inject] node_modules symlinked`);

  if (!args.build && !args.out) {
    if (args.json) console.log(JSON.stringify({ mode: "isolated", workdir, ...stats }));
    console.log(`[inject] done (no build). workdir: ${workdir}`);
    return;
  }

  // 5) production build
  const env = {
    ...process.env,
    NEXT_DIST_DIR: process.env.NEXT_DIST_DIR || ".next",
    NODE_ENV: "production",
    HOME: path.join(workdir, ".build-home"),
    DATA_DIR: path.join(workdir, ".build-data"),
  };
  fs.mkdirSync(env.HOME, { recursive: true });
  fs.mkdirSync(env.DATA_DIR, { recursive: true });
  const build = spawnSync("npm", ["run", "build"], { cwd: workdir, env, stdio: "inherit" });
  if (build.status !== 0) throw new Error(`next build failed (status ${build.status})`);

  const standalone = path.join(workdir, ".next", "standalone");
  if (!fs.existsSync(standalone)) throw new Error(`standalone output missing: ${standalone}`);
  console.log(`[inject] build OK -> ${standalone}`);

  if (args.out) {
    const out = path.resolve(args.out);
    fs.rmSync(out, { recursive: true, force: true });
    fs.cpSync(standalone, out, { recursive: true, dereference: true });
    console.log(`[inject] standalone copied -> ${out}`);
  }

  if (!args.keep && !args.workdir) {
    fs.rmSync(workdir, { recursive: true, force: true });
    console.log(`[inject] workdir removed`);
  }
}

main().catch((err) => {
  console.error(`[inject] FAILED: ${err.message}`);
  process.exit(1);
});
