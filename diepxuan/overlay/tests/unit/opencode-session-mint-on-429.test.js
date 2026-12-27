// DiepXuan fork — OpenCode 429 session re-mint.
//
// Upstream meters the free lane per x-opencode-session affinity (issue #76178)
// and the official OpenCode desktop/CLI does NOT mint a new session on a 429:
// the request just fails with "Free usage limit reached", and the refused
// session id stays blocked until a brand-new root session is created. A client
// behind 9router keeps sending the same native x-opencode-session header, so
// the router must retire the refused session and replay the same request once
// with a freshly minted one.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/** Records the session each upstream attempt actually used (captured at call
 *  time, because the executor mutates the shared credentials object on retry). */
const capture = vi.hoisted(() => ({
  sessions: [],
  responses: [],
  baseExecute: async (args) => {
    capture.sessions.push(args.credentials._opencodeSession);
    const next = capture.responses.shift();
    if (!next) throw new Error("no scripted upstream response left");
    return next;
  },
}));

vi.mock("../../open-sse/executors/base.js", () => ({
  BaseExecutor: class {
    async execute(args) {
      return capture.baseExecute(args);
    }
  },
}));

vi.mock("../../open-sse/services/opencodeTlsClient.js", () => ({
  opencodeTlsFetch: vi.fn(),
}));

const { OpenCodeExecutor } = await import("../../open-sse/executors/opencode.js");

const FREE_USAGE = JSON.stringify({
  type: "error",
  error: { type: "FreeUsageLimitError", message: "Free usage limit reached. Please try again later." },
});

function upstream(status, body) {
  return {
    response: new Response(body, {
      status,
      headers: { "content-type": "application/json" },
    }),
  };
}

function script(...entries) {
  capture.sessions.length = 0;
  capture.responses = entries.slice();
}

async function run(executor, log, credentials) {
  const pending = executor.execute({
    model: "deepseek-v4.1-flash-free",
    body: { messages: [{ role: "user", content: "say OK" }] },
    stream: true,
    credentials,
    log,
  });
  await vi.advanceTimersByTimeAsync(60_000);
  return pending;
}

describe("OpenCode 429 session re-mint (fork)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("retires a refused native session, mints a fresh one and replays the request", async () => {
    const native = "ses_0123456789abABCDEFGHIJKLMN";
    const credentials = {
      rawHeaders: { "x-opencode-session": native },
      providerSpecificData: { connectionProxyPoolType: "warp" },
    };
    script(upstream(429, FREE_USAGE), upstream(200, "data: ok\n\n"));
    const log = { debug: vi.fn() };

    const result = await run(new OpenCodeExecutor("opencode", {}), log, credentials);

    expect(result.response.status).toBe(200);
    expect(capture.sessions).toHaveLength(2);
    expect(capture.sessions[0]).toBe(native);
    expect(capture.sessions[1]).toMatch(/^ses_/);
    expect(capture.sessions[1]).not.toBe(native);
    expect(log.debug).toHaveBeenCalledWith("SESSION", expect.stringContaining("fresh x-opencode-session"));
  });

  it("keeps the retired -> replacement mapping for later requests carrying the old id", async () => {
    const native = "ses_fedcba987654ZYXWVUTSRQPONM";
    const credentials = {
      rawHeaders: { "x-opencode-session": native },
      providerSpecificData: {},
    };
    script(
      upstream(429, FREE_USAGE),
      upstream(200, "data: ok\n\n"),
      upstream(200, "data: ok\n\n"),
    );

    const executor = new OpenCodeExecutor("opencode", {});
    await run(executor, undefined, credentials);
    // A later request still carries the blocked native id from the client; the
    // mapping hands it the replacement session instead of replaying the dead id.
    await run(executor, undefined, credentials);

    expect(capture.sessions).toHaveLength(3);
    expect(capture.sessions[0]).toBe(native);
    expect(capture.sessions[1]).toMatch(/^ses_/);
    expect(capture.sessions[1]).not.toBe(native);
    expect(capture.sessions[2]).toBe(capture.sessions[1]);
  });

  it("replays at most once when the freshly minted session is refused too", async () => {
    const native = "ses_111111111111AAAAAAAAAAAAAA";
    const credentials = {
      rawHeaders: { "x-opencode-session": native },
      providerSpecificData: {},
    };
    script(upstream(429, FREE_USAGE), upstream(429, FREE_USAGE));

    const result = await run(new OpenCodeExecutor("opencode", {}), undefined, credentials);

    expect(result.response.status).toBe(429);
    expect(capture.sessions).toHaveLength(2);
    expect(capture.sessions[0]).toBe(native);
    expect(capture.sessions[1]).not.toBe(native);
  });

  it("does not replay a 403 tier gate", async () => {
    const native = "ses_222222222222BBBBBBBBBBBBBB";
    const credentials = {
      rawHeaders: { "x-opencode-session": native },
      providerSpecificData: {},
    };
    script(upstream(403, '{"error":{"type":"FreeTierError"}}'));

    const result = await run(new OpenCodeExecutor("opencode", {}), undefined, credentials);

    expect(result.response.status).toBe(403);
    expect(capture.sessions).toEqual([native]);
  });

  it("leaves a bare credential (no routing metadata) untouched, like upstream", async () => {
    const native = "ses_333333333333CCCCCCCCCCCCCC";
    const credentials = { rawHeaders: { "x-opencode-session": native } };
    script(upstream(429, FREE_USAGE));

    await run(new OpenCodeExecutor("opencode", {}), undefined, credentials);

    expect(capture.sessions).toEqual([native]);
  });

  it("keeps a native session as-is on the first egress (warpEpoch 0)", () => {
    const native = "ses_444444444444DDDDDDDDDDDDDD";
    const executor = new OpenCodeExecutor("opencode", {});
    const prepared = executor.prepareRequestCredentials({
      body: { messages: [{ role: "user", content: "hi" }] },
      credentials: {
        rawHeaders: { "x-opencode-session": native },
        providerSpecificData: { connectionProxyPoolType: "warp", warpEpoch: 0 },
      },
    });
    expect(prepared._opencodeSession).toBe(native);
  });

  it("swaps a native session for a fresh epoch-scoped id after a WARP egress hop", () => {
    const native = "ses_555555555555EEEEEEEEEEEEEE";
    const executor = new OpenCodeExecutor("opencode", {});
    const forEpoch = (warpEpoch) => executor.prepareRequestCredentials({
      body: { messages: [{ role: "user", content: "hi" }] },
      credentials: {
        rawHeaders: { "x-opencode-session": native },
        providerSpecificData: { connectionProxyPoolType: "warp", warpEpoch },
      },
    })._opencodeSession;

    const hopped = forEpoch(1);
    expect(hopped).toMatch(/^ses_/);
    expect(hopped).not.toBe(native);
    // Same egress replays the same session; a further hop gets another one.
    expect(forEpoch(1)).toBe(hopped);
    expect(forEpoch(2)).not.toBe(hopped);
  });
});
