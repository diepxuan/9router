// DiepXuan fork-layer provider: FreeAI (freeai.com).
// OpenAI-compatible gateway that only serves zero-cost models.
// Kept in the fork layer per AGENTS.md §6; wired into REGISTRY via a single
// append in providers/registry/index.js.
//
// Docs: https://www.freeai.com/
// Base URL: https://www.freeai.com/api/v1  | Auth: Authorization: Bearer <API_KEY>
// API token: https://www.freeai.com/settings/api
//
// Free model list verified via the live API on 2026-12-24
// (GET https://www.freeai.com/api/v1/models with an account token; every entry
// reports `free: true`). The catalogue rotates, so passthroughModels is on and
// the static list is the seed/offline fallback. The endpoint requires auth, so
// no unauthenticated modelsFetcher is declared.
//
// context_length values come from the live /models response:
//   auto/*                                 -> 128000
//   cheaperinference/nemotron-3.5-lightning-free -> 1000000
//   cheaperinference/glyph-cluster         -> 256000
//   cheaperinference/beam-contributor      -> 1048576
//   cheaperinference/flint-v1.1            -> 262144
//   cheaperinference/toolcall              -> 1000000
export default {
  id: "freeai",
  priority: 130,
  alias: "fai",
  aliases: ["freeai-com"],
  uiAlias: "fai",
  category: "freeTier",
  authType: "apikey",
  authModes: ["apikey"],
  passthroughModels: true,
  display: {
    name: "FreeAI",
    icon: "auto_awesome",
    color: "#16A34A",
    textIcon: "FA",
    website: "https://www.freeai.com",
    notice: {
      text: "Free-only OpenAI-compatible gateway: auto routing (coding / chat / reasoning) plus free third-party models. Needs an API token from freeai.com.",
      apiKeyUrl: "https://www.freeai.com/settings/api",
    },
  },
  transport: {
    baseUrl: "https://www.freeai.com/api/v1/chat/completions",
    validateUrl: "https://www.freeai.com/api/v1/models",
    thinkingFormat: "openai",
  },
  models: [
    { id: "auto/coding:free", name: "Auto: best free for coding", contextLength: 128000 },
    { id: "auto/chat:free", name: "Auto: fast", contextLength: 128000 },
    { id: "auto/reasoning:free", name: "Auto: reasoning", contextLength: 128000 },
    { id: "cheaperinference/nemotron-3.5-lightning-free", name: "Nemotron 3.5 Lightning (Free)", contextLength: 1000000 },
    { id: "cheaperinference/glyph-cluster", name: "Glyph Cluster (Free)", contextLength: 256000 },
    { id: "cheaperinference/beam-contributor", name: "Beam Contributor (Free)", contextLength: 1048576 },
    { id: "cheaperinference/flint-v1.1", name: "Flint v1.1 (Free)", contextLength: 262144 },
    { id: "cheaperinference/toolcall", name: "Toolcall (Free)", contextLength: 1000000 },
  ],
};
