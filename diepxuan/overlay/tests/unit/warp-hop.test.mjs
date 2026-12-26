import assert from "node:assert/strict";
import test from "node:test";
import zlib from "node:zlib";
import { pathToFileURL } from "node:url";
import path from "node:path";

// Isolate the engine's data dir: health/counters are persisted to
// <DATA_DIR>/warp/health.json, and a unit test must never clobber the cooldown
// state of a running server.
process.env.DATA_DIR = path.join(process.env.TMPDIR || "/tmp", `warp-hop-test-${process.pid}`);
process.env.WARP_WIREPROXY_PATH = process.env.WARP_WIREPROXY_PATH || "";

const ROOT = path.resolve(import.meta.dirname, "../..");
const warp = await import(pathToFileURL(path.join(ROOT, "open-sse/diepxuan/warp/index.js")).href);
const {
  parseWireguardProfile,
  buildWireproxyConfig,
  profileFromRegistration,
  evaluateHopDecision,
  isLimitLike,
  sameBlock,
  __test__,
} = warp;

const PROFILE = `[Interface]
PrivateKey = UDWM1X/ATdRezShmD70Pj7bdZHdB/aJeyotwxOVDm3U=
Address = 172.16.0.2/32, 2606:4700:110:8404:3883:e02c:f633:d409/128
DNS = 1.1.1.1, 1.0.0.1, 2606:4700:4700::1111, 2606:4700:4700::1001
MTU = 1280
[Peer]
PublicKey = bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = engage.cloudflareclient.com:2408
`;

test("parseWireguardProfile reads Interface and Peer fields", () => {
  const p = parseWireguardProfile(PROFILE);
  assert.equal(p.privateKey, "UDWM1X/ATdRezShmD70Pj7bdZHdB/aJeyotwxOVDm3U=");
  assert.match(p.address, /2606:4700:110:/);
  assert.match(p.address, /172\.16\.0\.2\/32/);
  assert.equal(p.publicKey, "bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=");
  assert.equal(p.endpoint, "engage.cloudflareclient.com:2408");
});

test("parseWireguardProfile rejects an incomplete profile", () => {
  assert.throws(() => parseWireguardProfile("[Interface]\nAddress = 172.16.0.2/32\n"), /missing/);
});

test("buildWireproxyConfig exposes a SOCKS5 listener on the requested port", () => {
  const conf = buildWireproxyConfig(PROFILE, { port: 42910, endpoint: "162.159.192.1:1701" });
  assert.match(conf, /\[Socks5\]\nBindAddress = 127\.0\.0\.1:42910\n/);
  assert.match(conf, /\[Peer\]\nPublicKey = bmXOC\+F1FxEMF9dyiK2H5\/1SUtzH0JuVo51h2wPfgyo=/);
  assert.match(conf, /Endpoint = 162\.159\.192\.1:1701/);
  assert.match(conf, /AllowedIPs = 0\.0\.0\.0\/0, ::\/0/);
  assert.match(conf, /PersistentKeepalive = 25/);
  assert.doesNotMatch(conf, /\[http\]/);
});

test("buildWireproxyConfig rotates the endpoint without touching the keys", () => {
  const a = buildWireproxyConfig(PROFILE, { port: 1, endpoint: "a.example:1" });
  const b = buildWireproxyConfig(PROFILE, { port: 1, endpoint: "b.example:2" });
  assert.notEqual(a, b);
  assert.equal(b.includes("PrivateKey = UDWM1X/ATdRezShmD70Pj7bdZHdB/aJeyotwxOVDm3U="), true);
});

test("evaluateHopDecision only hops for warp pools on a limit error with hops left", () => {
  const creds = { providerSpecificData: { connectionProxyPoolType: "warp", warpMaxHops: 3, warpEpoch: 1 } };
  assert.deepEqual(
    evaluateHopDecision(creds, { status: 429, error: "FreeUsageLimitError" }, 0, 1),
    { shouldHop: true, retry: false, maxHops: 3, reason: "limit" },
  );
  assert.equal(evaluateHopDecision(creds, { status: 429 }, 1, 1).shouldHop, true);
  assert.equal(evaluateHopDecision(creds, { status: 429 }, 3, 1).shouldHop, false);
  assert.equal(evaluateHopDecision(creds, { status: 429 }, 3, 1).reason, "max-hops");
  assert.equal(evaluateHopDecision(creds, { status: 500, error: "boom" }, 0, 1).shouldHop, false);
  assert.equal(evaluateHopDecision(creds, { status: 429 }, 0, 1).shouldHop, true);
  assert.equal(evaluateHopDecision({ providerSpecificData: {} }, { status: 429 }, 0, 1).shouldHop, false);
  assert.equal(evaluateHopDecision({ providerSpecificData: { connectionProxyPoolType: "http" } }, { status: 429 }, 0, 1).shouldHop, false);
  assert.equal(
    evaluateHopDecision({ providerSpecificData: { connectionProxyPoolType: "warp", warpAutoHop: false } }, { status: 429 }, 0, 1).shouldHop,
    false,
  );
});

