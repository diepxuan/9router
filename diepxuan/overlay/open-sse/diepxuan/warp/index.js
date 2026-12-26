// DiepXuan fork — OpenCode free-tier 429 bypass via Cloudflare WARP egress hop.
//
// OpenCode Free meters its free lane per egress identity: a burned IP/session
// returns HTTP 429 FreeUsageLimitError (retry-after ~3600-4400s), while the same
// request over a fresh WARP /64 succeeds. This module owns userspace WARP
// tunnels (Cloudflare WARP device registered over its public API + wireproxy
// exposing a SOCKS5 port), rotates to a brand-new WARP account on demand (a
// "hop"), and exposes a stable local `socks5://127.0.0.1:<port>` proxy URL for
// the existing proxy-pool plumbing.
//
// Why SOCKS5 and not the wireproxy HTTP proxy: opencode.ai returned 429 through
// wireproxy's `[http]` listener while the very same tunnel via `[Socks5]`
// returned 200; wreq-js (the TLS-impersonating client OpenCode requests use)
// tunnels SOCKS5 correctly.
//
// Registration note: Cloudflare rate-limits WARP device registration per
// source IP (error code 1015). Executing `wgcf register` from the host IP is
// therefore refused, often for hours, while registering *through an already
// running WARP tunnel* (or a Cloudflare relay) answers 200. So hops register
// the next device through the current tunnel's SOCKS5 port; a cold start
// bootstraps directly, then through `WARP_REGISTER_RELAY` if configured.
//
// Blue-green tunnels: a hop brings the new identity up on a DIFFERENT localhost
// port, switches the active port, and keeps the previous tunnel alive for a
// grace period so requests already routed through it finish instead of dying
// with a SOCKS error. The changing port also means the TLS client's session
// cache (keyed by proxy URL) never reuses a socket pinned to the old tunnel.
//
// No system WARP client, no /dev/net/tun: everything runs in userspace as
// child wireproxy processes, so it works on a VPS/container and on hosts
// without IPv6.

import { spawn, execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import tls from "node:tls";
import zlib from "node:zlib";

// Same candidate order as open-sse/utils/writableDataDir.js (DATA_DIR first,
// then ~/.9router, then tmpdir). Kept local so this module can be imported
// from the overlay tree without the rest of the base source present.
let cachedDataDir = null;
function getWritableDataDir() {
  if (cachedDataDir) return cachedDataDir;
  const candidates = [
    process.env.DATA_DIR,
    path.join(os.homedir(), ".9router"),
    path.join(os.tmpdir(), "9router"),
  ].filter(Boolean);
  for (const base of candidates) {
    try {
      fs.mkdirSync(base, { recursive: true });
      fs.accessSync(base, fs.constants.W_OK);
      cachedDataDir = base;
      return base;
    } catch { /* try the next candidate */ }
  }
  cachedDataDir = process.cwd();
  return cachedDataDir;
}

const BASE_PORT = Number(process.env.WARP_SOCKS_PORT) > 0 ? Number(process.env.WARP_SOCKS_PORT) : 42910;
// Six slots: active + still-draining tunnels + room to race several WARP
// endpoints in parallel and keep only the first that completes a handshake.
const PORTS = [BASE_PORT, BASE_PORT + 1, BASE_PORT + 2, BASE_PORT + 3, BASE_PORT + 4, BASE_PORT + 5];
const RACE_WIDTH = 3;
const READY_TIMEOUT_MS = Number(process.env.WARP_READY_TIMEOUT_MS) > 500
  ? Number(process.env.WARP_READY_TIMEOUT_MS)
  : 3000;
const GRACE_MS = Number(process.env.WARP_TUNNEL_GRACE_MS) > 0 ? Number(process.env.WARP_TUNNEL_GRACE_MS) : 60 * 1000;
const DEFAULT_MAX_HOPS = Number(process.env.WARP_MAX_HOPS) > 0 ? Number(process.env.WARP_MAX_HOPS) : 12;
const ACCOUNT_ATTEMPTS_PER_HOP = 2;
// Pool health: when several brand-new WARP identities in a row are still
// rejected with a limit error, the block is not per-egress (it is the upstream
// free lane itself — client attestation, IP-range or global throttling). Stop
// minting accounts for a cooldown window instead of burning hundreds of them.
const LIMIT_STREAK_THRESHOLD = Number(process.env.WARP_LIMIT_STREAK) > 0 ? Number(process.env.WARP_LIMIT_STREAK) : 6;
// Half-open circuit: the upstream free lane re-opens in short windows (observed
// 2-11 minutes). A fixed 10-minute lockout plus a 6-identity streak per cycle
// misses those windows, so the pause starts short and doubles, and once it
// expires we spend exactly ONE fresh identity as a probe instead of six.
const COOLDOWN_BASE_MS = Number(process.env.WARP_COOLDOWN_BASE_MS) > 0 ? Number(process.env.WARP_COOLDOWN_BASE_MS) : 60 * 1000;
const COOLDOWN_MAX_MS = Number(process.env.WARP_COOLDOWN_MAX_MS) > 0
  ? Number(process.env.WARP_COOLDOWN_MAX_MS)
  : (Number(process.env.WARP_COOLDOWN_MS) > 0 ? Number(process.env.WARP_COOLDOWN_MS) : 5 * 60 * 1000);
// A fresh WARP identity only has ~1-in-3 odds of hitting an open free lane, so a
// half-open window spends a small budget of probes (not the full 6-identity
// streak) before the circuit opens again.
const HALF_OPEN_PROBES = Number(process.env.WARP_PROBE_COUNT) > 0 ? Number(process.env.WARP_PROBE_COUNT) : 3;
const WARP_REG_API = "api.cloudflareclient.com";
const WARP_REG_PATH = "/v0a2158/reg";
const REGISTER_TIMEOUT_MS = 25 * 1000;

// Reachable WARP endpoints. The endpoint handed out by registration
// (engage.cloudflareclient.com:2408) intermittently fails the WireGuard
// handshake from this network, so attempts rotate through IP:port pairs.
// The first block was verified live from this host (probe 2026-12-26: only
// 162.159.192.1:1701, 188.114.97.1:4500 and engage:2408 completed a handshake);
// the rest is Cloudflare's anycast pool (as also tracked by LarpCode) so a
// network that blocks one port/colos still has candidates to reach.
export const DEFAULT_WARP_ENDPOINTS = [
  "162.159.192.1:1701",
  "188.114.97.1:4500",
  "engage.cloudflareclient.com:2408",
  "162.159.192.1:4500",
  "162.159.192.2:1701",
  "162.159.192.1:2408",
  "162.159.195.1:1701",
  "162.159.195.1:2408",
  "162.159.192.1:4198",
  "188.114.96.1:2408",
  "162.159.192.1:500",
  "162.159.193.1:2408",
  "162.159.193.1:500",
  "162.159.193.1:4500",
  "162.159.192.1:854",
];

const ENDPOINT_PATTERN = /^(?:\[[0-9a-fA-F:]+\]|[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?):\d{1,5}$/;

export function validWarpEndpoint(value) {
  const trimmed = String(value || "").trim();
  if (!ENDPOINT_PATTERN.test(trimmed)) return false;
  const port = Number(trimmed.slice(trimmed.lastIndexOf(":") + 1));
  return Number.isInteger(port) && port > 0 && port <= 65535;
}

/** Endpoint pool, with WARP_ENDPOINTS (comma separated) as an override. */
export function warpEndpointPool() {
  const env = String(process.env.WARP_ENDPOINTS || "").trim();
  if (env) {
    const custom = env.split(",").map((v) => v.trim()).filter((v) => v.length > 0 && validWarpEndpoint(v));
    if (custom.length > 0) return custom;
  }
  return [...DEFAULT_WARP_ENDPOINTS];
}

export const WARP_ENDPOINTS = warpEndpointPool();

// Pinned binary (sha256 from the upstream release checksums.txt). Downloaded
// once into <DATA_DIR>/warp/bin; env override stays available for air-gapped
// installs.
const BINARIES = {
  wireproxy: {
    version: "1.1.3",
    assets: {
      "linux-x64": { url: "https://github.com/windtf/wireproxy/releases/download/v1.1.3/wireproxy_linux_amd64.tar.gz", sha256: "e88c1d090740373fc606c1bafd81d9a5eadc642cce5667616e20e9d7a444f51c", archive: true },
      "linux-arm64": { url: "https://github.com/windtf/wireproxy/releases/download/v1.1.3/wireproxy_linux_arm64.tar.gz", sha256: "370e00bd2167960d1ecd1c3c1439715bbaa94a0a110a2040468670c9af6021b6", archive: true },
      "darwin-x64": { url: "https://github.com/windtf/wireproxy/releases/download/v1.1.3/wireproxy_darwin_amd64.tar.gz", sha256: "5d89742a0f381d9508d3ad828a0d300dceee24fa49015427eaff42a23f7a50bd", archive: true },
      "darwin-arm64": { url: "https://github.com/windtf/wireproxy/releases/download/v1.1.3/wireproxy_darwin_arm64.tar.gz", sha256: "28d34342c48c309b628d9c06ab4efc05b82fba49821f360605c02139c02547a5", archive: true },
    },
  },
};

// ─── Egress identity (IPv6 /64 bucket) + daily free-pool reset ───────────
//
// Cloudflare WARP's free quota is counted per IPv6 /64 prefix (not per full
// address) and OpenCode's free lane buckets quota the same way, so a "new"
// WARP address inside a /64 that was already spent is not a new identity.
// IPv4 addresses keep their exact identity. Mirrors LarpCode's
// canonicalEgressIdentity()/nextFreeReset().
const DAY_MS = 86_400_000;
// Next Cloudflare WARP daily free-pool reset: next UTC midnight + 65 minutes.
const DAILY_RESET_OFFSET_MS = 3_900_000;
// IPv4 burns expire after a day; IPv6 /64 burns last until the daily reset.
const BURNED_IPV4_TTL_MS = DAY_MS;

function parseIpv4(text) {
  const parts = String(text || "").split(".");
  if (parts.length !== 4) return null;
  const out = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    out.push(n);
  }
  return out;
}

function parseIpv6(text) {
  const raw = String(text || "").trim().replace(/^\[|\]$/g, "").split("%")[0];
  if (!raw.includes(":")) return null;
  let normalized = raw;
  if (normalized.includes(".")) {
    const lastColon = normalized.lastIndexOf(":");
    const v4 = parseIpv4(normalized.slice(lastColon + 1));
    if (!v4) return null;
    normalized = `${normalized.slice(0, lastColon + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const dbl = normalized.indexOf("::");
  if (dbl !== -1 && normalized.indexOf("::", dbl + 2) !== -1) return null;
  const groups = (value) => (value === "" ? [] : value.split(":"));
  const okGroups = (list) => list.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g));
  let head, tail;
  if (dbl === -1) {
    head = groups(normalized);
    tail = [];
    if (!okGroups(head) || head.length !== 8) return null;
  } else {
    head = groups(normalized.slice(0, dbl));
    tail = groups(normalized.slice(dbl + 2));
    if (!okGroups(head) || !okGroups(tail)) return null;
    if (head.length + tail.length >= 8) return null;
  }
  const zeros = new Array(8 - head.length - tail.length).fill("0");
  return [...head, ...zeros, ...tail].map((g) => parseInt(g, 16));
}

function formatIpv6(groups) {
  const hex = groups.map((g) => g.toString(16));
  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < groups.length; ) {
    if (groups[i] !== 0) { i += 1; continue; }
    let end = i;
    while (end < groups.length && groups[end] === 0) end += 1;
    const len = end - i;
    if (len >= 2 && len > bestLen) { bestStart = i; bestLen = len; }
    i = end;
  }
  if (bestStart === -1) return hex.join(":");
  return `${hex.slice(0, bestStart).join(":")}::${hex.slice(bestStart + bestLen).join(":")}`;
}

/**
 * Canonical identity used for burn tracking and rotation comparisons:
 * - IPv4: exact dotted quad.
 * - IPv6: its /64 network prefix (e.g. `2a09:bac5:509:2e6::`).
 * - Invalid/empty input: "".
 */
export function canonicalEgressIdentity(ip) {
  const value = String(ip == null ? "" : ip).trim().replace(/^\[|\]$/g, "");
  if (!value) return "";
  const v4 = parseIpv4(value);
  if (v4) return v4.join(".");
  const v6 = parseIpv6(value);
  if (!v6) return "";
  // IPv4-mapped IPv6 → treat as IPv4 instead of collapsing into ::/64.
  if (v6.slice(0, 5).every((g) => g === 0) && v6[5] === 0xffff) {
    return `${v6[6] >> 8}.${v6[6] & 0xff}.${v6[7] >> 8}.${v6[7] & 0xff}`;
  }
  return formatIpv6([...v6.slice(0, 4), 0, 0, 0, 0]);
}

/** The next Cloudflare WARP daily free-pool reset (~00:00-01:05 UTC). */
export function nextFreeReset(now = Date.now()) {
  return (Math.floor(now / DAY_MS) + 1) * DAY_MS + DAILY_RESET_OFFSET_MS;
}

/** When a burned identity becomes usable again. */
export function burnedExpiresAt(identity, at = Date.now(), until = 0) {
  // An explicit upstream retry-after wins: it is the exact moment the gateway
  // said the bucket reopens. Otherwise fall back to the /64 daily reset (or a
  // day for IPv4).
  if (Number(until) > 0) return Number(until);
  const value = String(identity || "");
  return value.includes(":") ? nextFreeReset(at) : at + BURNED_IPV4_TTL_MS;
}

/** Parse an upstream retry-after (seconds, or an HTTP date) into an epoch ms. */
export function parseRetryAfterMs(headers, now = Date.now()) {
  if (!headers) return 0;
  let raw = null;
  try {
    raw = typeof headers.get === "function"
      ? headers.get("retry-after")
      : (headers["retry-after"] ?? headers["Retry-After"] ?? null);
  } catch { raw = null; }
  if (raw == null) return 0;
  const text = String(raw).trim();
  if (!text) return 0;
  const seconds = Number(text);
  if (Number.isFinite(seconds) && seconds > 0) return now + Math.round(seconds * 1000);
  const at = Date.parse(text);
  return Number.isFinite(at) && at > now ? at : 0;
}

// In-memory state (like connectionProxy's rotation state, resets on restart).
// tunnels: port → { child, endpoint, epoch, startedAt, retiring? }
const state = {
  tunnels: new Map(),
  activePort: null,
  epoch: 0,
  lastHopAt: 0,
  lastIp: null,
  lastError: null,
  lastEndpoint: null,
  starting: null,
  draining: [],
  // Pool health (health/cooldown): consecutive limit rejections on fresh
  // identities, and the point in time when hops are allowed again.
  epochLimitCount: 0,
  cooldownUntil: 0,
  cooldownReason: null,
  cooldownLevel: 0,
  probesUsed: 0,
  outcomes: { ok: 0, limited: 0, lastAt: null, lastStatus: null },
  // Burned egress identities (canonical IPv4 / IPv6 /64) → { at, reason }.
  burnedIps: new Map(),
  lastEgressIdentity: null,
  // Per-endpoint handshake stats → { ok, fail, lastAt }.
  endpointStats: new Map(),
};

let endpointCursor = 0;
let hopChain = Promise.resolve();
let healthLoaded = false;
let healthSaving = null;

function log(tag, msg) {
  console.log(`${new Date().toISOString().slice(11, 23)} [WARP] ${tag} | ${msg}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function binName(name) {
  return process.platform === "win32" ? `${name}.exe` : name;
}

function getWarpDir() {
  return path.join(getWritableDataDir(), "warp");
}
function getBinDir() {
  return path.join(getWarpDir(), "bin");
}
function accountPath() {
  return path.join(getWarpDir(), "account.json");
}
function accountBackupPath() {
  return path.join(getWarpDir(), "account.backup.json");
}
function profilePath() {
  return path.join(getWarpDir(), "wgcf-profile.conf");
}
function wireproxyConfPath(port) {
  return path.join(getWarpDir(), `wireproxy-${port}.conf`);
}
function activeTunnel() {
  return state.activePort ? state.tunnels.get(state.activePort) || null : null;
}
function proxyUrlForPort(port) {
  return `socks5://127.0.0.1:${port}`;
}

function platformKey() {
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  return `${process.platform}-${arch}`;
}

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function downloadBuffer(url, timeoutMs = 120000, redirects = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: timeoutMs }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location && redirects > 0) {
        res.resume();
        const next = new URL(res.headers.location, url).toString();
        resolve(downloadBuffer(next, timeoutMs, redirects - 1));
        return;
      }
      if (status !== 200) {
        res.resume();
        reject(new Error(`HTTP ${status} for ${url}`));
        return;
      }
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve(Buffer.concat(chunks)));
      res.on("error", reject);
    });
    req.on("timeout", () => {
      req.destroy(new Error("download timeout"));
    });
    req.on("error", reject);
  });
}

