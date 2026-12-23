// DiepXuan fork — overlay hooks: registry, executors, capabilities, db, infra.
//
// Anchors are applied to a copy of the base ref; the repo itself stays clean.
// Every anchor must match exactly once or the build aborts (fail-loud).

export default [
  // ── provider registry ─────────────────────────────────────────────────
  // upstream master v0.6.3 already ships agnes, tokenrouter, groq, nvidia,
  // qoder, minimax(+-cn), openai, kilocode and gemini. Appending fork copies
  // would duplicate ids (breaking registry-uniqueness tests) and would also
  // override newer upstream catalogs with stale fork snapshots. So instead we
  // repoint those nine imports at the fork override modules (which spread the
  // upstream record and add only the fork delta), and append only the three
  // providers upstream does not have (zenmux, aihubmix, llmgateway).
  {
    file: "open-sse/providers/registry/index.js",
    edits: [
      {
        find: 'import p35 from "./gemini.js";\n',
        mode: "replace",
        insert: 'import p35 from "../../diepxuan/registry/gemini.js";\n',
      },
      {
        find: 'import p44 from "./groq.js";\n',
        mode: "replace",
        insert: 'import p44 from "../../diepxuan/registry/groq.js";\n',
      },
      {
        find: 'import p51 from "./kilocode.js";\n',
        mode: "replace",
        insert: 'import p51 from "../../diepxuan/registry/kilocode.js";\n',
      },
      {
        find: 'import p58 from "./minimax-cn.js";\n',
        mode: "replace",
        insert: 'import p58 from "../../diepxuan/registry/minimax-cn.js";\n',
      },
      {
        find: 'import p59 from "./minimax.js";\n',
        mode: "replace",
        insert: 'import p59 from "../../diepxuan/registry/minimax.js";\n',
      },
      {
        find: 'import p64 from "./nvidia.js";\n',
        mode: "replace",
        insert: 'import p64 from "../../diepxuan/registry/nvidia.js";\n',
      },
      {
        find: 'import p67 from "./openai.js";\n',
        mode: "replace",
        insert: 'import p67 from "../../diepxuan/registry/openai.js";\n',
      },
      {
        find: 'import p75 from "./qoder.js";\n',
        mode: "replace",
        insert: 'import p75 from "../../diepxuan/registry/qoder.js";\n',
      },
      {
        find: 'import p116 from "./tokenrouter.js";\n',
        mode: "replace",
        insert: 'import p116 from "../../diepxuan/registry/tokenrouter.js";\n',
      },
      {
        find: 'import p129 from "./agnes.js";\n',
        mode: "replace",
        insert: 'import p129 from "../../diepxuan/registry/agnes.js";\n',
      },
      {
        // three providers upstream does not have: append, ids are unique
        find: 'import p161 from "./chatgpt.js";\n',
        mode: "after",
        insert: [
          "// DiepXuan fork-only providers (not present upstream)",
          'import d1 from "../../diepxuan/registry/zenmux.js";',
          'import d2 from "../../diepxuan/registry/aihubmix.js";',
          'import d3 from "../../diepxuan/registry/llmgateway.js";',
          "",
        ].join("\n"),
      },
      {
        find: "  p161,\n];",
        mode: "replace",
        insert: [
          "  p161,",
          "  d1,",
          "  d2,",
          "  d3,",
          "];",
        ].join("\n"),
      },
    ],
  },

  // ── executors: groq override + fork default executor ──────────────────
  {
    file: "open-sse/executors/index.js",
    edits: [
      {
        find: 'import { MistralExecutor } from "./mistral.js";\n',
        mode: "after",
        insert: [
          'import { isDiepXuanEnabled } from "../../src/diepxuan/shared/config/flags.js";',
          "// diepxuan fork-layer executors",
          'import DiepxuanGroqExecutor from "../diepxuan/executors/groq.js";',
          'import { DiepxuanDefaultExecutor } from "../diepxuan/executors/default.js";',
          "",
        ].join("\n"),
      },
      {
        find: '  "mimo-free": new MimoFreeExecutor(),\n',
        mode: "after",
        insert: '  "groq": new (isDiepXuanEnabled() ? DiepxuanGroqExecutor : DefaultExecutor)(),\n',
      },
      {
        find: "  if (!defaultCache.has(provider)) defaultCache.set(provider, new DefaultExecutor(provider));",
        mode: "replace",
        insert: "  if (!defaultCache.has(provider)) defaultCache.set(provider, isDiepXuanEnabled() ? new DiepxuanDefaultExecutor(provider) : new DefaultExecutor(provider));",
      },
    ],
  },

  // ── capabilities: Groq reasoning shape ────────────────────────────────
  {
    file: "open-sse/providers/capabilities.js",
    edits: [
      {
        find: "  // glm-5.3-flash on OpenCode Go is served by a backend that rejects the z.ai\n",
        mode: "before",
        insert: [
          "  // Groq is OpenAI-compatible → rejects Qwen/MiniMax native `thinking`/`reasoning_content` fields.",
          "  // Force openai reasoning_effort format for Groq-hosted reasoning models.",
          '  "groq": {',
          '    "qwen/qwen3.6-27b": { reasoning: true, thinkingFormat: "openai", contextWindow: 131072, maxOutput: 16384 },',
          '    "minimaxai/minimax-m2.7": { reasoning: true, thinkingFormat: "openai", thinkingCanDisable: false, contextWindow: 200000, maxOutput: 48000 },',
          "  },",
          "",
        ].join("\n"),
      },
    ],
  },

  // ── image providers: agnes adapter ────────────────────────────────────
  {
    file: "open-sse/handlers/imageProviders/index.js",
    edits: [
      {
        find: '  sensenova: createOpenAIAdapter("sensenova"),\n',
        mode: "after",
        insert: '  agnes: createOpenAIAdapter("agnes"), // DiepXuan fork: Agnes AI image (OpenAI-compatible)\n',
      },
    ],
  },

  // ── account fallback: learn context length from 4xx errors ────────────
  // 5th parameter is the full model id ("provider/model"); the 4th keeps its
  // upstream meaning (provider id) so provider-scoped ERROR_RULES still match.
  {
    file: "open-sse/services/accountFallback.js",
    edits: [
      {
        find: 'import { ERROR_RULES, BACKOFF_CONFIG, TRANSIENT_COOLDOWN_MS } from "../config/errorConfig.js";\n',
        mode: "after",
        insert: 'import { updateContextLengthFromError } from "../diepxuan/contextLength/errorParser.js";\n',
      },
      {
        find: "export function checkFallbackError(status, errorText, backoffLevel = 0, provider = null) {\n",
        mode: "replace",
        insert: [
          "export function checkFallbackError(status, errorText, backoffLevel = 0, provider = null, modelId = null) {",
          "  // diepxuan: capture 400 context-length errors to update model cache",
          "  if (modelId) updateContextLengthFromError(status, errorText, modelId);",
          "",
        ].join("\n"),
      },
    ],
  },

  // ── auth: pass the model id so context learning is keyed per model ────
  {
    file: "src/sse/services/auth.js",
    edits: [
      {
        find: "    ({ shouldFallback, cooldownMs, newBackoffLevel } = checkFallbackError(status, errorText, backoffLevel, resolveProviderId(provider)));",
        mode: "replace",
        insert: [
          "    ({ shouldFallback, cooldownMs, newBackoffLevel } = checkFallbackError(",
          "      status, errorText, backoffLevel, resolveProviderId(provider), `${resolveProviderId(provider)}/${model}`",
          "    ));",
        ].join("\n"),
      },
    ],
  },

  // ── upstream error: keep raw body + parsed error object ───────────────
  {
    file: "open-sse/utils/error.js",
    edits: [
      {
        find: " * @returns {Promise<{statusCode: number, message: string, resetsAtMs?: number}>}",
        mode: "replace",
        insert: " * @returns {Promise<{statusCode: number, message: string, resetsAtMs?: number, body?: string, errorBody?: object|string}>}",
      },
      {
        find: "        return { statusCode: parsed.status || response.status, message: msg, resetsAtMs: parsed.resetsAtMs };",
        mode: "replace",
        insert: "        return { statusCode: parsed.status || response.status, message: msg, resetsAtMs: parsed.resetsAtMs, body: bodyText || undefined, errorBody: undefined };",
      },
      {
        find: "  let message = \"\";\n  try {\n    const json = JSON.parse(bodyText);\n    message = json.error?.message || json.message || json.error || bodyText;\n  } catch {\n    message = bodyText;\n  }\n",
        mode: "replace",
        insert: [
          '  let message = "";',
          "  let parsedJson = null;",
          "  try {",
          "    parsedJson = JSON.parse(bodyText);",
          "    message = parsedJson.error?.message || parsedJson.message || parsedJson.error || bodyText;",
          "  } catch {",
          "    message = bodyText;",
          "  }",
          "",
        ].join("\n"),
      },
      {
        find: "  return { statusCode: response.status, message: finalMessage };",
        mode: "replace",
        insert: "  return { statusCode: response.status, message: finalMessage, body: bodyText || undefined, errorBody: parsedJson || undefined };",
      },
    ],
  },

  // ── .gitignore: fork local-only paths (agent memory, sync script) ──────
  {
    file: ".gitignore",
    edits: [
      {
        find: ".scratch/\n",
        mode: "replace",
        insert: [
          ".scratch/",
          "",
          "# DiepXuan fork local-only working state (ported from fork main)",
          "memory/",
          ".openclaw/",
          "scripts/sync.sh",
          "",
        ].join("\n"),
      },
    ],
  },

  // ── next.config: allow fork dev origins ───────────────────────────────
  {
    file: "next.config.mjs",
    edits: [
      {
        find: '  serverExternalPackages: ["better-sqlite3", "sql.js", "node:sqlite", "bun:sqlite", "open", "@aws-sdk/credential-providers", "wreq-js", "undici"],\n',
        mode: "after",
        insert: '  allowedDevOrigins: ["10.0.0.122", "localhost", "9router.diepxuan.corp", "10.0.0.101"],\n',
      },
    ],
  },

  // ── migrations: register fork migration 002 ───────────────────────────
  {
    file: "src/lib/db/migrations/index.js",
    edits: [
      {
        find: 'import m001 from "./001-initial.js";\n',
        mode: "after",
        insert: 'import m002 from "./002-drop-rate-limit-tables.js";\n',
      },
      {
        find: "export const MIGRATIONS = [m001].sort((a, b) => a.version - b.version);",
        mode: "replace",
        insert: "export const MIGRATIONS = [m001, m002].sort((a, b) => a.version - b.version);",
      },
    ],
  },

  // ── vi locale: fork translation fixes/additions ───────────────────────
  {
    file: "public/i18n/literals/vi.json",
    edits: [
      {
        find: `  "Round Robin": "Round Robin",\n`,
        mode: "replace",
        insert: `  "Round Robin": "Luân phiên",\n`,
      },
      {
        find: `  "extras status failed": "Lấy trạng thái gói bổ trợ thất bại"\n}\n`,
        mode: "replace",
        insert: [
          `  "extras status failed": "Lấy trạng thái gói bổ trợ thất bại",`,
          `  "Group models under one name, then pick a strategy per combo:": "Gom các model dưới một tên, rồi chọn chiến lược cho mỗi combo:",`,
          `  "Fallback — tries models in order (next on failure)": "Fallback — thử các model theo thứ tự (model tiếp theo khi lỗi)",`,
          `  "Round Robin — rotates models across requests to spread load": "Luân phiên — xoay vòng model giữa các request để phân tải",`,
          `  "Fusion — queries all models in parallel, then a judge synthesizes one answer. Best quality, but costs the most: every request bills all panel models + the judge (N+1 calls)": "Fusion — truy vấn tất cả model song song, sau đó một judge tổng hợp thành một câu trả lời. Chất lượng cao nhất nhưng tốn kém nhất: mỗi request tính phí tất cả panel models + judge (N+1 calls)",`,
          `  "Capacity auto-switch — sends image/PDF/audio requests to a model that supports them first": "Capacity auto-switch — gửi request hình ảnh/PDF/audio đến model hỗ trợ trước",`,
          `  "Round Robin — rotate": "Luân phiên — xoay vòng",`,
          `  "Fallback — try in order": "Fallback — thử theo thứ tự",`,
          `  "Fusion — panel + judge": "Fusion — panel + judge"`,
          "}",
          "",
        ].join("\n"),
      },
    ],
  },
];