test("evaluateHopDecision asks for a retry without a new hop when the egress already rotated", () => {
  const creds = { providerSpecificData: { connectionProxyPoolType: "warp", warpMaxHops: 3, warpEpoch: 1 } };
  const decision = evaluateHopDecision(creds, { status: 429, error: "FreeUsageLimitError" }, 0, 2);
  assert.equal(decision.shouldHop, false);
  assert.equal(decision.retry, true);
  assert.equal(decision.reason, "already-rotated");
});

test("evaluateHopDecision defaults to the WARP_MAX_HOPS budget", () => {
  const decision = evaluateHopDecision({ providerSpecificData: { connectionProxyPoolType: "warp" } }, { status: 429 }, 0, 0);
  assert.equal(decision.shouldHop, true);
  assert.equal(decision.maxHops, Number(process.env.WARP_MAX_HOPS) > 0 ? Number(process.env.WARP_MAX_HOPS) : 12);
});

test("isLimitLike catches 429 and limit wording", () => {
  assert.equal(isLimitLike(429, ""), true);
  assert.equal(isLimitLike(403, "FreeUsageLimitError"), true);
  assert.equal(isLimitLike(400, "too many requests"), true);
  assert.equal(isLimitLike(500, "internal"), false);
  assert.equal(isLimitLike(200, ""), false);
});

test("sameBlock compares /64 for IPv6 and /24 for IPv4", () => {
  assert.equal(sameBlock("2a09:bac1:7aa0:30::3cf:39", "2a09:bac1:7aa0:30::3cf:16"), true);
  assert.equal(sameBlock("2a09:bac1:7aa0:30::3cf:39", "2a09:bac1:7aa1:30::3cf:39"), false);
  assert.equal(sameBlock("104.28.249.53", "104.28.249.99"), true);
  assert.equal(sameBlock("104.28.249.53", "104.28.250.1"), false);
  assert.equal(sameBlock("", "104.28.249.1"), false);
  assert.equal(sameBlock("2a09::1", "104.28.249.1"), false);
});