// Minimal tar reader for wireproxy's .tar.gz asset: find the `wireproxy`
// entry and return its bytes. Avoids shelling out to `tar`.
function extractFromTarGz(tarGz, entryName) {
  const tar = zlib.gunzipSync(tarGz);
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const name = header.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");
    const size = parseInt(header.subarray(124, 136).toString("ascii").replace(/\0.*$/, "").trim() || "0", 8);
    const dataStart = offset + 512;
    if (name === entryName || name.endsWith(`/${entryName}`)) {
      return tar.subarray(dataStart, dataStart + size);
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  throw new Error(`entry ${entryName} not found in archive`);
}

async function provisionBinary(name) {
  const spec = BINARIES[name];
  const key = platformKey();
  const asset = spec?.assets?.[key];
  if (!asset) {
    throw new Error(`no pinned ${name} binary for ${key}; set WARP_${name.toUpperCase()}_PATH`);
  }
  const binDir = getBinDir();
  fs.mkdirSync(binDir, { recursive: true });
  const dest = path.join(binDir, binName(name));
  const tmp = `${dest}.download`;
  log("BIN", `downloading ${name} v${spec.version} (${key})`);
  const body = await downloadBuffer(asset.url);
  const actual = sha256(body);
  if (actual !== asset.sha256) {
    throw new Error(`${name} checksum mismatch (expected ${asset.sha256}, got ${actual})`);
  }
  const binary = asset.archive ? extractFromTarGz(body, name) : body;
  fs.writeFileSync(tmp, binary);
  fs.chmodSync(tmp, 0o755);
  fs.renameSync(tmp, dest);
  return dest;
}

async function ensureBin(name) {
  const override = String(process.env[`WARP_${name.toUpperCase()}_PATH`] || "").trim();
  if (override) {
    if (fs.existsSync(override)) return override;
    throw new Error(`WARP_${name.toUpperCase()}_PATH points to a missing file: ${override}`);
  }
  const existing = path.join(getBinDir(), binName(name));
  if (fs.existsSync(existing)) return existing;
  if (process.platform === "win32") {
    throw new Error(`${binName(name)} not found; set WARP_${name.toUpperCase()}_PATH`);
  }
  return await provisionBinary(name);
}

// ─── WireGuard profile / wireproxy config ─────────────────────────────────

export function parseWireguardProfile(profileText) {
  const sections = {};
  let current = null;
  for (const rawLine of String(profileText || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const header = line.match(/^\[([A-Za-z]+)\]$/);
    if (header) {
      current = header[1];
      sections[current] = sections[current] || {};
      continue;
    }
    if (!current) continue;
    const kv = line.match(/^([A-Za-z]+)\s*=\s*(.+)$/);
    if (!kv) continue;
    const prev = sections[current][kv[1]];
    sections[current][kv[1]] = prev ? `${prev}, ${kv[2].trim()}` : kv[2].trim();
  }
  const iface = sections.Interface || {};
  const peer = sections.Peer || {};
  const out = {
    address: iface.Address || "",
    privateKey: iface.PrivateKey || "",
    dns: iface.DNS || "1.1.1.1, 1.0.0.1",
    mtu: iface.MTU || "1280",
    publicKey: peer.PublicKey || "",
    endpoint: peer.Endpoint || "",
  };
  if (!out.address || !out.privateKey || !out.publicKey) {
    throw new Error("wireguard profile is missing Interface.Address/PrivateKey or Peer.PublicKey");
  }
  return out;
}

export function buildWireproxyConfig(profileText, { port = BASE_PORT, endpoint = WARP_ENDPOINTS[0] } = {}) {
  const p = parseWireguardProfile(profileText);
  return [
    "[Interface]",
    `Address = ${p.address}`,
    `PrivateKey = ${p.privateKey}`,
    `DNS = ${p.dns}`,
    `MTU = ${p.mtu}`,
    "",
    "[Peer]",
    `PublicKey = ${p.publicKey}`,
    `Endpoint = ${endpoint}`,
    "AllowedIPs = 0.0.0.0/0, ::/0",
    "PersistentKeepalive = 25",
    "",
    "[Socks5]",
    `BindAddress = 127.0.0.1:${port}`,
    "",
  ].join("\n");
}

export function generateX25519Keypair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("x25519");
  return {
    publicKey: publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("base64"),
    privateKey: privateKey.export({ type: "pkcs8", format: "der" }).subarray(-32).toString("base64"),
  };
}

/**
 * Convert a Cloudflare WARP registration response into a WireGuard profile.
 * Pure: no I/O, so it is unit-testable against a captured response.
 */
export function profileFromRegistration(registration, privateKey) {
  const peer = registration?.config?.peers?.[0];
  const addresses = registration?.config?.interface?.addresses || {};
  const peerKey = peer?.public_key;
  const v4 = addresses.v4;
  const v6 = addresses.v6;
  if (!peerKey || !v4 || !v6) {
    throw new Error("WARP registration response is missing peer public key or interface addresses");
  }
  if (!privateKey) throw new Error("WARP registration needs the account private key");
  const endpoint = peer?.endpoint?.host || "engage.cloudflareclient.com:2408";
  const profile = [
    "[Interface]",
    `PrivateKey = ${privateKey}`,
    `Address = ${v4}/32, ${v6}/128`,
    "DNS = 1.1.1.1, 1.0.0.1",
    "MTU = 1280",
    "",
    "[Peer]",
    `PublicKey = ${peerKey}`,
    "AllowedIPs = 0.0.0.0/0, ::/0",
    `Endpoint = ${endpoint}`,
    "PersistentKeepalive = 25",
    "",
  ].join("\n");
  return {
    profile,
    endpoint,
    account: {
      privateKey,
      publicKey: registration?.key || null,
      peerPublicKey: peerKey,
      addressV4: v4,
      addressV6: v6,
      endpoint,
      license: registration?.account?.license || null,
      deviceId: registration?.id || null,
      createdAt: new Date().toISOString(),
    },
  };
}

// ─── SOCKS5 readiness probe (no external tools) ───────────────────────────

export function socksProbe({ port = BASE_PORT, host = "www.cloudflare.com", targetPort = 443, timeoutMs = 1500 } = {}) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    let stage = 0;
    let buffer = Buffer.alloc(0);
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    socket.on("error", () => finish(false));
    socket.on("close", () => finish(false));
    socket.on("connect", () => {
      stage = 1;
      socket.write(Buffer.from([0x05, 0x01, 0x00]));
    });
    const hostBuf = Buffer.from(host, "utf8");
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (stage === 1 && buffer.length >= 2) {
        if (buffer[0] !== 0x05 || buffer[1] !== 0x00) return finish(false);
        buffer = buffer.subarray(2);
        const req = Buffer.concat([
          Buffer.from([0x05, 0x01, 0x00, 0x03, hostBuf.length]),
          hostBuf,
          Buffer.from([targetPort >> 8, targetPort & 0xff]),
        ]);
        stage = 2;
        socket.write(req);
      }
      if (stage === 2 && buffer.length >= 4) {
        // Reply: VER REP RSV ATYP ... — REP 0 = succeeded, tunnel is live.
        finish(buffer[0] === 0x05 && buffer[1] === 0x00);
      }
    });
  });
}

