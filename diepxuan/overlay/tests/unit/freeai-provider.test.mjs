import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";
import path from "node:path";

process.env.DIEPXUAN_ENABLED = "true";

const ROOT = path.resolve(import.meta.dirname, "../..");
const registry = (await import(pathToFileURL(path.join(ROOT, "open-sse/providers/registry/index.js")).href)).default;
const { PROVIDERS } = await import(pathToFileURL(path.join(ROOT, "open-sse/providers/index.js")).href);
const { getCapabilitiesForModel } = await import(pathToFileURL(path.join(ROOT, "open-sse/providers/capabilities.js")).href);

const FREEAI_MODELS = [
  ["auto/coding:free", 128000],
  ["auto/chat:free", 128000],
  ["auto/reasoning:free", 128000],
  ["cheaperinference/nemotron-3.5-lightning-free", 1000000],
  ["cheaperinference/glyph-cluster", 256000],
  ["cheaperinference/beam-contributor", 1048576],
  ["cheaperinference/flint-v1.1", 262144],
  ["cheaperinference/toolcall", 1000000],
];

const entry = registry.find((e) => e.id === "freeai");

test("freeai provider is registered as a fork-only freeTier OpenAI-compatible gateway", () => {
  assert.ok(entry, "freeai registry entry missing");
  assert.equal(registry.filter((e) => e.id === "freeai").length, 1, "registry ids stay unique");
  assert.equal(entry.category, "freeTier");
  assert.equal(entry.authType, "apikey");
  assert.equal(entry.alias, "fai");
  assert.equal(entry.uiAlias, "fai");
  assert.equal(entry.passthroughModels, true);
  assert.equal(PROVIDERS.freeai.baseUrl, "https://www.freeai.com/api/v1/chat/completions");
  assert.equal(PROVIDERS.freeai.format, "openai");
  assert.equal(PROVIDERS.freeai.validateUrl, "https://www.freeai.com/api/v1/models");
  assert.ok(entry.display?.name && entry.display?.textIcon && entry.display?.color);
});

test("freeai exposes every free model from the live catalogue", () => {
  const byId = new Map(entry.models.map((m) => [m.id, m]));
  for (const [id, ctx] of FREEAI_MODELS) {
    const model = byId.get(id);
    assert.ok(model, `missing free model: ${id}`);
    assert.equal(model.contextLength, ctx, `context length for ${id}`);
  }
  assert.equal(entry.models.length, FREEAI_MODELS.length, "no extra models beyond the verified free set");
});

test("freeai capabilities mirror the live context lengths", () => {
  for (const [id, ctx] of FREEAI_MODELS) {
    assert.equal(getCapabilitiesForModel("freeai", id).contextWindow, ctx, `caps context for ${id}`);
  }
  assert.equal(getCapabilitiesForModel("freeai", "auto/reasoning:free").reasoning, true);
  assert.equal(getCapabilitiesForModel("freeai", "cheaperinference/nemotron-3.5-lightning-free").reasoning, true);
  assert.equal(getCapabilitiesForModel("freeai", "auto/coding:free").tools, true);
});