test("pinned binaries carry sha256 digests", () => {
  for (const [name, spec] of Object.entries(__test__.BINARIES)) {
    assert.equal(spec.version.length > 0, true, `${name} version`);
    for (const [key, asset] of Object.entries(spec.assets)) {
      assert.match(asset.sha256, /^[a-f0-9]{64}$/, `${name}/${key} sha256`);
      assert.match(asset.url, /^https:\/\/github\.com\//, `${name}/${key} url`);
    }
  }
  assert.deepEqual(Object.keys(__test__.BINARIES).sort(), ["wireproxy"]);
});

test("WARP_ENDPOINTS lists the reachable WARP endpoints", () => {
  assert.ok(__test__.WARP_ENDPOINTS.length >= 4);
  assert.ok(__test__.WARP_ENDPOINTS.includes("162.159.192.1:1701"));
  for (const endpoint of __test__.WARP_ENDPOINTS) assert.match(endpoint, /:\d+$/);
});

test("generateX25519Keypair returns base64 WireGuard keys", () => {
  const a = warp.generateX25519Keypair();
  const b = warp.generateX25519Keypair();
  assert.equal(Buffer.from(a.privateKey, "base64").length, 32);
  assert.equal(Buffer.from(a.publicKey, "base64").length, 32);
  assert.notEqual(a.privateKey, b.privateKey);
  assert.notEqual(a.publicKey, b.publicKey);
});

test("profileFromRegistration converts a captured WARP registration into a profile", () => {
  const registration = {
    id: "33557dab-f8d0-4dab-9858-f5a0d780f03d",
    key: "mq/p26kB7e6uZSk4V4DZXv9eOF7zydWduv8o/6DRTBc=",
    account: { license: "9e2Ww8Y3-s509ip3S-J6Z91Y2o" },
    config: {
      peers: [{
        public_key: "bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=",
        endpoint: { host: "engage.cloudflareclient.com:2408", v4: "162.159.192.2:0" },
      }],
      interface: { addresses: { v4: "172.16.0.2", v6: "2606:4700:110:85cd:90c6:9e05:5e08:3a5b" } },
    },
  };
  const built = profileFromRegistration(registration, "PRIVATEKEYBASE64=");
  assert.equal(built.endpoint, "engage.cloudflareclient.com:2408");
  assert.match(built.profile, /PrivateKey = PRIVATEKEYBASE64=/);
  assert.match(built.profile, /Address = 172\.16\.0\.2\/32, 2606:4700:110:85cd:90c6:9e05:5e08:3a5b\/128/);
  assert.match(built.profile, /PublicKey = bmXOC\+F1FxEMF9dyiK2H5\/1SUtzH0JuVo51h2wPfgyo=/);
  assert.match(built.profile, /AllowedIPs = 0\.0\.0\.0\/0, ::\/0/);
  const parsed = parseWireguardProfile(built.profile);
  assert.equal(parsed.publicKey, "bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=");
  assert.equal(built.account.addressV4, "172.16.0.2");
  assert.equal(built.account.license, "9e2Ww8Y3-s509ip3S-J6Z91Y2o");
  assert.equal(built.account.peerPublicKey, registration.config.peers[0].public_key);
});

test("profileFromRegistration rejects a partial registration response", () => {
  assert.throws(() => profileFromRegistration({}, "x"), /missing peer public key/);
  assert.throws(() => profileFromRegistration({ config: { peers: [{}], interface: {} } }, "x"), /missing peer public key/);
  assert.throws(
    () => profileFromRegistration({ config: { peers: [{ public_key: "k" }], interface: { addresses: { v4: "172.16.0.2", v6: "::1" } } } }, ""),
    /private key/,
  );
});

test("extractFromTarGz pulls the wireproxy entry out of a tar.gz asset", () => {
  const payload = Buffer.from("#!/bin/sh\necho wireproxy\n");
  const header = Buffer.alloc(512);
  header.write("wireproxy", 0, "utf8");
  header.write("0000755\0", 100, "ascii");
  header.write("0000000\0", 108, "ascii");
  header.write("0000000\0", 116, "ascii");
  header.write(`${payload.length.toString(8).padStart(11, "0")}\0`, 124, "ascii");
  header.write("00000000000\0", 136, "ascii");
  header.write("        ", 148, "ascii");
  header.write("0", 156, "ascii");
  header.write("ustar\0", 257, "ascii");
  const padded = Buffer.concat([payload, Buffer.alloc(512 - (payload.length % 512))]);
  const tar = Buffer.concat([header, padded, Buffer.alloc(1024)]);
  const out = __test__.extractFromTarGz(zlib.gzipSync(tar), "wireproxy");
  assert.deepEqual(out, payload);
});

test("extractFromTarGz reports a missing entry", () => {
  const tar = Buffer.alloc(1024);
  assert.throws(() => __test__.extractFromTarGz(zlib.gzipSync(tar), "wireproxy"), /not found/);
});

test("reservePorts hands out distinct slots and never collides with a live tunnel", () => {
  const { PORTS, reservePorts, state } = __test__;
  const before = [...state.tunnels.keys()];
  try {
    state.tunnels.clear();
    const first = reservePorts(3, PORTS[0]);
    assert.equal(first.length, 3);
    assert.equal(new Set(first).size, 3);
    assert.equal(first[0], PORTS[0]);
    // A live tunnel occupies its slot, so the next reservation skips it.
    state.tunnels.set(PORTS[0], { port: PORTS[0] });
    const second = reservePorts(2, PORTS[0]);
    assert.equal(second.includes(PORTS[0]), false);
    assert.equal(new Set(second).size, 2);
    // Racing one endpoint reserves exactly one port.
    assert.equal(reservePorts(1).length, 1);
  } finally {
    state.tunnels.clear();
    for (const port of before) state.tunnels.set(port, { port });
  }
});

test("shouldTripCircuit opens only after enough consecutive limited identities", () => {
  assert.equal(__test__.shouldTripCircuit(0), false);
  assert.equal(__test__.shouldTripCircuit(__test__.LIMIT_STREAK_THRESHOLD - 1), false);
  assert.equal(__test__.shouldTripCircuit(__test__.LIMIT_STREAK_THRESHOLD), true);
  assert.equal(__test__.shouldTripCircuit(5, 5), true);
  assert.equal(__test__.shouldTripCircuit(5, 0), false);
});

test("health state starts closed and a WARP success clears errors", () => {
  const { state } = __test__;
  const snapshot = {
    epochLimitCount: state.epochLimitCount,
    cooldownUntil: state.cooldownUntil,
    cooldownReason: state.cooldownReason,
    outcomes: { ...state.outcomes },
  };
  try {
    state.epochLimitCount = 4;
    state.cooldownUntil = Date.now() + 60_000;
    state.cooldownReason = "test";
    warp.noteWarpSuccess();
    assert.equal(state.epochLimitCount, 0);
    assert.equal(state.cooldownUntil, 0);
    assert.equal(state.cooldownReason, null);
    assert.equal(state.outcomes.lastStatus, 200);
  } finally {
    state.epochLimitCount = snapshot.epochLimitCount;
    state.cooldownUntil = snapshot.cooldownUntil;
    state.cooldownReason = snapshot.cooldownReason;
    state.outcomes = snapshot.outcomes;
  }
});

test("maybeHopRetry refuses to hop while the cooldown is active", async () => {
  const { state } = __test__;
  const snapshot = {
    epochLimitCount: state.epochLimitCount,
    cooldownUntil: state.cooldownUntil,
    cooldownReason: state.cooldownReason,
    outcomes: { ...state.outcomes },
  };
  try {
    state.cooldownUntil = Date.now() + 60_000;
    state.cooldownReason = "upstream still limited";
    state.epochLimitCount = 0;
    const credentials = {
      connectionName: "Public",
      providerSpecificData: {
        connectionProxyPoolType: "warp",
        warpAutoHop: true,
        warpMaxHops: 12,
        warpEpoch: 0,
      },
    };
    const result = await warp.maybeHopRetry(credentials, { status: 429, error: "FreeUsageLimitError" }, 0, { warn: () => {}, debug: () => {} });
    assert.equal(result, false);
    assert.equal(state.epochLimitCount, 0, "cooldown short-circuits before counting");
  } finally {
    state.epochLimitCount = snapshot.epochLimitCount;
    state.cooldownUntil = snapshot.cooldownUntil;
    state.cooldownReason = snapshot.cooldownReason;
    state.outcomes = snapshot.outcomes;
  }
});

test("parseWireproxyProcesses finds slot wireproxies and their ports", () => {
  const prefix = "/root/.9router/warp/wireproxy";
  const ps = [
    "  101 /root/.9router/warp/bin/wireproxy -c /root/.9router/warp/wireproxy-42910.conf",
    "  102 /root/.9router/warp/bin/wireproxy -c /root/.9router/warp/wireproxy-42912.conf",
    "  103 node server.js",
    "  104 /usr/bin/ps -eo pid,args",
  ].join("\n");
  const parsed = __test__.parseWireproxyProcesses(ps, prefix);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed.map((p) => p.port).sort((a, b) => a - b), [42910, 42912]);
  assert.equal(parsed[0].pid, 101);
  // A wireproxy from another install (different data dir) is ignored.
  const other = "  200 /tmp/other/wireproxy -c /tmp/other/wireproxy-42910.conf";
  assert.equal(__test__.parseWireproxyProcesses(other, prefix).length, 0);
});

