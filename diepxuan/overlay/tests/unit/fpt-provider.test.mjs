import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";
import path from "node:path";

process.env.DIEPXUAN_ENABLED = "true";

const ROOT = path.resolve(import.meta.dirname, "../..");
const registry = (await import(pathToFileURL(path.join(ROOT, "open-sse/providers/registry/index.js")).href)).default;
const { PROVIDERS } = await import(pathToFileURL(path.join(ROOT, "open-sse/providers/index.js")).href);
const { getCapabilitiesForModel } = await import(pathToFileURL(path.join(ROOT, "open-sse/providers/capabilities.js")).href);

const entry = registry.find((e) => e.id === "fpt");

test("fpt provider is registered as a fork-only OpenAI-compatible gateway", () => {
  assert.ok(entry, "fpt registry entry missing");
  assert.equal(registry.filter((e) => e.id === "fpt").length, 1, "registry ids stay unique");
  assert.equal(entry.category, "apikey");
  assert.equal(entry.authType, "apikey");
  assert.equal(entry.alias, "fpt");
  assert.equal(entry.uiAlias, "fpt");
  assert.equal(entry.passthroughModels, true);
  assert.equal(PROVIDERS.fpt.baseUrl, "https://mkp-api.fptcloud.com/v1/chat/completions");
  assert.equal(PROVIDERS.fpt.format, "openai");
  assert.equal(PROVIDERS.fpt.validateUrl, "https://mkp-api.fptcloud.com/v1/models");
  assert.ok(entry.display?.name && entry.display?.textIcon && entry.display?.color);
});

test("fpt seeds the two ids confirmed on the FPT marketplace", () => {
  const ids = entry.models.map((m) => m.id).sort();
  assert.deepEqual(ids, ["Qwen4-35B-A3B", "glm-5.4"]);
});

test("fpt capabilities: seed ids carry their own caps, passthrough ids fall back to the default floor", () => {
  const caps = getCapabilitiesForModel("fpt", "glm-5.4");
  assert.ok(caps.contextWindow > 0);
  assert.equal(caps.tools, true);
  assert.equal(caps.reasoning, true);
  // Any other id is accepted by passthroughModels; capabilities stay at the default floor.
  assert.equal(getCapabilitiesForModel("fpt", "some-unknown-model").contextWindow, 200000);
  assert.equal(getCapabilitiesForModel("fpt", "some-unknown-model").reasoning, false);
});
