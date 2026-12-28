// DiepXuan fork — overlay hooks: registry, executors, capabilities, db, infra.
//
// Anchors are applied to a copy of the base ref; the repo itself stays clean.
// Every anchor must match exactly once or the build aborts (fail-loud).

export default [
  {
    "file": "open-sse/providers/registry/index.js",
    "edits": [
      {
        "find": "import p58 from \"./minimax-cn.js\";\n",
        "mode": "replace",
        "insert": "import p58 from \"../../diepxuan/registry/minimax-cn.js\";\n"
      },
      {
        "find": "import p59 from \"./minimax.js\";\n",
        "mode": "replace",
        "insert": "import p59 from \"../../diepxuan/registry/minimax.js\";\n"
      },
      {
        "find": "import p64 from \"./nvidia.js\";\n",
        "mode": "replace",
        "insert": "import p64 from \"../../diepxuan/registry/nvidia.js\";\n"
      },
      {
        "find": "import p129 from \"./agnes.js\";\n",
        "mode": "replace",
        "insert": "import p129 from \"../../diepxuan/registry/agnes.js\";\n"
      },
      {
        "find": "import p161 from \"./chatgpt.js\";\n",
        "mode": "after",
        "insert": "// DiepXuan fork-only providers (not present upstream)\nimport d1 from \"../../diepxuan/registry/zenmux.js\";\nimport d2 from \"../../diepxuan/registry/aihubmix.js\";\nimport d3 from \"../../diepxuan/registry/llmgateway.js\";\nimport d4 from \"../../diepxuan/registry/freeai.js\";\nimport d5 from \"../../diepxuan/registry/fpt.js\";\n"
      },
      {
        "find": "  p161,\n];",
        "mode": "replace",
        "insert": "  p161,\n  d1,\n  d2,\n  d3,\n  d4,\n  d5,\n];"
      }
    ]
  },
  {
    "file": "open-sse/executors/index.js",
    "edits": [
      {
        "find": "import { MistralExecutor } from \"./mistral.js\";\n",
        "mode": "after",
        "insert": "import { isDiepXuanEnabled } from \"../../src/diepxuan/shared/config/flags.js\";\n// diepxuan fork-layer default executor (applies paramSupportHooks)\nimport { DiepxuanDefaultExecutor } from \"../diepxuan/executors/default.js\";\n"
      },
      {
        "find": "  if (!defaultCache.has(provider)) defaultCache.set(provider, new DefaultExecutor(provider));",
        "mode": "replace",
        "insert": "  if (!defaultCache.has(provider)) defaultCache.set(provider, isDiepXuanEnabled() ? new DiepxuanDefaultExecutor(provider) : new DefaultExecutor(provider));"
      }
    ]
  },
  {
    "file": "open-sse/handlers/imageProviders/index.js",
    "edits": [
      {
        "find": "  sensenova: createOpenAIAdapter(\"sensenova\"),\n",
        "mode": "after",
        "insert": "  agnes: createOpenAIAdapter(\"agnes\"), // DiepXuan fork: Agnes AI image (OpenAI-compatible)\n"
      }
    ]
  },
  {
    "file": ".gitignore",
    "edits": [
      {
        "find": ".scratch/\n",
        "mode": "replace",
        "insert": ".scratch/\n\n# DiepXuan fork local-only working state (ported from fork main)\nmemory/\n.openclaw/\nscripts/sync.sh\n"
      }
    ]
  },
  {
    "file": "next.config.mjs",
    "edits": [
      {
        "find": "  serverExternalPackages: [\"better-sqlite3\", \"sql.js\", \"node:sqlite\", \"bun:sqlite\", \"open\", \"@aws-sdk/credential-providers\", \"wreq-js\", \"undici\"],\n",
        "mode": "after",
        "insert": "  allowedDevOrigins: [\"localhost\", \"9router.diepxuan.corp\", \"9router.diepxuan.io.vn\", \"10.0.0.101\"],\n"
      }
    ]
  },
  {
    "file": "public/i18n/literals/vi.json",
    "edits": [
      {
        "find": "  \"Round Robin\": \"Round Robin\",\n",
        "mode": "replace",
        "insert": "  \"Round Robin\": \"Luân phiên\",\n"
      },
      {
        "find": "  \"extras status failed\": \"Lấy trạng thái gói bổ trợ thất bại\"\n}\n",
        "mode": "replace",
        "insert": "  \"extras status failed\": \"Lấy trạng thái gói bổ trợ thất bại\",\n  \"Group models under one name, then pick a strategy per combo:\": \"Gom các model dưới một tên, rồi chọn chiến lược cho mỗi combo:\",\n  \"Fallback — tries models in order (next on failure)\": \"Fallback — thử các model theo thứ tự (model tiếp theo khi lỗi)\",\n  \"Round Robin — rotates models across requests to spread load\": \"Luân phiên — xoay vòng model giữa các request để phân tải\",\n  \"Fusion — queries all models in parallel, then a judge synthesizes one answer. Best quality, but costs the most: every request bills all panel models + the judge (N+1 calls)\": \"Fusion — truy vấn tất cả model song song, sau đó một judge tổng hợp thành một câu trả lời. Chất lượng cao nhất nhưng tốn kém nhất: mỗi request tính phí tất cả panel models + judge (N+1 calls)\",\n  \"Capacity auto-switch — sends image/PDF/audio requests to a model that supports them first\": \"Capacity auto-switch — gửi request hình ảnh/PDF/audio đến model hỗ trợ trước\",\n  \"Round Robin — rotate\": \"Luân phiên — xoay vòng\",\n  \"Fallback — try in order\": \"Fallback — thử theo thứ tự\",\n  \"Fusion — panel + judge\": \"Fusion — panel + judge\"\n}\n"
      }
    ]
  },
  {
    "file": "open-sse/providers/capabilities.js",
    "edits": [
      {
        "find": "PROVIDER_CAPABILITIES[\"sensenova-intl\"] = {\n  \"sensenova-6.8-flash\": SENSENOVA_INTL_CHAT,\n  \"sensenova-6.8-flash-lite\": SENSENOVA_INTL_CHAT,\n  \"sensenova-6.7-flash-lite\": SENSENOVA_INTL_CHAT,\n};\n",
        "mode": "after",
        "insert": "\n// FreeAI (freeai.com) publishes its own context windows in /models; mirror them\n// here so /v1/models and the dashboard emit the real window per model.\nPROVIDER_CAPABILITIES[\"freeai\"] = {\n  \"auto/coding:free\": { contextWindow: 128000, maxOutput: 64000 },\n  \"auto/chat:free\": { contextWindow: 128000, maxOutput: 64000 },\n  \"auto/reasoning:free\": { reasoning: true, contextWindow: 128000, maxOutput: 64000 },\n  \"cheaperinference/nemotron-3.5-lightning-free\": { reasoning: true, contextWindow: 1000000, maxOutput: 64000 },\n  \"cheaperinference/glyph-cluster\": { contextWindow: 256000, maxOutput: 64000 },\n  \"cheaperinference/beam-contributor\": { contextWindow: 1048576, maxOutput: 64000 },\n  \"cheaperinference/flint-v1.1\": { contextWindow: 262144, maxOutput: 64000 },\n  \"cheaperinference/toolcall\": { tools: true, contextWindow: 1000000, maxOutput: 64000 },\n};\n// FPT AI Factory (marketplace.fptcloud.com). Unknown windows stay uncapped\n// (passthroughModels pulls the account catalogue); only the seed ids are listed.\nPROVIDER_CAPABILITIES[\"fpt\"] = {\n  \"glm-5.4\": { tools: true, reasoning: true, contextWindow: 200000, maxOutput: 64000 },\n  \"Qwen4-35B-A3B\": { tools: true, contextWindow: 131072, maxOutput: 32768 },\n};\n"
      }
    ]
  }
];