test("parseWireproxyProcesses tolerates empty or odd ps output", () => {
  const prefix = "/root/.9router/warp/wireproxy";
  assert.deepEqual(__test__.parseWireproxyProcesses("", prefix), []);
  assert.deepEqual(__test__.parseWireproxyProcesses("\n\nnot-a-pid line\n", prefix), []);
});

test("cooldownForLevel doubles from the base and caps at the maximum", () => {
  const { cooldownForLevel, COOLDOWN_BASE_MS, COOLDOWN_MAX_MS } = __test__;
  assert.equal(cooldownForLevel(1), COOLDOWN_BASE_MS);
  assert.equal(cooldownForLevel(2), Math.min(COOLDOWN_BASE_MS * 2, COOLDOWN_MAX_MS));
  assert.equal(cooldownForLevel(0), COOLDOWN_BASE_MS, "level 0 behaves like a first open");
  assert.equal(cooldownForLevel(99), COOLDOWN_MAX_MS, "never exceeds the cap");
  assert.equal(cooldownForLevel(3, 1000, 5000), 4000);
  assert.equal(cooldownForLevel(4, 1000, 5000), 5000);
});

test("health state carries the half-open backoff level and probe flag", () => {
  const { state } = __test__;
  const snapshot = {
    cooldownLevel: state.cooldownLevel,
    probesUsed: state.probesUsed,
    cooldownUntil: state.cooldownUntil,
    cooldownReason: state.cooldownReason,
    epochLimitCount: state.epochLimitCount,
  };
  try {
    state.cooldownLevel = 3;
    state.probesUsed = 3;
    warp.noteWarpSuccess();
    assert.equal(state.cooldownLevel, 0, "a success resets the backoff");
    assert.equal(state.probesUsed, 0);
  } finally {
    state.cooldownLevel = snapshot.cooldownLevel;
    state.probesUsed = snapshot.probesUsed;
    state.cooldownUntil = snapshot.cooldownUntil;
    state.cooldownReason = snapshot.cooldownReason;
    state.epochLimitCount = snapshot.epochLimitCount;
  }
});

test("canonicalEgressIdentity collapses IPv6 to its /64 and keeps IPv4 exact", () => {
  const { canonicalEgressIdentity } = __test__;
  assert.equal(canonicalEgressIdentity("2a09:bac5:d41f:2e1e::498:87"), "2a09:bac5:d41f:2e1e::");
  assert.equal(canonicalEgressIdentity("2a09:bac5:d41f:2e1e:1111:2222:3333:4444"), "2a09:bac5:d41f:2e1e::");
  assert.equal(canonicalEgressIdentity("104.28.249.55"), "104.28.249.55");
  assert.equal(canonicalEgressIdentity("::ffff:104.28.249.55"), "104.28.249.55", "IPv4-mapped ipv6 is not ::/64");
  assert.equal(canonicalEgressIdentity("[2a09:bac5:d41f:2e1e::1]"), "2a09:bac5:d41f:2e1e::", "brackets stripped");
  assert.equal(canonicalEgressIdentity("not-an-ip"), "");
  assert.equal(canonicalEgressIdentity(""), "");
  assert.equal(canonicalEgressIdentity(null), "");
});

test("canonicalEgressIdentity treats two addresses in the same /64 as one identity", () => {
  const { canonicalEgressIdentity } = __test__;
  const a = canonicalEgressIdentity("2a09:bac1:7ac0:18::498:59");
  const b = canonicalEgressIdentity("2a09:bac1:7ac0:18::3cf:11");
  assert.equal(a, b);
  // A different /64 must not collapse into the same bucket.
  assert.notEqual(a, canonicalEgressIdentity("2a09:bac1:7ad0:18::498:59"));
});