// ─── HTTPS over SOCKS5 (used to register the next device through the tunnel)

function decodeChunked(buffer) {
  const out = [];
  let offset = 0;
  while (offset < buffer.length) {
    const lineEnd = buffer.indexOf("\r\n", offset);
    if (lineEnd === -1) break;
    const size = parseInt(buffer.subarray(offset, lineEnd).toString("ascii").trim(), 16);
    if (!Number.isFinite(size) || size === 0) break;
    const start = lineEnd + 2;
    out.push(buffer.subarray(start, start + size));
    offset = start + size + 2;
  }
  return Buffer.concat(out);
}

function parseHttpResponse(buffer) {
  const sep = buffer.indexOf("\r\n\r\n");
  if (sep === -1) throw new Error("incomplete HTTP response");
  const head = buffer.subarray(0, sep).toString("latin1");
  let body = buffer.subarray(sep + 4);
  const lines = head.split("\r\n");
  const status = Number((lines[0].match(/^HTTP\/1\.[01] (\d{3})/) || [])[1] || 0);
  const headers = {};
  for (const line of lines.slice(1)) {
    const i = line.indexOf(":");
    if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  if (String(headers["transfer-encoding"] || "").toLowerCase().includes("chunked")) {
    body = decodeChunked(body);
  }
  return { status, headers, body };
}

/**
 * POST the WARP registration payload through a SOCKS5 proxy using node's own
 * TLS stack (no shelling out to curl). Resolves to { status, body }.
 */
export function httpsPostViaSocks5({ socksPort, host = WARP_REG_API, path: reqPath = WARP_REG_PATH, headers = {}, body = "", timeoutMs = REGISTER_TIMEOUT_MS }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket?.destroy(); } catch { /* ignore */ }
      fn(value);
    };
    const timer = setTimeout(() => finish(reject, new Error("registration request timed out")), timeoutMs);
    let socket;
    let tlsSocket;
    let stage = 0;
    let s5buf = Buffer.alloc(0);
    const chunks = [];

    socket = net.connect({ host: "127.0.0.1", port: socksPort });
    socket.on("error", (e) => finish(reject, e));
    socket.on("close", () => {
      if (!settled && stage === 4) finish(reject, new Error("connection closed before response completed"));
    });
    socket.on("connect", () => {
      stage = 1;
      socket.write(Buffer.from([0x05, 0x01, 0x00]));
    });

    const hostBuf = Buffer.from(host, "utf8");
    socket.on("data", (chunk) => {
      if (stage === 4) return;
      s5buf = Buffer.concat([s5buf, chunk]);
      if (stage === 1 && s5buf.length >= 2) {
        if (s5buf[0] !== 0x05 || s5buf[1] !== 0x00) return finish(reject, new Error("SOCKS5 auth rejected"));
        s5buf = s5buf.subarray(2);
        const req = Buffer.concat([
          Buffer.from([0x05, 0x01, 0x00, 0x03, hostBuf.length]),
          hostBuf,
          Buffer.from([443 >> 8, 443 & 0xff]),
        ]);
        stage = 2;
        socket.write(req);
      }
      if (stage === 2 && s5buf.length >= 4) {
        if (s5buf[0] !== 0x05) return finish(reject, new Error("bad SOCKS5 reply version"));
        if (s5buf[1] !== 0x00) return finish(reject, new Error(`SOCKS5 connect failed (rep ${s5buf[1]})`));
        const atyp = s5buf[3];
        const addrLen = atyp === 0x01 ? 4 : atyp === 0x04 ? 16 : 1 + s5buf[4];
        const total = 4 + addrLen + 2;
        if (s5buf.length < total) return;
        s5buf = s5buf.subarray(total);
        stage = 3;
        startTls();
      }
    });
    const startTls = () => {
      tlsSocket = tls.connect({
        socket,
        servername: host,
        ALPNProtocols: ["http/1.1"],
        rejectUnauthorized: true,
      }, () => {
        stage = 4;
        const bodyBuf = Buffer.from(body, "utf8");
        const head = [
          `POST ${reqPath} HTTP/1.1`,
          `Host: ${host}`,
          "Content-Type: application/json",
          `Content-Length: ${bodyBuf.length}`,
          "User-Agent: okhttp/3.12.1",
          "CF-Client-Version: a-6.11-2223",
          "Accept: application/json",
          ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
          "Connection: close",
          "",
          "",
        ].join("\r\n");
        tlsSocket.write(head);
        tlsSocket.write(bodyBuf);
      });
      tlsSocket.on("data", (d) => chunks.push(d));
      tlsSocket.on("end", () => {
        try {
          finish(resolve, parseHttpResponse(Buffer.concat(chunks)));
        } catch (e) { finish(reject, e); }
      });
      tlsSocket.on("error", (e) => finish(reject, e));
    };
  });
}

/**
 * GET a small HTTPS resource through a SOCKS5 port (node TLS, no curl). Used
 * for the Cloudflare trace proof that the egress really is WARP and which IP it
 * leaves from. Resolves to { status, body }.
 */
