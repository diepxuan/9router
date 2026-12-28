// DiepXuan fork-layer override for Agnes AI.
//
// Base `open-sse/providers/registry/agnes.js` is unchanged. master v0.6.3
// already ships Agnes (chat models + passthrough). This overlay keeps that
// newer catalog and adds the fork's image support.
//
// Wired by pointing the base registry import at this module, so the entry
// position (and id uniqueness) stay exactly as upstream defines them.

import baseAgnes from "../../providers/registry/agnes.js";

function isForkEnabled() {
  return process.env.DIEPXUAN_ENABLED !== "false";
}

const IMAGE_MODELS = [
  { id: "agnes-image-2.0-flash", name: "Agnes Image 2.0 Flash", params: ["n", "size"], kind: "image" },
  { id: "agnes-image-2.1-flash", name: "Agnes Image 2.1 Flash", params: ["n", "size"], kind: "image" },
];

const seen = new Set((baseAgnes.models || []).map((model) => model.id));
const mergedModels = [...(baseAgnes.models || [])];
for (const model of IMAGE_MODELS) {
  if (!seen.has(model.id)) {
    mergedModels.push(model);
    seen.add(model.id);
  }
}

const override = {
  ...baseAgnes,
  models: mergedModels,
  serviceKinds: [...new Set([...(baseAgnes.serviceKinds || ["llm"]), "image"])],
  imageConfig: baseAgnes.imageConfig || {
    baseUrl: "https://apihub.agnes-ai.com/v1/images/generations",
  },
  display: {
    ...baseAgnes.display,
    notice: {
      ...(baseAgnes.display?.notice || {}),
      text: "OpenAI-compatible multimodal gateway by Sapiens AI. LLM + image supported; video deferred.",
    },
  },
};

export default isForkEnabled() ? override : baseAgnes;