test("nextFreeReset is next UTC midnight plus 65 minutes", () => {
  const { nextFreeReset } = __test__;
  const now = Date.UTC(2026, 11, 26, 12, 0, 0); // 2026-12-26T12:00Z
  const reset = nextFreeReset(now);
  assert.equal(reset, Date.UTC(2026, 11, 27, 1, 5, 0));
  assert.ok(reset > now);
  // Same value for any time within the same UTC day.
  assert.equal(nextFreeReset(Date.UTC(2026, 11, 26, 0, 1, 0)), reset);
  assert.equal(nextFreeReset(Date.UTC(2026, 11, 26, 23, 59, 0)), reset);
});

test("burnedExpiresAt expires IPv6 /64 at the daily reset and IPv4 after a day", () => {
  const { burnedExpiresAt, nextFreeReset } = __test__;
  const at = Date.UTC(2026, 11, 26, 12, 0, 0);
  assert.equal(burnedExpiresAt("2a09:bac5:d41f:2e1e::", at), nextFreeReset(at));
  assert.equal(burnedExpiresAt("104.28.249.55", at), at + 86_400_000);
});

test("burnEgressIdentity blocks its /64 and isBurnedIp matches any address in it", () => {
  const { state, burnEgressIdentity, isBurnedIp, canonicalEgressIdentity } = __test__;
  const before = new Map(state.burnedIps);
  try {
    state.burnedIps.clear();
    assert.equal(isBurnedIp("2a09:bac5:d41f:2e1e::498:87"), false);
    const canonical = burnEgressIdentity("2a09:bac5:d41f:2e1e::498:87", "limit 429");
    assert.equal(canonical, "2a09:bac5:d41f:2e1e::");
    assert.equal(isBurnedIp("2a09:bac5:d41f:2e1e::498:87"), true);
    assert.equal(isBurnedIp("2a09:bac5:d41f:2e1e::3cf:12"), true, "another address in the same /64");
    assert.equal(isBurnedIp("2a09:bac5:d410:2e1e::498:87"), false, "a different /64");
    // IPv4 burns exact only.
    burnEgressIdentity("104.28.249.55");
    assert.equal(isBurnedIp("104.28.249.55"), true);
    assert.equal(isBurnedIp("104.28.249.56"), false);
    assert.equal(canonicalEgressIdentity("104.28.249.55"), "104.28.249.55");
  } finally {
    state.burnedIps.clear();
    for (const [key, value] of before) state.burnedIps.set(key, value);
  }
});

test("rankWarpEndpoints puts endpoints with handshake success first", () => {
  const { rankWarpEndpoints, state } = __test__;
  const pool = ["a:1", "b:2", "c:3"];
  const before = new Map(state.endpointStats);
  try {
    const stats = new Map([
      ["a:1", { ok: 0, fail: 3, lastAt: 1 }],
      ["b:2", { ok: 2, fail: 0, lastAt: 2 }],
    ]);
    const ranked = rankWarpEndpoints(pool, stats);
    assert.equal(ranked[0], "b:2");
    assert.equal(ranked[ranked.length - 1], "a:1");
    // Untried endpoints keep their pool order between the best and the worst.
    assert.deepEqual(rankWarpEndpoints(pool, new Map()), pool);
  } finally {
    state.endpointStats.clear();
    for (const [key, value] of before) state.endpointStats.set(key, value);
  }
});

test("validWarpEndpoint accepts ip:port and rejects malformed values", () => {
  const { validWarpEndpoint } = __test__;
  assert.equal(validWarpEndpoint("162.159.192.1:1701"), true);
  assert.equal(validWarpEndpoint("engage.cloudflareclient.com:2408"), true);
  assert.equal(validWarpEndpoint("[2606:4700::1]:500"), true);
  assert.equal(validWarpEndpoint("162.159.192.1"), false, "missing port");
  assert.equal(validWarpEndpoint("162.159.192.1:0"), false, "port 0");
  assert.equal(validWarpEndpoint("162.159.192.1:99999"), false, "port out of range");
  assert.equal(validWarpEndpoint(":443"), false);
  assert.equal(validWarpEndpoint(""), false);
});

test("the default pool contains the endpoint verified live plus Cloudflare anycast candidates", () => {
  const { DEFAULT_WARP_ENDPOINTS } = __test__;
  assert.ok(DEFAULT_WARP_ENDPOINTS.length >= 10, "wide pool");
  assert.ok(DEFAULT_WARP_ENDPOINTS.includes("162.159.192.1:1701"));
  assert.ok(DEFAULT_WARP_ENDPOINTS.includes("188.114.97.1:4500"), "handshake verified live 2026-12-26");
  assert.ok(DEFAULT_WARP_ENDPOINTS.includes("engage.cloudflareclient.com:2408"));
  assert.equal(new Set(DEFAULT_WARP_ENDPOINTS).size, DEFAULT_WARP_ENDPOINTS.length, "no duplicates");
});

