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
