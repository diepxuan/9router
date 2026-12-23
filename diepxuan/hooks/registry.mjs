// DiepXuan fork — overlay hooks: registry, executors, capabilities, db, infra.
//
// Anchors are applied to a copy of the base ref; the repo itself stays clean.
// Every anchor must match exactly once or the build aborts (fail-loud).

export default [
  {
    "file": "open-sse/providers/registry/index.js",
    "edits": [
      {
        "find": "import p35 from \"./gemini.js\";\n",
        "mode": "replace",
        "insert": "import p35 from \"../../diepxuan/registry/gemini.js\";\n"
      },
      {
        "find": "import p44 from \"./groq.js\";\n",
        "mode": "replace",
        "insert": "import p44 from \"../../diepxuan/registry/groq.js\";\n"
      },
      {
        "find": "import p51 from \"./kilocode.js\";\n",
        "mode": "replace",
        "insert": "import p51 from \"../../diepxuan/registry/kilocode.js\";\n"
      },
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
        "find": "import p67 from \"./openai.js\";\n",
        "mode": "replace",
        "insert": "import p67 from \"../../diepxuan/registry/openai.js\";\n"
      },
      {
        "find": "import p75 from \"./qoder.js\";\n",
        "mode": "replace",
        "insert": "import p75 from \"../../diepxuan/registry/qoder.js\";\n"
      },
      {
        "find": "import p116 from \"./tokenrouter.js\";\n",
        "mode": "replace",
        "insert": "import p116 from \"../../diepxuan/registry/tokenrouter.js\";\n"
      },
      {
        "find": "import p129 from \"./agnes.js\";\n",
        "mode": "replace",
        "insert": "import p129 from \"../../diepxuan/registry/agnes.js\";\n"
      },
      {
        "find": "import p161 from \"./chatgpt.js\";\n",
        "mode": "after",
        "insert": "// DiepXuan fork-only providers (not present upstream)\nimport d1 from \"../../diepxuan/registry/zenmux.js\";\nimport d2 from \"../../diepxuan/registry/aihubmix.js\";\nimport d3 from \"../../diepxuan/registry/llmgateway.js\";\n"
      },
      {
        "find": "  p161,\n];",
        "mode": "replace",
        "insert": "  p161,\n  d1,\n  d2,\n  d3,\n];"
      }
    ]
  },
  {
    "file": "open-sse/executors/index.js",
    "edits": [
      {
        "find": "import { MistralExecutor } from \"./mistral.js\";\n",
        "mode": "after",
        "insert": "import { isDiepXuanEnabled } from \"../../src/diepxuan/shared/config/flags.js\";\n// diepxuan fork-layer executors\nimport DiepxuanGroqExecutor from \"../diepxuan/executors/groq.js\";\nimport { DiepxuanDefaultExecutor } from \"../diepxuan/executors/default.js\";\n"
      },
      {
        "find": "  \"mimo-free\": new MimoFreeExecutor(),\n",
        "mode": "after",
        "insert": "  \"groq\": new (isDiepXuanEnabled() ? DiepxuanGroqExecutor : DefaultExecutor)(),\n"
      },
      {
        "find": "  if (!defaultCache.has(provider)) defaultCache.set(provider, new DefaultExecutor(provider));",
        "mode": "replace",
        "insert": "  if (!defaultCache.has(provider)) defaultCache.set(provider, isDiepXuanEnabled() ? new DiepxuanDefaultExecutor(provider) : new DefaultExecutor(provider));"
      }
    ]
  },
  {
    "file": "open-sse/providers/capabilities.js",
    "edits": [
      {
        "find": "  // glm-5.3-flash on OpenCode Go is served by a backend that rejects the z.ai\n",
        "mode": "before",
        "insert": "  // Groq is OpenAI-compatible → rejects Qwen/MiniMax native `thinking`/`reasoning_content` fields.\n  // Force openai reasoning_effort format for Groq-hosted reasoning models.\n  \"groq\": {\n    \"qwen/qwen3.6-27b\": { reasoning: true, thinkingFormat: \"openai\", contextWindow: 131072, maxOutput: 16384 },\n    \"minimaxai/minimax-m2.7\": { reasoning: true, thinkingFormat: \"openai\", thinkingCanDisable: false, contextWindow: 200000, maxOutput: 48000 },\n  },\n"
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
    "file": "open-sse/utils/error.js",
    "edits": [
      {
        "find": " * @returns {Promise<{statusCode: number, message: string, resetsAtMs?: number}>}",
        "mode": "replace",
        "insert": " * @returns {Promise<{statusCode: number, message: string, resetsAtMs?: number, body?: string, errorBody?: object|string}>}"
      },
      {
        "find": "        return { statusCode: parsed.status || response.status, message: msg, resetsAtMs: parsed.resetsAtMs };",
        "mode": "replace",
        "insert": "        return { statusCode: parsed.status || response.status, message: msg, resetsAtMs: parsed.resetsAtMs, body: bodyText || undefined, errorBody: undefined };"
      },
      {
        "find": "  let message = \"\";\n  try {\n    const json = JSON.parse(bodyText);\n    message = json.error?.message || json.message || json.error || bodyText;\n  } catch {\n    message = bodyText;\n  }\n",
        "mode": "replace",
        "insert": "  let message = \"\";\n  let parsedJson = null;\n  try {\n    parsedJson = JSON.parse(bodyText);\n    message = parsedJson.error?.message || parsedJson.message || parsedJson.error || bodyText;\n  } catch {\n    message = bodyText;\n  }\n"
      },
      {
        "find": "  return { statusCode: response.status, message: finalMessage };",
        "mode": "replace",
        "insert": "  return { statusCode: response.status, message: finalMessage, body: bodyText || undefined, errorBody: parsedJson || undefined };"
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
        "insert": "  allowedDevOrigins: [\"10.0.0.122\", \"localhost\", \"9router.diepxuan.corp\", \"10.0.0.101\"],\n"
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
  }
];