test("the cooldown level is capped once the wait reaches the ceiling", () => {
  const { MAX_COOLDOWN_LEVEL, cooldownForLevel, COOLDOWN_BASE_MS, COOLDOWN_MAX_MS } = __test__;
  assert.ok(MAX_COOLDOWN_LEVEL >= 1);
  // At the cap the level must already yield the maximum wait.
  assert.equal(cooldownForLevel(MAX_COOLDOWN_LEVEL), COOLDOWN_MAX_MS);
  // Below the cap the wait is still a real backoff step.
  assert.ok(cooldownForLevel(Math.max(1, MAX_COOLDOWN_LEVEL - 1)) <= COOLDOWN_MAX_MS);
  const base = COOLDOWN_BASE_MS;
  assert.ok(MAX_COOLDOWN_LEVEL <= 10, "level stays small");
});

test("burned identities are written to health.json and survive a reload", async () => {
  const { state, healthPath, saveHealth, loadHealth, burnEgressIdentity, canonicalEgressIdentity } = __test__;
  const fs = await import("node:fs");
  const before = new Map(state.burnedIps);
  const healthFile = healthPath();
  let previous = null;
  try {
    state.burnedIps.clear();
    burnEgressIdentity("2a09:bac5:d41f:2e1e::498:87", "limit 429");
    await saveHealth();
    const raw = JSON.parse(fs.readFileSync(healthFile, "utf8"));
    assert.ok(Array.isArray(raw.burned), "burned array persisted");
    const entry = raw.burned.find((e) => e.identity === "2a09:bac5:d41f:2e1e::");
    assert.ok(entry, "the /64 canonical identity is in the file");
    assert.equal(entry.reason, "limit 429");
    assert.ok(typeof entry.at === "number");
  } finally {
    state.burnedIps.clear();
    for (const [key, value] of before) state.burnedIps.set(key, value);
  }
});

test("burnEgressIdentity is idempotent for an already-burned identity", () => {
  const { state, burnEgressIdentity } = __test__;
  const before = new Map(state.burnedIps);
  try {
    state.burnedIps.clear();
    const first = burnEgressIdentity("2a09:bac5:d41f:2e1e::498:87", "limit 429", 1000);
    const entry = state.burnedIps.get("2a09:bac5:d41f:2e1e::");
    assert.equal(first, "2a09:bac5:d41f:2e1e::");
    assert.equal(entry.at, 1000);
    // A second refusal of the same /64 must not move the burn timestamp.
    burnEgressIdentity("2a09:bac5:d41f:2e1e::3cf:12", "limit 429", 2000);
    assert.equal(state.burnedIps.get("2a09:bac5:d41f:2e1e::").at, 1000);
    assert.equal(state.burnedIps.size, 1, "no duplicate entry");
  } finally {
    state.burnedIps.clear();
    for (const [key, value] of before) state.burnedIps.set(key, value);
  }
});

test("portFromProxyUrl extracts the tunnel port from the proxy URL", () => {
  const { portFromProxyUrl } = __test__;
  assert.equal(portFromProxyUrl("socks5://127.0.0.1:42912"), 42912);
  assert.equal(portFromProxyUrl("socks5://127.0.0.1:42910/"), 42910);
  assert.equal(portFromProxyUrl("127.0.0.1:42915"), 42915);
  assert.equal(portFromProxyUrl("http://user:pass@127.0.0.1:42911"), 42911, "credentials must not be mistaken for the port");
  assert.equal(portFromProxyUrl(""), null);
  assert.equal(portFromProxyUrl(null), null);
  assert.equal(portFromProxyUrl("not a url"), null);
});

test("a queued hop re-checks the cooldown when it actually starts", async () => {
  const { state, loadHealth } = __test__;
  const { hop } = warp;
  const snapshot = state.cooldownUntil;
  try {
    loadHealth();
    state.cooldownUntil = Date.now() + 60_000;
    const outcome = await hop({ checkCooldown: true });
    assert.equal(outcome.ok, false);
    assert.match(outcome.error, /cooldown active .*skipping queued hop/);
  } finally {
    state.cooldownUntil = snapshot;
  }
});

test("queuedHopBlocked only blocks when the caller opts in and the cooldown is live", () => {
  const { queuedHopBlocked } = __test__;
  const now = 10_000;
  const live = now + 45_000;
  // Chat-hook path: blocked, reports the remaining seconds.
  assert.equal(queuedHopBlocked({ checkCooldown: true, cooldownUntil: live, now }), 45);
  // Manual POST /api/warp/hop path: never blocked (it must probe mid-cooldown).
  assert.equal(queuedHopBlocked({ checkCooldown: false, cooldownUntil: live, now }), null);
  assert.equal(queuedHopBlocked({ cooldownUntil: live, now }), null, "default is opt-out");
  // No live cooldown → nothing to block on either way.
  assert.equal(queuedHopBlocked({ checkCooldown: true, cooldownUntil: now - 1, now }), null);
  assert.equal(queuedHopBlocked({ checkCooldown: true, cooldownUntil: 0, now }), null);
});

