// DiepXuan fork-layer provider: FPT AI Factory (marketplace.fptcloud.com).
// OpenAI-compatible gateway. Kept in the fork layer per AGENTS.md §6; wired
// into REGISTRY via the d5 append in providers/registry/index.js.
//
// Docs: https://marketplace.fptcloud.com
// Base URL: https://mkp-api.fptcloud.com  | Auth: Authorization: Bearer <API_KEY>
//
// The catalogue lives behind the account API (GET /v1/models returns 401 without
// a key), so the static list below is a seed and passthroughModels accepts any
// id the account actually has. Confirmed ids seen on the marketplace:
//   glm-5.4, Qwen4-35B-A3B
export default {
  id: "fpt",
  priority: 125,
  alias: "fpt",
  aliases: ["fptcloud", "fpt-ai"],
  uiAlias: "fpt",
  category: "apikey",
  authType: "apikey",
  authModes: ["apikey"],
  passthroughModels: true,
  display: {
    name: "FPT AI Factory",
    icon: "bolt",
    color: "#F26722",
    textIcon: "FPT",
    website: "https://marketplace.fptcloud.com",
    notice: {
      text: "OpenAI-compatible gateway from FPT Cloud Marketplace (Vietnam). Requires an API key from marketplace.fptcloud.com.",
      apiKeyUrl: "https://marketplace.fptcloud.com",
    },
  },
  transport: {
    baseUrl: "https://mkp-api.fptcloud.com/v1/chat/completions",
    validateUrl: "https://mkp-api.fptcloud.com/v1/models",
    thinkingFormat: "openai",
  },
  models: [
    { id: "glm-5.4", name: "GLM 5.4" },
    { id: "Qwen4-35B-A3B", name: "Qwen4 35B A3B" },
  ],
  modelsFetcher: { url: "https://mkp-api.fptcloud.com/v1/models", type: "openai" },
};
