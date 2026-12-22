// DiepXuan fork-layer override for NVIDIA NIM provider.
//
// Base `open-sse/providers/registry/nvidia.js` is unchanged. This module
// applies DiepXuan-only adjustments:
//   1. Remove EOL / moved-away models (verified via live API):
//      - mistralai/minimax-m2.7 (EOL 2026-07-27, moved to Groq hosting)
//      - mistralai/mistral-large-3-675b-instruct-2512 (EOL 2026-07-23)
//      - qwen/qwen3-coder-480b-a35b-instruct (EOL 2026-06-11)
//   2. Add/refresh NVIDIA NIM free model catalog (verified via
//      https://integrate.api.nvidia.com/v1/models on 2026-07-31).
//
// Wired via d6 in open-sse/providers/registry/index.js → appended after
// the base entry, the last entry with id="nvidia" wins.
//
// Note: rate-limit `limits` declarations (NVIDIA_FREE_TIER_LIMITS /
// MODEL_LIMIT_OVERRIDES) were removed in PR #68 re-scope; the throttle
// engine no longer exists. See MEMORY.md §4 nợ kỹ thuật.

import baseNvidia from "../../providers/registry/nvidia.js";

function isForkEnabled() {
  return process.env.DIEPXUAN_ENABLED !== "false";
}

// Removed from NVIDIA free tier (EOL / moved to other host / verified non-functional).
const REMOVED_MODEL_IDS = new Set([
  "mistralai/minimax-m2.7",
  "mistralai/mistral-large-3-675b-instruct-2512",
  "qwen/qwen3-coder-480b-a35b-instruct",
  "minimaxai/minimax-m3",
  "z-ai/glm-5.2",
  "deepseek-ai/deepseek-v4-pro",
  "deepseek-ai/deepseek-v4-flash",
  "moonshotai/kimi-k2.6",
  "nvidia/nemotron-3-ultra-550b-a55b",
  "openai/gpt-oss-20b",
]);

// Additional free models verified from NVIDIA NIM live catalog (2026-12-20).
// Tested via https://integrate.api.nvidia.com/v1/chat/completions with API key;
// HTTP 200 = confirmed working; others omitted.
const ADDITIONAL_MODELS = [
  // ── Verified LLM chat models ──
  { id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", name: "Nemotron 3 Nano 30B Reasoning" },
  { id: "nvidia/nemotron-3.5-lightning-30b-a3b", name: "Nemotron 3.5 Lightning 30B" },
  { id: "nvidia/nemotron-3.5-super-vl-120b-a12b", name: "Nemotron 3.5 Super VL 120B", params: ["image"], kind: "imageToText" },
  { id: "poolside/laguna-xs-2.1", name: "Laguna XS 2.1" },
  { id: "qwen/qwen4-35b-a3b", name: "Qwen 4 35B A3B" },
  { id: "thinkingmachines/inkling-2-mini", name: "Inkling 2 Mini" },
  { id: "thinkingmachines/inkling-2-small", name: "Inkling 2 Small" },
  { id: "z-ai/glm-5.3-flash", name: "GLM 5.3 Flash" },
];

const filteredBase = (baseNvidia.models || []).filter(
  (m) => m && !REMOVED_MODEL_IDS.has(m.id),
);

// Deduplicate by id (fork additions win).
const seen = new Set(filteredBase.map((m) => m.id));
const merged = [...filteredBase];
for (const m of ADDITIONAL_MODELS) {
  if (!seen.has(m.id)) {
    merged.push(m);
    seen.add(m.id);
  }
}

const override = {
  ...baseNvidia,
  models: merged,
};

export default isForkEnabled() ? override : baseNvidia;