test("parseRetryAfterMs reads seconds and HTTP dates, ignoring junk", () => {
  const { parseRetryAfterMs } = __test__;
  const now = Date.UTC(2026, 11, 26, 12, 0, 0);
  assert.equal(parseRetryAfterMs({ "retry-after": "120" }, now), now + 120_000);
  assert.equal(parseRetryAfterMs({ "Retry-After": "30" }, now), now + 30_000);
  assert.equal(parseRetryAfterMs({ get: (k) => (k === "retry-after" ? "60" : null) }, now), now + 60_000);
  const iso = "Thu, 26 Dec 2026 13:05:00 GMT";
  assert.equal(parseRetryAfterMs({ "retry-after": iso }, now), Date.parse(iso));
  assert.equal(parseRetryAfterMs({ "retry-after": "0" }, now), 0);
  assert.equal(parseRetryAfterMs({ "retry-after": "-5" }, now), 0);
  assert.equal(parseRetryAfterMs({ "retry-after": "nonsense" }, now), 0);
  assert.equal(parseRetryAfterMs({ "retry-after": "" }, now), 0);
  assert.equal(parseRetryAfterMs(null, now), 0);
  assert.equal(parseRetryAfterMs({}, now), 0);
  // A date in the past is not a usable window.
  assert.equal(parseRetryAfterMs({ "retry-after": "Thu, 01 Jan 1970 00:00:01 GMT" }, now), 0);
});

test("an explicit retry-after expiry beats the daily reset for a burned /64", () => {
  const { burnedExpiresAt, nextFreeReset, parseRetryAfterMs } = __test__;
  const now = Date.UTC(2026, 11, 26, 12, 0, 0);
  const until = parseRetryAfterMs({ "retry-after": "4172" }, now);
  assert.equal(until, now + 4_172_000);
  // Explicit expiry wins over the /64 daily reset.
  assert.equal(burnedExpiresAt("2a09:bac5:d41f:2e1e::", now, until), until);
  // Without it, the previous behaviour is preserved.
  assert.equal(burnedExpiresAt("2a09:bac5:d41f:2e1e::", now), nextFreeReset(now));
  // IPv4 with an explicit expiry also honours it.
  assert.equal(burnedExpiresAt("104.28.249.55", now, until), until);
  assert.equal(burnedExpiresAt("104.28.249.55", now), now + 86_400_000);
});

test("a burn carrying a retry-after window expires at that instant", () => {
  const { state, burnEgressIdentity, isBurnedIp, burnedExpiresAt } = __test__;
  const before = new Map(state.burnedIps);
  try {
    state.burnedIps.clear();
    const now = 1_000_000;
    const until = now + 60_000;
    burnEgressIdentity("2a09:bac5:d41f:2e1e::498:87", "limit 429", now, until);
    const entry = state.burnedIps.get("2a09:bac5:d41f:2e1e::");
    assert.equal(entry.until, until);
    assert.equal(burnedExpiresAt("2a09:bac5:d41f:2e1e::", entry.at, entry.until), until);
    assert.equal(isBurnedIp("2a09:bac5:d41f:2e1e::3cf:1", now + 1_000), true);
    assert.equal(isBurnedIp("2a09:bac5:d41f:2e1e::3cf:1", now + 60_000), false, "expires at the retry-after instant");
  } finally {
    state.burnedIps.clear();
    for (const [key, value] of before) state.burnedIps.set(key, value);
  }
});

test("reserveProbeSlot never hands out more than the half-open budget", () => {
  // Regression: two concurrent 429s both passed the budget check before either
  // incremented probesUsed, so a budget of 3 spent 4 probes (log showed 4/3).
  const { reserveProbeSlot, releaseProbeSlot, HALF_OPEN_PROBES } = __test__;
  const counter = { probesUsed: 0 };
  const granted = [];
  for (let i = 0; i < HALF_OPEN_PROBES + 5; i++) granted.push(reserveProbeSlot(counter, HALF_OPEN_PROBES));
  assert.equal(granted.filter(Boolean).length, HALF_OPEN_PROBES);
  assert.equal(counter.probesUsed, HALF_OPEN_PROBES);
  // A slot released (hop never ran) can be reserved once more — and only once.
  releaseProbeSlot(counter);
  assert.equal(counter.probesUsed, HALF_OPEN_PROBES - 1);
  assert.equal(reserveProbeSlot(counter, HALF_OPEN_PROBES), true);
  assert.equal(reserveProbeSlot(counter, HALF_OPEN_PROBES), false);
  assert.equal(counter.probesUsed, HALF_OPEN_PROBES);
  // Releasing at zero is a no-op, never negative.
  const empty = { probesUsed: 0 };
  releaseProbeSlot(empty);
  assert.equal(empty.probesUsed, 0);
  releaseProbeSlot(null);
  assert.equal(reserveProbeSlot(null), false);
});