export function httpsGetViaSocks5({ socksPort, host = "www.cloudflare.com", reqPath = "/cdn-cgi/trace", timeoutMs = 4000 }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let socket = null;
    let tlsSocket = null;
    const timer = setTimeout(() => finish(reject, new Error("trace request timed out")), timeoutMs);
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { tlsSocket?.destroy(); } catch { /* ignore */ }
      try { socket?.destroy(); } catch { /* ignore */ }
      fn(value);
    };
    let stage = 0, s5buf = Buffer.alloc(0);
    const chunks = [];
    socket = net.connect({ host: "127.0.0.1", port: socksPort });
    socket.on("error", (e) => finish(reject, e));
    socket.on("connect", () => { stage = 1; socket.write(Buffer.from([0x05, 0x01, 0x00])); });
    const hostBuf = Buffer.from(host, "utf8");
    socket.on("data", (chunk) => {
      if (stage === 4) return;
      s5buf = Buffer.concat([s5buf, chunk]);
      if (stage === 1 && s5buf.length >= 2) {
        if (s5buf[0] !== 0x05 || s5buf[1] !== 0x00) return finish(reject, new Error("SOCKS5 auth rejected"));
        s5buf = s5buf.subarray(2);
        stage = 2;
        socket.write(Buffer.concat([Buffer.from([0x05, 0x01, 0x00, 0x03, hostBuf.length]), hostBuf, Buffer.from([443 >> 8, 443 & 0xff])]));
      }
      if (stage === 2 && s5buf.length >= 4) {
        if (s5buf[0] !== 0x05) return finish(reject, new Error("bad SOCKS5 reply version"));
        if (s5buf[1] !== 0x00) return finish(reject, new Error(`SOCKS5 connect failed (rep ${s5buf[1]})`));
        const atyp = s5buf[3];
        const addrLen = atyp === 0x01 ? 4 : atyp === 0x04 ? 16 : 1 + s5buf[4];
        const total = 4 + addrLen + 2;
        if (s5buf.length < total) return;
        s5buf = s5buf.subarray(total);
        stage = 3;
        tlsSocket = tls.connect({ socket, servername: host, ALPNProtocols: ["http/1.1"], rejectUnauthorized: true }, () => {
          stage = 4;
          tlsSocket.write([
            `GET ${reqPath} HTTP/1.1`,
            `Host: ${host}`,
            "Accept: text/plain",
            "Connection: close",
            "",
            "",
          ].join("\r\n"));
        });
        tlsSocket.on("data", (d) => chunks.push(d));
        tlsSocket.on("end", () => {
          try {
            finish(resolve, parseHttpResponse(Buffer.concat(chunks)));
          } catch (e) { finish(reject, e); }
        });
        tlsSocket.on("error", (e) => finish(reject, e));
      }
    });
  });
}

/**
 * Read the Cloudflare trace through a SOCKS5 port and extract the egress
 * identity. Returns { ip, warp, colo, identity, burned } or null.
 * This is LarpCode's readiness proof: a tunnel is only really usable when a
 * TLS request through it reports warp=on with an exit ip.
 */
