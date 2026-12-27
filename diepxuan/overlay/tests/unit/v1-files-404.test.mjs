// DiepXuan fork — /v1/files must answer a JSON 404, not fall into Next.js's
// Server Action branch. Any POST with Content-Type multipart/form-data is
// treated as a Server Action by Next.js regardless of path
// (next/dist/server/lib/server-action-request-meta.js), so a missing route
// yields "Invalid Server Actions request." with a stack trace in the log.
import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");

let route = null;
let importError = null;
try {
  route = await import(pathToFileURL(path.join(ROOT, "src/app/api/v1/files/route.js")).href);
} catch (error) {
  importError = error;
}

const missing = (name) => { throw new Error(`route.js not built (${name}): ${importError?.message}`); };

test("POST /v1/files answers 404 JSON instead of a Server Action error", async () => {
  if (!route?.POST) missing("POST");
  const res = await route.POST(new Request("http://localhost/v1/files", {
    method: "POST",
    headers: { "content-type": "multipart/form-data; boundary=x" },
    body: "--x--",
  }));
  assert.equal(res.status, 404);
  assert.match(res.headers.get("content-type") || "", /application\/json/);
  const body = await res.json();
  assert.equal(body.error.code, "not_found");
  assert.match(body.error.message, /Files API is not implemented/);
});

test("GET and DELETE are answered with the same 404 JSON", async () => {
  if (!route?.GET) missing("GET");
  for (const method of ["GET", "DELETE"]) {
    const res = await route[method](new Request("http://localhost/v1/files", { method }));
    assert.equal(res.status, 404, `${method} status`);
    const body = await res.json();
    assert.equal(body.error.type, "invalid_request_error");
  }
});

test("OPTIONS preflight is allowed once, without a body", async () => {
  if (!route?.OPTIONS) missing("OPTIONS");
  const res = await route.OPTIONS();
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  assert.match(res.headers.get("Access-Control-Allow-Methods") || "", /POST/);
});