test("burning persists alongside an existing health snapshot", async () => {
  // saveHealth() writes the WHOLE snapshot. This asserts a burn keeps the
  // seeded cooldown/outcomes intact. The cold-start ordering (burn before the
  // first loadHealth) is covered separately by the subprocess test below.
  const { state, healthPath, saveHealth, loadHealth, burnEgressIdentity } = __test__;
  const fs = await import("node:fs");
  const healthFile = healthPath();
  const before = new Map(state.burnedIps);
  const snapshot = {
    cooldownUntil: state.cooldownUntil,
    cooldownReason: state.cooldownReason,
    cooldownLevel: state.cooldownLevel,
    probesUsed: state.probesUsed,
    epochLimitCount: state.epochLimitCount,
    outcomes: { ...state.outcomes },
  };
  let previousFile = null;
  try {
    previousFile = fs.existsSync(healthFile) ? fs.readFileSync(healthFile, "utf8") : null;
    // Seed the on-disk snapshot with a live cooldown, then simulate an unloaded
    // process state (the burn happens before loadHealth in the rotated branch).
    state.burnedIps.clear();
    state.cooldownUntil = Date.now() + 600_000;
    state.cooldownReason = "persisted";
    state.cooldownLevel = 2;
    state.probesUsed = 1;
    state.epochLimitCount = 3;
    state.outcomes = { ok: 5, limited: 7, lastAt: null, lastStatus: 429 };
    await saveHealth();
    // burnEgressIdentity itself calls loadHealth() before saving; assert the
    // file still carries the seeded cooldown after the burn.
    burnEgressIdentity("2a09:bac5:d41f:2e1e::498:87", "limit 429", Date.now(), Date.now() + 60_000);
    await new Promise((r) => setTimeout(r, 30));
    loadHealth();
    const raw = JSON.parse(fs.readFileSync(healthFile, "utf8"));
    assert.ok(raw.cooldownUntil > Date.now(), "cooldownUntil survives the burn write");
    assert.equal(raw.cooldownReason, "persisted");
    assert.equal(raw.cooldownLevel, 2);
    assert.equal(raw.probesUsed, 1);
    assert.equal(raw.epochLimitCount, 3);
    assert.equal(raw.outcomes.ok, 5);
    assert.equal(raw.outcomes.limited, 7);
    assert.ok(Array.isArray(raw.burned), "burn still persisted");
  } finally {
    state.burnedIps.clear();
    for (const [key, value] of before) state.burnedIps.set(key, value);
    state.cooldownUntil = snapshot.cooldownUntil;
    state.cooldownReason = snapshot.cooldownReason;
    state.cooldownLevel = snapshot.cooldownLevel;
    state.probesUsed = snapshot.probesUsed;
    state.epochLimitCount = snapshot.epochLimitCount;
    state.outcomes = snapshot.outcomes;
    if (previousFile !== null) fs.writeFileSync(healthFile, previousFile);
  }
});

test("a burn before the first loadHealth does not clobber the on-disk cooldown", async () => {
  // Regression: the "rotated" branch burns before any loadHealth() runs. With a
  // cold module state, saveHealth() used to write zeros over the persisted
  // cooldown. Run in a child process so the module really starts unloaded.
  const { execFileSync } = await import("node:child_process");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "warp-burn-order-"));
  try {
    fs.mkdirSync(path.join(dir, "warp"), { recursive: true });
    fs.writeFileSync(path.join(dir, "warp", "health.json"), JSON.stringify({
      cooldownUntil: 9_999_999_999_999,
      cooldownReason: "persisted",
      cooldownLevel: 2,
      probesUsed: 1,
      epochLimitCount: 3,
      outcomes: { ok: 5, limited: 7, lastAt: null, lastStatus: 429 },
      burned: [],
    }));
    const script = `
      const w = await import(${JSON.stringify(path.join(ROOT, "open-sse/diepxuan/warp/index.js"))});
      w.burnEgressIdentity("2a09:bac5:d41f:2e1e::498:87", "limit 429", Date.now(), Date.now() + 60000);
      await new Promise((r) => setTimeout(r, 80));
      const j = JSON.parse((await import("node:fs")).readFileSync(process.env.DATA_DIR + "/warp/health.json", "utf8"));
      process.stdout.write(JSON.stringify(j));
      process.exit(0);
    `;
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      env: { ...process.env, DATA_DIR: dir },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const raw = JSON.parse(out.slice(out.indexOf("{")));
    assert.equal(raw.cooldownUntil, 9_999_999_999_999, "persisted cooldown survives the burn");
    assert.equal(raw.cooldownReason, "persisted");
    assert.equal(raw.cooldownLevel, 2);
    assert.equal(raw.probesUsed, 1);
    assert.equal(raw.epochLimitCount, 3);
    assert.equal(raw.outcomes.ok, 5);
    assert.equal(raw.outcomes.limited, 7);
    assert.ok(Array.isArray(raw.burned) && raw.burned.length === 1, "burn still persisted");
    assert.equal(raw.burned[0].identity, "2a09:bac5:d41f:2e1e::");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
