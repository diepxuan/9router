// Shared base-ref resolver for the DiepXuan overlay scripts.
//
// The overlay was ported onto upstream v0.6.3 (44e0aa4f). `master` moves, so
// the base must be PINNED in diepxuan/manifest.json (`architecture.baseRef`)
// rather than taken from a moving branch name. This also matters in CI:
// actions/checkout with `ref: main` fetches only main's history, so a branch
// literally named `master` may not exist there — the pinned commit does,
// because it is an ancestor of main.
//
// Resolution order:
//   1. --base <ref> argument (explicit override, e.g. to re-port onto a newer upstream)
//   2. DIEPXUAN_BASE env (same purpose, for CI / scripts)
//   3. manifest.json `architecture.baseRef` (the pin)
//   4. "master" (legacy fallback)

import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FORK_ROOT = path.resolve(HERE, "..");
const REPO_ROOT = path.resolve(FORK_ROOT, "..");
const MANIFEST = path.join(FORK_ROOT, "manifest.json");

export function manifestBaseRef() {
  try {
    if (!existsSync(MANIFEST)) return null;
    const m = JSON.parse(readFileSync(MANIFEST, "utf8"));
    const ref = m?.architecture?.baseRef;
    return typeof ref === "string" && ref.trim() ? ref.trim() : null;
  } catch {
    return null;
  }
}

export function resolveBaseRef(argv = process.argv.slice(2), { cwd = REPO_ROOT } = {}) {
  const i = argv.indexOf("--base");
  const fromArg = i >= 0 ? argv[i + 1] : null;
  const candidate = fromArg || process.env.DIEPXUAN_BASE || manifestBaseRef() || "master";
  return existsInRepo(candidate, cwd) ? candidate : candidate;
}

/** True when `<ref>^{commit}` resolves in this clone. */
export function existsInRepo(ref, cwd = REPO_ROOT) {
  try {
    execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {
      cwd, stdio: ["ignore", "ignore", "ignore"], encoding: "utf8",
    });
    return true;
  } catch {
    return false;
  }
}

/** Full SHA for a ref, or null. */
export function resolveSha(ref, cwd = REPO_ROOT) {
  try {
    return execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {
      cwd, stdio: ["ignore", "ignore", "ignore"], encoding: "utf8",
    }).trim() || null;
  } catch {
    return null;
  }
}