export async function probeEgressIdentity(socksPort, { timeoutMs = 4000, logApi = null } = {}) {
  try {
    const res = await httpsGetViaSocks5({ socksPort, timeoutMs });
    if (res.status !== 200) return null;
    const kv = {};
    for (const line of String(res.body || "").split(/\r?\n/)) {
      const i = line.indexOf("=");
      if (i > 0) kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    if (!kv.ip) return null;
    const identity = canonicalEgressIdentity(kv.ip);
    return {
      ip: kv.ip,
      warp: kv.warp || null,
      colo: kv.colo || null,
      identity: identity || null,
      burned: isBurnedIdentity(identity),
    };
  } catch (error) {
    (logApi?.debug || log)("TRACE", `trace probe failed on ${socksPort}: ${String(error?.message || error).slice(0, 80)}`);
    return null;
  }
}

// ─── Burned egress identities (IPv6 /64, IPv4 exact) ──────────────────────

function isBurnedIdentity(identity) {
  if (!identity) return false;
  const entry = state.burnedIps.get(identity);
  if (!entry) return false;
  if (burnedExpiresAt(identity, entry.at, entry.until) <= Date.now()) {
    state.burnedIps.delete(identity);
    return false;
  }
  return true;
}

/** Burn an egress identity so a hop never activates it again until its reset. */
export function burnEgressIdentity(identity, reason = "free-limit", now = Date.now(), until = 0) {
  const canonical = canonicalEgressIdentity(identity);
  if (!canonical) return null;
  // Already burned (and not expired): keep the original timestamp/expiry and do
  // not log or write again — the same /64 can be refused several times in one
  // request loop (pre-hop burn + outcome record).
  const existing = state.burnedIps.get(canonical);
  if (existing && burnedExpiresAt(canonical, existing.at, existing.until) > now) return canonical;
  state.burnedIps.set(canonical, { at: now, reason, until: Number(until) > 0 ? Number(until) : 0 });
  // Keep the map bounded: drop expired entries first, then the oldest.
  for (const [key, entry] of state.burnedIps) {
    if (burnedExpiresAt(key, entry.at, entry.until) <= now) state.burnedIps.delete(key);
  }
  while (state.burnedIps.size > 200) {
    const oldest = [...state.burnedIps.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (!oldest) break;
    state.burnedIps.delete(oldest[0]);
  }
  log("BURN", `burned egress identity ${canonical} (${reason}); blocked until ${new Date(burnedExpiresAt(canonical, now, until)).toISOString()}`);
  // Fire-and-forget durable write; the burn set must survive a restart.
  // loadHealth() first: saveHealth() writes the WHOLE snapshot, so writing
  // before the on-disk cooldown has been read would clobber a persisted
  // cooldown with zero (the "rotated" branch burns before any loadHealth).
  try {
    loadHealth();
    void saveHealth();
  } catch { /* best effort */ }
  return canonical;
}

/** True when the given IP (or its /64) was already burned. */
export function isBurnedIp(ip, now = Date.now()) {
  const canonical = canonicalEgressIdentity(ip);
  if (!canonical) return false;
  const entry = state.burnedIps.get(canonical);
  if (!entry) return false;
  return burnedExpiresAt(canonical, entry.at, entry.until) > now;
}

// ─── Endpoint ranking ────────────────────────────────────────────────────

function noteEndpointResult(endpoint, ok) {
  if (!endpoint) return;
  if (!state.endpointStats.has(endpoint)) state.endpointStats.set(endpoint, { ok: 0, fail: 0, lastAt: 0 });
  const stat = state.endpointStats.get(endpoint);
  if (ok) stat.ok += 1; else stat.fail += 1;
  stat.lastAt = Date.now();
}

/**
 * Order endpoints by observed handshake success (best first), keeping the pool
 * order for untried/equal ones. A dead endpoint therefore sinks to the back
 * instead of costing a race slot every hop.
 */
export function rankWarpEndpoints(pool = warpEndpointPool(), stats = state.endpointStats) {
  return [...pool].sort((a, b) => {
    const sa = stats.get(a) || { ok: 0, fail: 0 };
    const sb = stats.get(b) || { ok: 0, fail: 0 };
    const score = (s) => (s.ok * 2) - s.fail;
    const diff = score(sb) - score(sa);
    return diff !== 0 ? diff : pool.indexOf(a) - pool.indexOf(b);
  });
}

// ─── Account registration ─────────────────────────────────────────────────

function buildRegisterPayload(publicKey) {
  return JSON.stringify({
    key: publicKey,
    install_id: "",
    fcm_token: "",
    tos: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
    model: "PC",
    type: "Linux",
    locale: "en_US",
  });
}

function registerDirect(publicKey) {
  return new Promise((resolve, reject) => {
    const body = buildRegisterPayload(publicKey);
    const req = https.request({
      host: WARP_REG_API,
      path: WARP_REG_PATH,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
        "User-Agent": "okhttp/3.12.1",
        "CF-Client-Version": "a-6.11-2223",
        Accept: "application/json",
      },
      timeout: REGISTER_TIMEOUT_MS,
    }, (res) => {
      const chunks = [];
      res.on("data", (d) => chunks.push(d));
      res.on("end", () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("timeout", () => req.destroy(new Error("registration timeout")));
    req.on("error", reject);
    req.end(body);
  });
}

function registerViaRelay(relayUrl, publicKey) {
  return new Promise((resolve, reject) => {
    const body = buildRegisterPayload(publicKey);
    const url = new URL(relayUrl);
    const transport = url.protocol === "https:" ? https : http;
    const req = transport.request({
      host: url.hostname,
      port: url.port || (url.protocol === "https:" ? 443 : 80),
      path: url.pathname || "/",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
        "x-relay-target": `https://${WARP_REG_API}`,
        "x-relay-path": WARP_REG_PATH,
      },
      timeout: REGISTER_TIMEOUT_MS,
    }, (res) => {
      const chunks = [];
      res.on("data", (d) => chunks.push(d));
      res.on("end", () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("timeout", () => req.destroy(new Error("relay registration timeout")));
    req.on("error", reject);
    req.end(body);
  });
}

// node:http is only needed for plain-http relay URLs.
async function registerDevice(publicKey, via) {
  let res;
  if (via?.type === "socks") {
    res = await httpsPostViaSocks5({ socksPort: via.port, body: buildRegisterPayload(publicKey) });
  } else if (via?.type === "relay") {
    res = await registerViaRelay(via.url, publicKey);
  } else {
    res = await registerDirect(publicKey);
  }
  let parsed = null;
  try { parsed = JSON.parse(res.body); } catch { /* keep null */ }
  if (res.status !== 200 || !parsed?.config) {
    const detail = parsed?.errors?.[0]?.message || String(res.body || "").trim().slice(0, 160);
    return { ok: false, status: res.status, error: `WARP registration ${res.status}: ${detail}` };
  }
  return { ok: true, registration: parsed };
}

function saveAccount(account) {
  const dir = getWarpDir();
  fs.mkdirSync(dir, { recursive: true });
  const current = accountPath();
  if (fs.existsSync(current)) {
    try { fs.copyFileSync(current, accountBackupPath()); } catch { /* ignore */ }
  }
  fs.writeFileSync(current, JSON.stringify(account, null, 2));
}

function loadAccount() {
  try {
    const parsed = JSON.parse(fs.readFileSync(accountPath(), "utf8"));
    return parsed?.privateKey && parsed?.peerPublicKey && parsed?.addressV4 && parsed?.addressV6 ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Register a fresh WARP device and persist its WireGuard profile.
 * `via` selects the path: { type: "socks", port } through a running tunnel,
 * { type: "relay", url } through a Cloudflare relay, or direct.
 */
export async function registerFreshAccount(via = { type: "direct" }) {
  const { publicKey, privateKey } = generateX25519Keypair();
  const result = await registerDevice(publicKey, via);
  if (!result.ok) return result;
  let built;
  try {
    built = profileFromRegistration(result.registration, privateKey);
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
  fs.mkdirSync(getWarpDir(), { recursive: true });
  fs.writeFileSync(profilePath(), built.profile);
  saveAccount(built.account);
  return { ok: true, account: built.account, via: via?.type || "direct" };
}

// ─── Tunnel lifecycle ─────────────────────────────────────────────────────

function killStaleWireproxy() {
  return new Promise((resolve) => {
    const dir = getWarpDir();
    if (/['";`$]/.test(dir)) { resolve(); return; }
    try {
      // Matches wireproxy-<port>.conf for every slot.
      execFile("pkill", ["-f", path.join(dir, "wireproxy")], () => resolve());
    } catch {
      resolve();
    }
  });
}

// A wireproxy that is NOT in state.tunnels but still holds a slot port (left by
// a previous process, a lost race, or a kill that raced a spawn) keeps the port
// bound. The next hop then spawns on that port, the new child cannot bind and
// exits immediately, and the hop reports "fresh tunnel exited before it could be
// activated" forever. Sweep those orphans and reclaim the port before spawning.
export function parseWireproxyProcesses(psOutput, prefix) {
  const out = [];
  for (const line of String(psOutput || "").split("\n")) {
    const m = line.trim().match(/^(\d+)\s+(.*)$/);
    if (!m) continue;
    const pid = Number(m[1]);
    const args = m[2];
    if (!args.includes(prefix)) continue;
    const conf = args.match(/wireproxy-(\d+)\.conf/);
    out.push({ pid, args, port: conf ? Number(conf[1]) : null });
  }
  return out;
}

async function sweepOrphanWireproxies() {
  const tracked = new Set();
  for (const tunnel of state.tunnels.values()) {
    if (tunnel?.child?.pid) tracked.add(tunnel.child.pid);
  }
  const dir = getWarpDir();
  if (/['";`$]/.test(dir)) return [];
  const prefix = path.join(dir, "wireproxy");
  const psOutput = await new Promise((resolve) => {
    execFile("ps", ["-eo", "pid,args"], (err, stdout) => resolve(err ? "" : String(stdout || "")));
  });
  const killed = [];
  for (const proc of parseWireproxyProcesses(psOutput, prefix)) {
    if (tracked.has(proc.pid) || proc.pid === process.pid) continue;
    if (proc.port !== null && !PORTS.includes(proc.port)) continue;
    try {
      process.kill(proc.pid, "SIGKILL");
      killed.push(proc.pid);
    } catch { /* already gone */ }
  }
  if (killed.length) log("TUNNEL", `killed ${killed.length} orphan wireproxy (${killed.join(",")}) to free slot ports`);
  if (killed.length) await sleep(200);
  return killed;
}

// A slot port is reclaimable once nothing answers SOCKS on it any more.
async function reclaimPort(port) {
  if (!PORTS.includes(port)) return true;
  if (await socketsProbeAlive(port)) {
    await sweepOrphanWireproxies();
  }
  const deadline = Date.now() + 2500;
  while (Date.now() < deadline) {
    if (!(await socksProbe({ port, timeoutMs: 500 }))) return true;
    await sleep(200);
  }
  return false;
}

function socketsProbeAlive(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    let done = false;
    const finish = (alive) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(alive);
    };
    const timer = setTimeout(() => finish(false), 700);
    socket.on("connect", () => finish(true));
    socket.on("error", () => finish(false));
  });
}

function killTunnel(port) {
  const tunnel = state.tunnels.get(port);
  if (!tunnel) return;
  state.tunnels.delete(port);
  if (tunnel.retireTimer) clearTimeout(tunnel.retireTimer);
  try { tunnel.child?.kill("SIGKILL"); } catch { /* ignore */ }
  if (state.activePort === port) state.activePort = null;
  state.draining = state.draining.filter((p) => p !== port);
}

function killAllTunnels() {
  for (const port of [...state.tunnels.keys()]) killTunnel(port);
  state.activePort = null;
  state.draining = [];
}

function retireTunnel(port, graceMs = GRACE_MS) {
  const tunnel = state.tunnels.get(port);
  if (!tunnel) return;
  if (state.draining.includes(port)) return;
  state.draining.push(port);
  tunnel.retiring = true;
  tunnel.retireTimer = setTimeout(() => killTunnel(port), graceMs);
  if (tunnel.retireTimer.unref) tunnel.retireTimer.unref();
}

function pickFreePort(preferred = null) {
  if (preferred && !state.tunnels.has(preferred)) return preferred;
  for (const port of PORTS) {
    if (!state.tunnels.has(port)) return port;
  }
  // All slots busy: drain the oldest retiring tunnel immediately.
  const oldest = state.draining[0];
  if (oldest) {
    killTunnel(oldest);
    return oldest;
  }
  return null;
}

// Reserve distinct free ports for a parallel race. `state.tunnels` only lists
// already-spawned tunnels, so reservations must be tracked locally.
function reservePorts(count, preferred = null) {
  const ports = [];
  const taken = new Set();
  for (let i = 0; i < count; i++) {
    const candidate = i === 0 && preferred && !state.tunnels.has(preferred) && !taken.has(preferred)
      ? preferred
      : PORTS.find((p) => !state.tunnels.has(p) && !taken.has(p));
    if (candidate === undefined || candidate === null) {
      if (ports.length > 0) break;
      // No free slot at all: reclaim the oldest draining tunnel.
      const oldest = state.draining[0];
      if (oldest === undefined) return [];
      killTunnel(oldest);
      taken.delete(oldest);
      ports.push(oldest);
      continue;
    }
    taken.add(candidate);
    ports.push(candidate);
  }
  return ports;
}

/** Identity the request behind these credentials was routed through (the
 *  tunnel that owned its proxy port), falling back to the active one. */
export function portFromProxyUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw.includes("://") ? raw : `socks5://${raw}`);
    const port = Number(parsed.port);
    if (Number.isInteger(port) && port > 0) return port;
  } catch { /* fall through to the manual scan */ }
  // Manual scan: the port is the digits after the LAST colon of the host part.
  const match = raw.match(/:([0-9]{1,5})(?:[/?#]|$)/);
  return match ? Number(match[1]) : null;
}

function routedIdentity(credentials) {
  const port = portFromProxyUrl(credentials?.providerSpecificData?.connectionProxyUrl);
  if (port) {
    const tunnel = state.tunnels.get(port);
    if (tunnel?.identity) return tunnel.identity;
  }
  const active = activeTunnel();
  return active?.identity || state.lastEgressIdentity || null;
}

function attempt_token_cancel(attempts, winnerPort) {
  for (const attempt of attempts) {
    if (attempt.port === winnerPort) continue;
    attempt.token.cancelled = true;
    killTunnel(attempt.port);
  }
}

async function spawnTunnelOn(port, endpoint, token = null) {
  const wireproxy = await ensureBin("wireproxy");
  // A race loser may be cancelled while it is still awaiting ensureBin / the
  // port reclaim. Without this check it would spawn AFTER the winner was
  // picked and stay alive untracked (the orphan that broke the next hop).
  if (token?.cancelled) return false;
  // The slot must actually be free: an orphan wireproxy (not tracked by
  // state.tunnels) would keep the port bound, the new child would exit at once
  // and the hop would fail with "fresh tunnel exited before it could be activated".
  if (!(await reclaimPort(port))) {
    state.lastError = `slot port ${port} still bound by a foreign listener`;
    return false;
  }
  if (token?.cancelled) return false;
  const confPath = wireproxyConfPath(port);
  const profile = fs.readFileSync(profilePath(), "utf8");
  fs.writeFileSync(confPath, buildWireproxyConfig(profile, { port, endpoint }));
  const logPath = path.join(getWarpDir(), "wireproxy.log");
  const logFd = fs.openSync(logPath, "a");
  let child;
  try {
    child = spawn(wireproxy, ["-c", confPath], {
      cwd: getWarpDir(),
      stdio: ["ignore", logFd, logFd],
    });
  } finally {
    try { fs.closeSync(logFd); } catch { /* ignore */ }
  }
  if (token?.cancelled) {
    try { child.kill("SIGKILL"); } catch { /* ignore */ }
    return false;
  }
  const tunnel = {
    port,
    child,
    endpoint,
    epoch: state.epoch,
    startedAt: new Date().toISOString(),
    retiring: false,
    retireTimer: null,
    identity: null,
    ip: null,
  };
  state.tunnels.set(port, tunnel);
  state.lastEndpoint = endpoint;
  child.on("exit", () => {
    const current = state.tunnels.get(port);
    if (current === tunnel) {
      state.tunnels.delete(port);
      if (state.activePort === port) state.activePort = null;
      state.draining = state.draining.filter((p) => p !== port);
    }
  });
  child.on("error", (e) => {
    state.lastError = String(e?.message || e);
  });

  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (state.tunnels.get(port) !== tunnel) return false;
    if (await socksProbe({ port, timeoutMs: 1200 })) {
      noteEndpointResult(endpoint, true);
      return true;
    }
    await sleep(250);
  }
  noteEndpointResult(endpoint, false);
  killTunnel(port);
  return false;
}

// Race several WARP endpoints at once: each handshake lands on its own port and
// the first tunnel that answers a SOCKS probe wins, the rest are killed. A
// sequential sweep costs a whole READY_TIMEOUT_MS per dead endpoint, which is
// what made early hops take ~10s; the race finishes in one timeout window.
async function bringUpOnEndpoints({ preferredPort = null } = {}) {
  const pool = warpEndpointPool();
  // Best-observed endpoints first; the untried ones keep pool order.
  const ranked = rankWarpEndpoints(pool);
  const endpoints = ranked.map((_, i) => ranked[(endpointCursor + i) % ranked.length]);
  const winners = [];

  while (endpoints.length > 0) {
    const batch = endpoints.splice(0, RACE_WIDTH);
    const ports = reservePorts(batch.length, preferredPort);
    if (ports.length === 0) break;
    const attempts = batch.slice(0, ports.length).map((endpoint, i) => ({
      endpoint,
      port: ports[i],
      token: { cancelled: false },
    }));

    const settled = await new Promise((resolve) => {
      let pending = attempts.length;
      let done = false;
      const results = [];
      const finish = (winner) => {
        if (done) return;
        done = true;
        resolve({ winner, results });
      };
      for (const attempt of attempts) {
        spawnTunnelOn(attempt.port, attempt.endpoint, attempt.token).then((ok) => {
          results.push({ ...attempt, ok });
          if (ok) finish({ ...attempt, ok: true });
          else if (--pending === 0) finish(null);
        });
      }
    });

    if (settled.winner) {
      const tunnel = state.tunnels.get(settled.winner.port) || null;
      if (tunnel) {
        // Keep the winner; drop every other tunnel started for this race.
        // Cancelling the token covers a loser still awaiting ensureBin, which
        // killTunnel alone would miss (nothing registered yet → leaked child).
        for (const attempt of attempts) {
          if (attempt.port === settled.winner.port) continue;
          attempt.token.cancelled = true;
          killTunnel(attempt.port);
        }
        // Readiness proof (LarpCode): the tunnel is only proven usable once a
        // TLS request through it reports warp=on with an exit IP. A tunnel that
        // cannot fetch the trace is treated as a failed attempt.
        const proof = await probeEgressIdentity(settled.winner.port, { timeoutMs: 4000 });
        if (!proof || proof.warp !== "on") {
          noteEndpointResult(settled.winner.endpoint, false);
          attempt_token_cancel(attempts, settled.winner.port);
          killTunnel(settled.winner.port);
          winners.push(`${settled.winner.endpoint} (no trace)`);
          continue;
        }
        state.lastIp = proof.ip;
        state.lastEgressIdentity = proof.identity || null;
        tunnel.identity = proof.identity || null;
        tunnel.ip = proof.ip || null;
        if (state.endpointStats.has(settled.winner.endpoint)) {
          state.endpointStats.get(settled.winner.endpoint).lastAt = Date.now();
        }
        const rankedPool = warpEndpointPool();
        const idx = rankedPool.indexOf(settled.winner.endpoint);
        endpointCursor = idx >= 0 ? (idx + 1) % rankedPool.length : endpointCursor;
        state.lastError = null;
        state.lastEndpoint = settled.winner.endpoint;
        return { ok: true, port: settled.winner.port, endpoint: settled.winner.endpoint, tunnel, identity: proof };
      }
      // The child exited (or was retired) between the probe and here: treat the
      // attempt as failed and keep trying the remaining endpoints.
      for (const attempt of attempts) {
        attempt.token.cancelled = true;
        killTunnel(attempt.port);
      }
      winners.push(`${settled.winner.endpoint} (exited)`);
      continue;
    }
    for (const attempt of attempts) {
      attempt.token.cancelled = true;
      killTunnel(attempt.port);
    }
    winners.push(attempts.map((a) => a.endpoint).join(","));
  }

  return { ok: false, error: winners.length ? `tunnel not ready via ${winners.join(" / ")}` : "no free local port" };
}

function relayUrlList(extra = []) {
  const out = [];
  const push = (raw) => {
    const value = String(raw || "").trim();
    if (!value || out.includes(value)) return;
    try {
      const parsed = new URL(value);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") out.push(parsed.toString());
    } catch { /* ignore invalid */ }
  };
  for (const raw of String(process.env.WARP_REGISTER_RELAY || "").split(",")) push(raw);
  for (const raw of extra) push(raw);
  return out;
}

// Relay URLs (Cloudflare/Vercel/Deno/Netlify workers) supplied by the app layer
// so the engine itself never imports the DB. They bootstrap the first WARP
// device when Cloudflare rate-limits registration from this host IP.
let configuredRelays = [];

/** Set the relay base URLs the engine may use to bootstrap registration. */
export function setRegisterRelays(urls = []) {
  configuredRelays = Array.isArray(urls) ? urls.filter((u) => typeof u === "string") : [];
}

async function registerViaActiveTunnelOrFallback() {
  const active = activeTunnel();
  const attempts = [];
  if (active) attempts.push({ type: "socks", port: active.port });
  for (const url of relayUrlList(configuredRelays)) attempts.push({ type: "relay", url });
  attempts.push({ type: "direct" });
  const errors = [];
  for (const via of attempts) {
    try {
      const result = await registerFreshAccount(via);
      if (result.ok) return { ...result, viaType: via.type };
      errors.push(`${via.type}: ${result.error}`);
    } catch (error) {
      errors.push(`${via.type}: ${String(error?.message || error)}`);
    }
  }
  return { ok: false, error: errors.join(" | ").slice(0, 400) };
}

async function start() {
  fs.mkdirSync(getWarpDir(), { recursive: true });
  await ensureBin("wireproxy");
  // Sweep untracked wireproxies holding our slot ports (left by a previous
  // process or a lost race). Tracked tunnels — including draining ones still
  // serving in-flight requests — are kept.
  await sweepOrphanWireproxies();

  // A profile on disk is enough to bring a tunnel up (e.g. one written by an
  // older wgcf-based install); registration is only needed when it is missing.
  const hasProfile = fs.existsSync(profilePath());
  if (!hasProfile) {
    const reg = await registerViaActiveTunnelOrFallback();
    if (!reg.ok) throw new Error(`WARP registration failed: ${reg.error}`);
    log("REG", `registered fresh WARP device via ${reg.viaType}`);
  }

  let brought = await bringUpOnEndpoints({ preferredPort: BASE_PORT });
  if (!brought.ok) {
    // The stored device may be stale; register a fresh one and retry once.
    const reg = await registerViaActiveTunnelOrFallback();
    if (reg.ok) brought = await bringUpOnEndpoints({ preferredPort: BASE_PORT });
  }
  if (!brought.ok) {
    throw new Error(`wireproxy tunnel not ready within ${READY_TIMEOUT_MS / 1000}s per endpoint (port ${BASE_PORT})`);
  }
  const started = state.tunnels.get(brought.port);
  if (!started) throw new Error("WARP tunnel exited while starting");
  state.activePort = brought.port;
  started.epoch = state.epoch;
  state.lastError = null;
  if (brought.identity?.ip) state.lastIp = brought.identity.ip;
  if (brought.identity?.identity) state.lastEgressIdentity = brought.identity.identity;
  log("START", `tunnel up via ${proxyUrlForPort(brought.port)} | endpoint ${brought.endpoint}${state.lastIp ? ` | egress ${state.lastIp}` : ""}`);
}

export async function ensureStarted() {
  const current = activeTunnel();
  if (current && await socksProbe({ port: current.port, timeoutMs: 1200 })) return true;
  if (state.starting) return await state.starting;
  if (current) {
    // Tunnel exists but is not dialable any more (dead handshake) — drain it.
    retireTunnel(current.port, 0);
  }
  state.starting = start()
    .then(() => true)
    .catch((e) => {
      state.lastError = String(e?.message || e);
      log("START", `failed: ${state.lastError}`);
      return false;
    })
    .finally(() => { state.starting = null; });
  return await state.starting;
}

async function doHop() {
  log("HOP", "rotating to a fresh WARP account");
  await sweepOrphanWireproxies();
  const previousPort = state.activePort;
  const previousTunnel = activeTunnel();
  const prevAccount = loadAccount();
  const prevProfile = fs.existsSync(profilePath()) ? fs.readFileSync(profilePath(), "utf8") : null;

  let last = { ok: false, error: "no attempt" };
  for (let attempt = 1; attempt <= ACCOUNT_ATTEMPTS_PER_HOP; attempt++) {
    const reg = await registerViaActiveTunnelOrFallback();
    if (!reg.ok) {
      last = { ok: false, error: reg.error };
      log("HOP", `registration failed: ${reg.error}`);
      continue;
    }
    const brought = await bringUpOnEndpoints({ preferredPort: null });
    if (brought.ok) {
      const tunnel = state.tunnels.get(brought.port);
      if (!tunnel) {
        last = { ok: false, error: "fresh tunnel exited before it could be activated" };
        log("HOP", `attempt ${attempt}/${ACCOUNT_ATTEMPTS_PER_HOP}: ${last.error}`);
        continue;
      }
      // A /64 that was already burned is not a fresh identity: keep rotating.
      if (brought.identity?.burned) {
        last = { ok: false, error: `fresh WARP identity ${brought.identity.identity} is already burned` };
        log("HOP", `attempt ${attempt}/${ACCOUNT_ATTEMPTS_PER_HOP}: ${last.error}`);
        killTunnel(brought.port);
        continue;
      }
      const nextEpoch = state.epoch + 1;
      state.epoch = nextEpoch;
      tunnel.epoch = nextEpoch;
      state.activePort = brought.port;
      state.lastHopAt = Date.now();
      state.lastIp = brought.identity?.ip || null;
      state.lastEgressIdentity = brought.identity?.identity || null;
      state.lastError = null;
      if (previousPort && previousPort !== brought.port) {
        // Keep the old identity alive for in-flight requests; the new port
        // also means a new TLS session (cache key = proxy URL).
        retireTunnel(previousPort);
      }
      log("HOP", `egress rotated -> fresh WARP device (port ${brought.port}, endpoint ${brought.endpoint}, via ${reg.viaType})`);
      return { ok: true, endpoint: brought.endpoint, port: brought.port, hops: state.epoch, epoch: nextEpoch, previousPort: previousPort || null, via: reg.viaType };
    }
    last = { ok: false, error: brought.error };
    log("HOP", `attempt ${attempt}/${ACCOUNT_ATTEMPTS_PER_HOP} tunnel not ready: ${brought.error}`);
  }

  // Best effort: restore the previous device/profile and bring a tunnel back
  // up so the pool is not left pointing at a dead proxy.
  if (prevAccount) {
    try { fs.writeFileSync(accountPath(), JSON.stringify(prevAccount, null, 2)); } catch { /* ignore */ }
  }
  if (prevProfile) {
    try { fs.writeFileSync(profilePath(), prevProfile); } catch { /* ignore */ }
  }
  if (previousTunnel && await socksProbe({ port: previousTunnel.port, timeoutMs: 1200 })) {
    state.activePort = previousTunnel.port;
  } else {
    try {
      const restored = await bringUpOnEndpoints({ preferredPort: previousPort || BASE_PORT });
      if (restored.ok) state.activePort = restored.port;
    } catch { /* ignore */ }
  }
  state.lastError = last.error;
  return last;
}

// Serialize hops: concurrent 429 retries must not spawn competing wireproxies.
// `checkCooldown` lets the chat-hook path re-check the circuit when the queued
// hop actually starts: a second request can pass maybeHopRetry's cooldown check
// while another request's hop is in flight, and by the time its own hop runs
// the circuit may already be open. The manual POST /api/warp/hop must keep
// bypassing the cooldown, so this is opt-in.
/** Pure gate for a queued hop: only the chat-hook path opts into the cooldown
 *  re-check (manual POST /api/warp/hop must stay able to probe mid-cooldown). */
/** Reserve one half-open probe slot. Returns false when the budget is spent.
 *  Reserving before awaiting the hop keeps two concurrent 429s from spending
 *  more than HALF_OPEN_PROBES probes. */
export function reserveProbeSlot(counter, budget = HALF_OPEN_PROBES) {
  if (!counter || !(Number(budget) > 0)) return false;
  const used = Number(counter.probesUsed) || 0;
  if (used >= Number(budget)) return false;
  counter.probesUsed = used + 1;
  return true;
}

/** Release a probe slot that was reserved but never spent (hop did not run). */
export function releaseProbeSlot(counter) {
  if (!counter) return;
  const used = Number(counter.probesUsed) || 0;
  if (used > 0) counter.probesUsed = used - 1;
}

export function queuedHopBlocked({ checkCooldown = false, cooldownUntil = 0, now = Date.now() } = {}) {
  if (!checkCooldown) return null;
  if (!(cooldownUntil > now)) return null;
  return Math.max(0, Math.round((cooldownUntil - now) / 1000));
}

export function hop({ checkCooldown = false } = {}) {
  const runNext = hopChain.then(async () => {
    if (checkCooldown) loadHealth();
    const blockedFor = queuedHopBlocked({ checkCooldown, cooldownUntil: state.cooldownUntil, now: Date.now() });
    if (blockedFor !== null) {
      return { ok: false, error: `cooldown active (${blockedFor}s left): skipping queued hop` };
    }
    return doHop();
  });
  hopChain = runNext.catch(() => {});
  return runNext;
}

export async function stop() {
  killAllTunnels();
  await killStaleWireproxy();
  log("STOP", "wireproxy stopped");
}

export function getProxyUrl() {
  const port = state.activePort || state.draining[0] || BASE_PORT;
  return proxyUrlForPort(port);
}

/** Increments on every egress rotation; fed into the OpenCode session key so a
 *  retried request after a hop mints a fresh session instead of reusing the
 *  one the burnt egress was metered against. */
export function getWarpEpoch() {
  return state.epoch;
}

export function getStatus() {
  loadHealth();
  const active = activeTunnel();
  return {
    enabled: true,
    running: !!active,
    pid: active?.child?.pid || null,
    startedAt: active?.startedAt || null,
    proxyUrl: getProxyUrl(),
    port: active?.port || state.activePort || null,
    ports: [...PORTS],
    tunnels: [...state.tunnels.values()].map((t) => ({ port: t.port, endpoint: t.endpoint, pid: t.child?.pid || null, retiring: t.retiring === true, epoch: t.epoch })),
    hops: state.epoch,
    epoch: state.epoch,
    lastHopAt: state.lastHopAt ? new Date(state.lastHopAt).toISOString() : null,
    lastIp: state.lastIp,
    lastEgressIdentity: state.lastEgressIdentity,
    lastError: state.lastError,
    lastEndpoint: state.lastEndpoint,
    endpoints: [...warpEndpointPool()],
    endpointStats: [...state.endpointStats.entries()].map(([endpoint, stat]) => ({ endpoint, ...stat })),
    burnedIdentities: [...state.burnedIps.entries()].map(([identity, entry]) => ({
      identity,
      reason: entry.reason,
      burnedAt: new Date(entry.at).toISOString(),
      expiresAt: new Date(burnedExpiresAt(identity, entry.at, entry.until)).toISOString(),
      expired: burnedExpiresAt(identity, entry.at, entry.until) <= Date.now(),
    })),
    dataDir: getWarpDir(),
    maxHops: DEFAULT_MAX_HOPS,
    graceMs: GRACE_MS,
    health: {
      epochLimitCount: state.epochLimitCount,
      limitStreakThreshold: LIMIT_STREAK_THRESHOLD,
      cooldownLevel: state.cooldownLevel,
      probesUsed: state.probesUsed,
      probeBudget: HALF_OPEN_PROBES,
      cooldownBaseMs: COOLDOWN_BASE_MS,
      cooldownMaxMs: COOLDOWN_MAX_MS,
      cooldownUntil: state.cooldownUntil ? new Date(state.cooldownUntil).toISOString() : null,
      cooldownRemainingMs: Math.max(0, state.cooldownUntil - Date.now()),
      cooldownReason: state.cooldownReason,
      outcomes: { ...state.outcomes },
    },
  };
}

/** Test endpoint for the proxy-pool "Test" button: tunnel must be up and dialable. */
export async function testWarpPool() {
  const startedAt = Date.now();
  const ready = await ensureStarted();
  if (!ready) {
    return { ok: false, status: 500, error: state.lastError || "WARP tunnel not ready", elapsedMs: Date.now() - startedAt };
  }
  const active = activeTunnel();
  const port = active?.port || BASE_PORT;
  const dialable = await socksProbe({ port, timeoutMs: 3000 });
  if (!dialable) {
    return { ok: false, status: 500, error: "WARP SOCKS5 port not dialable", elapsedMs: Date.now() - startedAt };
  }
  // Readiness proof: the tunnel must actually carry TLS traffic as WARP.
  const proof = await probeEgressIdentity(port, { timeoutMs: 4000 });
  if (!proof || proof.warp !== "on") {
    return { ok: false, status: 500, error: "WARP egress trace failed (warp!=on)", elapsedMs: Date.now() - startedAt };
  }
  state.lastIp = proof.ip;
  state.lastEgressIdentity = proof.identity || null;
  return { ok: true, status: 200, statusText: "OK", ip: proof.ip, colo: proof.colo, burned: proof.burned, elapsedMs: Date.now() - startedAt };
}

// ─── Retry policy (pure helpers; consumed by the chat loop hook) ──────────

export function isLimitLike(status, errorText) {
  if (Number(status) === 429) return true;
  const text = String(errorText || "").toLowerCase();
  // FreeUsageLimitError is the camel-cased form OpenCode returns, so accept an
  // optional separator between the words as well as the spaced wording.
  return /usage.?limit|rate.?limit|too many requests/.test(text);
}

/**
 * Pure decision: should the chat loop hop and retry this failed result?
 * Returns { shouldHop, retry, maxHops, reason }.
 */
export function evaluateHopDecision(credentials, result, hopsUsed, currentEpoch = 0) {
  const data = credentials?.providerSpecificData || {};
  if (data.connectionProxyPoolType !== "warp") return { shouldHop: false, retry: false, reason: "not-warp" };
  const maxHops = Number(data.warpMaxHops) > 0 ? Number(data.warpMaxHops) : DEFAULT_MAX_HOPS;
  if (data.warpAutoHop === false) return { shouldHop: false, retry: false, reason: "disabled", maxHops };
  if (!isLimitLike(result?.status, result?.error)) return { shouldHop: false, retry: false, reason: "not-limit", maxHops };
  if (Number(hopsUsed) >= maxHops) return { shouldHop: false, retry: false, reason: "max-hops", maxHops };
  // Another request already rotated the egress after this one was routed:
  // retry on the fresh identity without burning a second hop.
  const routedEpoch = Number(data.warpEpoch) || 0;
  if (Number(currentEpoch) > routedEpoch) {
    return { shouldHop: false, retry: true, maxHops, reason: "already-rotated" };
  }
  return { shouldHop: true, retry: false, maxHops, reason: "limit" };
}

/** True once enough fresh identities were rejected in a row that the block is
 *  clearly not per-egress — time to stop minting accounts for a while. */
export function shouldTripCircuit(limitStreak, threshold = LIMIT_STREAK_THRESHOLD) {
  return Number(limitStreak) >= Number(threshold) && Number(threshold) > 0;
}

/** Exponential backoff for the open circuit: level 1 = base, then doubling,
 *  capped at the configured maximum (10 minutes by default). */
export function cooldownForLevel(level, base = COOLDOWN_BASE_MS, max = COOLDOWN_MAX_MS) {
  const n = Math.max(1, Number(level) || 1);
  return Math.min(base * Math.pow(2, n - 1), max);
}

function healthPath() {
  return path.join(getWarpDir(), "health.json");
}

// Persist the cooldown so a restart (dev reload, deploy, crash) does not start
// with a closed circuit and immediately mint more WARP devices against a lane
// that is still rejecting everything.
function loadHealth() {
  if (healthLoaded) return;
  healthLoaded = true;
  try {
    const parsed = JSON.parse(fs.readFileSync(healthPath(), "utf8"));
    const until = Number(parsed?.cooldownUntil) || 0;
    if (until > 0) {
      state.cooldownUntil = until;
      state.cooldownReason = typeof parsed.cooldownReason === "string" ? parsed.cooldownReason : null;
    }
    state.cooldownLevel = Math.min(MAX_COOLDOWN_LEVEL, Number(parsed?.cooldownLevel) || 0);
    state.probesUsed = Number(parsed?.probesUsed) || 0;
    state.epochLimitCount = Number(parsed?.epochLimitCount) || 0;
    // Burned identities survive a restart: without them a hop would happily
    // hand out the same spent /64 again.
    if (Array.isArray(parsed?.burned)) {
      for (const entry of parsed.burned) {
        if (typeof entry?.identity === "string" && entry.identity && entry.at) {
          state.burnedIps.set(entry.identity, {
            at: Number(entry.at) || 0,
            reason: String(entry.reason || "free-limit"),
            until: Number(entry.until) || 0,
          });
        }
      }
    }
    if (parsed?.outcomes && typeof parsed.outcomes === "object") {
      state.outcomes = {
        ok: Number(parsed.outcomes.ok) || 0,
        limited: Number(parsed.outcomes.limited) || 0,
        lastAt: parsed.outcomes.lastAt || null,
        lastStatus: parsed.outcomes.lastStatus ?? null,
      };
    }
  } catch { /* no file yet */ }
}

function saveHealth() {
  if (healthSaving) return healthSaving;
  healthSaving = Promise.resolve().then(() => {
    try {
      const dir = getWarpDir();
      fs.mkdirSync(dir, { recursive: true });
      const now = Date.now();
      const burned = [...state.burnedIps.entries()]
        .filter(([identity, entry]) => burnedExpiresAt(identity, entry.at, entry.until) > now)
        .map(([identity, entry]) => ({ identity, at: entry.at, reason: entry.reason, until: entry.until || 0 }));
      fs.writeFileSync(healthPath(), JSON.stringify({
        cooldownUntil: state.cooldownUntil,
        cooldownReason: state.cooldownReason,
        cooldownLevel: state.cooldownLevel,
        probesUsed: state.probesUsed,
        epochLimitCount: state.epochLimitCount,
        burned,
        outcomes: state.outcomes,
        updatedAt: new Date().toISOString(),
      }, null, 2));
    } catch { /* best effort */ }
    healthSaving = null;
  });
  return healthSaving;
}

const MAX_COOLDOWN_LEVEL = Math.max(1, Math.ceil(Math.log2(Math.max(2, COOLDOWN_MAX_MS / COOLDOWN_BASE_MS))) + 1);

function openCircuit(logApi, reason) {
  // Cap the level: once the wait has reached the ceiling, further levels add no
  // information (and the persisted integer would otherwise grow unbounded).
  state.cooldownLevel = Math.min(MAX_COOLDOWN_LEVEL, Math.max(1, state.cooldownLevel + 1));
  const wait = cooldownForLevel(state.cooldownLevel);
  state.cooldownUntil = Date.now() + wait;
  state.cooldownReason = reason;
  state.probesUsed = 0;
  (logApi?.warn || log)("WARP", `circuit open: ${reason}; pausing hops for ${Math.round(wait / 1000)}s (backoff level ${state.cooldownLevel})`);
}

function recordLimitedOutcome(status, logApi, { probe = false, identity = null, until = 0 } = {}) {
  loadHealth();
  // Burn the identity that just got refused so no later hop reuses its /64.
  // NOTE: this must be the identity the refused request was routed through —
  // after a hop state.lastEgressIdentity already points at the NEW tunnel.
  if (identity) burnEgressIdentity(identity, `limit ${status ?? "?"}`, Date.now(), until);
  state.outcomes.limited += 1;
  state.outcomes.lastAt = new Date().toISOString();
  state.outcomes.lastStatus = status ?? null;
  if (probe) {
    // Half-open probe: one fresh identity still rejected — re-open the circuit
    // straight away with the next backoff level instead of burning a streak.
    state.epochLimitCount = 0;
    openCircuit(logApi, `probe identity still limited (${status})`);
    return saveHealth();
  }
  state.epochLimitCount += 1;
  if (shouldTripCircuit(state.epochLimitCount)) {
    const reason = `upstream still limited after ${state.epochLimitCount} fresh WARP identities`;
    state.epochLimitCount = 0;
    openCircuit(logApi, reason);
  }
  return saveHealth();
}

function recordOkOutcome() {
  loadHealth();
  state.outcomes.ok += 1;
  state.outcomes.lastAt = new Date().toISOString();
  state.outcomes.lastStatus = 200;
  state.epochLimitCount = 0;
  state.cooldownUntil = 0;
  state.cooldownReason = null;
  state.cooldownLevel = 0;
  state.probesUsed = 0;
  return saveHealth();
}

/**
 * Chat-loop hook: rotate the WARP egress and tell the caller to retry the same
 * request. Returns "hopped" | "rotated" | false. Never throws — a failed hop
 * leaves the original error to propagate.
 */
export async function maybeHopRetry(credentials, result, hopsUsed, logApi = null) {
  const decision = evaluateHopDecision(credentials, result, hopsUsed, state.epoch);
  if (!decision.shouldHop && !decision.retry) return false;
  // The gateway sends retry-after with the free-limit 429: that is the exact
  // moment its bucket reopens, so a burn uses it instead of the daily reset.
  const retryAfterUntil = parseRetryAfterMs(result?.response?.headers);
  if (decision.retry) {
    (logApi?.debug || logApi?.warn || log)("WARP", `limit (${result?.status}) on ${credentials?.connectionName || "noauth"}: egress already rotated, retrying on the fresh identity`);
    // The refused request was routed through the previous identity: burn it so
    // no later hop hands its /64 out again.
    burnEgressIdentity(routedIdentity(credentials), `limit ${result?.status ?? "?"}`, Date.now(), retryAfterUntil);
    return "rotated";
  }
  // Health/cooldown: do not keep creating WARP devices while the upstream free
  // lane rejects every fresh identity. The request fails fast with its 429.
  loadHealth();
  const now = Date.now();
  if (state.cooldownUntil > now) {
    (logApi?.warn || log)("WARP", `cooldown active (${Math.max(0, Math.round((state.cooldownUntil - now) / 1000))}s left): skipping hop — ${state.cooldownReason || "upstream limited"}`);
    return false;
  }
  // Cooldown expired → half-open: spend a small probe budget (HALF_OPEN_PROBES
  // fresh identities) instead of the whole 6-identity streak. If every probe is
  // rejected, re-open with the next backoff level.
  const refusedIdentity = routedIdentity(credentials);
  const halfOpen = state.cooldownUntil > 0;
  if (halfOpen && state.probesUsed >= HALF_OPEN_PROBES) {
    (logApi?.warn || log)("WARP", `half-open budget spent (${state.probesUsed}/${HALF_OPEN_PROBES} probes, still limited ${result?.status}): re-opening circuit`);
    await recordLimitedOutcome(result?.status, logApi, { probe: true, identity: refusedIdentity, until: retryAfterUntil });
    return false;
  }
  try {
    const name = credentials?.connectionName || credentials?.connectionId || "noauth";
    // Reserve the probe slot BEFORE awaiting the hop: two concurrent 429s both
    // passing the budget check above would otherwise spend 4 probes for a
    // budget of 3. If the reservation itself fails, the budget was consumed by
    // the racing request — re-open the circuit instead of hopping anyway.
    if (halfOpen && !reserveProbeSlot(state, HALF_OPEN_PROBES)) {
      (logApi?.warn || log)("WARP", `half-open budget spent (${state.probesUsed}/${HALF_OPEN_PROBES} probes, still limited ${result?.status}): re-opening circuit`);
      await recordLimitedOutcome(result?.status, logApi, { probe: true, identity: refusedIdentity, until: retryAfterUntil });
      return false;
    }
    const probeLabel = halfOpen ? ` (half-open probe ${state.probesUsed}/${HALF_OPEN_PROBES})` : "";
    (logApi?.warn || log)("WARP", `limit (${result?.status}) on ${name}, hop ${Number(hopsUsed) + 1}/${decision.maxHops}${probeLabel}`);
    // Burn the identity that was refused BEFORE the hop replaces it.
    if (refusedIdentity) burnEgressIdentity(refusedIdentity, `limit ${result?.status ?? "?"}`, Date.now(), retryAfterUntil);
    const outcome = await hop({ checkCooldown: true });
    if (outcome?.ok !== true) {
      // The hop did not run (e.g. the circuit opened while it was queued): give
      // the reserved probe slot back.
      if (halfOpen) releaseProbeSlot(state);
      return false;
    }
    if (halfOpen) await saveHealth();
    await recordLimitedOutcome(result?.status, logApi, { identity: refusedIdentity, until: retryAfterUntil });
    return "hopped";
  } catch (error) {
    if (halfOpen) releaseProbeSlot(state);
    (logApi?.warn || log)("WARP", `hop failed: ${String(error?.message || error)}`);
    return false;
  }
}

/** Called by the chat loop when a WARP-routed request succeeds, so the health
 *  counters clear and a previously opened circuit closes. */
export function noteWarpSuccess() {
  recordOkOutcome();
}

// Compare network blocks the way openhop does: IPv6 /64, IPv4 /24.
export function sameBlock(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(":") && b.includes(":")) {
    return a.split(":").slice(0, 4).join(":") === b.split(":").slice(0, 4).join(":");
  }
  if (!a.includes(":") && !b.includes(":")) {
    return a.split(".").slice(0, 3).join(".") === b.split(".").slice(0, 3).join(".");
  }
  return false;
}

export const __test__ = {
  BINARIES,
  WARP_ENDPOINTS,
  PORTS,
  RACE_WIDTH,
  reservePorts,
  parseWireproxyProcesses,
  getWarpDir,
  accountPath,
  profilePath,
  parseWireguardProfile,
  profileFromRegistration,
  buildWireproxyConfig,
  generateX25519Keypair,
  extractFromTarGz,
  socksProbe,
  httpsGetViaSocks5,
  probeEgressIdentity,
  canonicalEgressIdentity,
  nextFreeReset,
  burnedExpiresAt,
  burnEgressIdentity,
  isBurnedIp,
  rankWarpEndpoints,
  warpEndpointPool,
  portFromProxyUrl,
  routedIdentity,
  parseRetryAfterMs,
  queuedHopBlocked,
  reserveProbeSlot,
  releaseProbeSlot,
  validWarpEndpoint,
  DEFAULT_WARP_ENDPOINTS,
  evaluateHopDecision,
  isLimitLike,
  sameBlock,
  shouldTripCircuit,
  cooldownForLevel,
  MAX_COOLDOWN_LEVEL,
  COOLDOWN_BASE_MS,
  COOLDOWN_MAX_MS,
  HALF_OPEN_PROBES,
  healthPath,
  loadHealth,
  saveHealth,
  LIMIT_STREAK_THRESHOLD,
  state,
};
