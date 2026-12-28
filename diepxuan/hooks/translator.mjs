// DiepXuan fork — overlay hooks: translator pipeline quirks.
//
// master v0.6.3 already ships native custom-tool support (extractCustomToolInput,
// _customToolNames, CUSTOM_TOOL_CALL events). The fork adds:
//   - pre-translation normalisation (NVIDIA tool ids, builtin strip)
//   - apply_patch recognition even without declaration metadata
//   - custom_tool_call handling in the standalone Responses-format conversion

export default [
  {
    "file": "open-sse/translator/index.js",
    "edits": [
      {
        "find": "import { ROLE, GEMINI_ROLE } from \"./schema/roles.js\";\n",
        "mode": "after",
        "insert": "import { sanitizeToolCallIdsForNvidia } from \"../diepxuan/nvidia/cleanToolIds.js\";\nimport { stripBuiltinTools } from \"../diepxuan/transformers/stripBuiltinTools.js\";\nimport { collectCustomToolNames } from \"../diepxuan/codex/customToolBridge.js\";\n"
      },
      {
        "find": "  ensureInitialized();\n  let result = body;\n  // Role the client actually ended on, before any translator drops an emptied turn.\n  const clientLastRole = detectClientLastRole(body);\n",
        "mode": "after",
        "insert": "  // diepxuan: remember custom tool declarations before translation so the\n  // response side can emit custom_tool_call events (Codex apply_patch etc.).\n  if (clientTool === \"codex\") {\n    const customToolNames = collectCustomToolNames(result);\n    if (customToolNames.length > 0) result._customToolNames = customToolNames;\n  }\n"
      },
      {
        "find": "  // Capture thinking intent from the original (pre-translation) body, before any\n",
        "mode": "before",
        "insert": "  // diepxuan: NVIDIA NIM requires [a-zA-Z0-9]{9} tool_call ids (stricter than\n  // Anthropic pattern). Rewrite ids for NVIDIA target after base sanitizer.\n  sanitizeToolCallIdsForNvidia(result, provider);\n"
      },
      {
        "find": "  // Claude cloaking: rename client tools with CLAUDE_TOOL_SUFFIX (anti-ban)\n",
        "mode": "before",
        "insert": "  // diepxuan: strip nameless builtin tools from providers that declare\n  // stripBuiltinTools in their per-format transport entry (e.g. MiniMax Claude endpoint).\n  const stripCfg = credentials?.runtimeTransport?.stripBuiltinTools;\n  if (stripCfg) stripBuiltinTools(result, model, stripCfg);\n"
      }
    ]
  },
  {
    "file": "open-sse/translator/formats/responsesApi.js",
    "edits": [
      {
        "find": "import { ROLE, OPENAI_BLOCK, RESPONSES_ITEM } from \"../schema/index.js\";\n",
        "mode": "after",
        "insert": "import { isCustomTool, wrapCustomToolArguments } from \"../../diepxuan/codex/customToolBridge.js\";\n"
      },
      {
        "find": "    else if (itemType === RESPONSES_ITEM.FUNCTION_CALL) {\n",
        "mode": "replace",
        "insert": "    else if (itemType === RESPONSES_ITEM.FUNCTION_CALL || itemType === RESPONSES_ITEM.CUSTOM_TOOL_CALL) {\n"
      },
      {
        "find": "      if (!item.name || typeof item.name !== \"string\" || item.name.trim() === \"\") continue;\n      currentAssistantMsg.tool_calls.push({\n        id: item.call_id,\n        type: OPENAI_BLOCK.FUNCTION,\n        function: {\n          name: item.name,\n          arguments: item.arguments\n        }\n      });\n",
        "mode": "replace",
        "insert": "      if (!item.name || typeof item.name !== \"string\" || item.name.trim() === \"\") continue;\n      const isCustom = isCustomTool(item);\n      const toolInput = isCustom ? wrapCustomToolArguments(item.input ?? item.arguments) : item.arguments;\n      currentAssistantMsg.tool_calls.push({\n        id: item.call_id,\n        type: OPENAI_BLOCK.FUNCTION,\n        function: {\n          name: item.name,\n          arguments: toolInput\n        }\n      });\n"
      },
      {
        "find": "    else if (itemType === RESPONSES_ITEM.FUNCTION_CALL_OUTPUT) {\n",
        "mode": "replace",
        "insert": "    else if (itemType === RESPONSES_ITEM.FUNCTION_CALL_OUTPUT || itemType === RESPONSES_ITEM.CUSTOM_TOOL_CALL_OUTPUT) {\n"
      }
    ]
  },
  {
    "file": "open-sse/handlers/chatCore/nonStreamingHandler.js",
    "edits": [
      {
        "find": "import { ROLE, RESPONSES_ITEM } from \"../../translator/schema/index.js\";\n",
        "mode": "after",
        "insert": "import { isCustomTool } from \"../../diepxuan/codex/customToolBridge.js\";\n"
      },
      {
        "find": "    const custom = customToolNames?.has(fn.name);\n",
        "mode": "replace",
        "insert": "    const custom = customToolNames?.has(fn.name) || isCustomTool({ name: fn.name });\n"
      }
    ]
  },
  {
    "file": "open-sse/handlers/chatCore/sseToJsonHandler.js",
    "edits": [
      {
        "find": "import { ROLE, RESPONSES_ITEM } from \"../../translator/schema/index.js\";\n",
        "mode": "after",
        "insert": "import { isCustomTool } from \"../../diepxuan/codex/customToolBridge.js\";\n"
      },
      {
        "find": "    const custom = customToolNames?.has(fn.name);\n",
        "mode": "replace",
        "insert": "    const custom = customToolNames?.has(fn.name) || isCustomTool({ name: fn.name });\n"
      }
    ]
  },
  {
    "file": "open-sse/translator/response/openai-responses.js",
    "edits": [
      {
        "find": "import { FORMATS } from \"../formats.js\";\n",
        "mode": "after",
        "insert": "import { isCustomTool as isDiepXuanCustomTool } from \"../../diepxuan/codex/customToolBridge.js\";\n",
        "optional": true
      },
      {
        "find": "function isCustomTool(state, name) {\n  return !!name && state.customToolNames?.has(name);\n}\n",
        "mode": "replace",
        "insert": "function isCustomTool(state, name) {\n  if (name && state.customToolNames?.has(name)) return true;\n  return isDiepXuanCustomTool({ name });\n}\n"
      }
    ]
  }
];
