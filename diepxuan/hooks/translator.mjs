// DiepXuan fork — overlay hooks: translator pipeline quirks.
//
// master v0.6.3 already ships native custom-tool support (extractCustomToolInput,
// _customToolNames, CUSTOM_TOOL_CALL events). The fork adds:
//   - pre-translation normalisation (NVIDIA tool ids, codex markers, builtin strip)
//   - apply_patch recognition even without declaration metadata
//   - custom_tool_call handling in the standalone Responses-format conversion

export default [
  {
    file: "open-sse/translator/index.js",
    edits: [
      {
        find: 'import { ROLE, GEMINI_ROLE } from "./schema/roles.js";\n',
        mode: "after",
        insert: [
          'import { sanitizeToolCallIdsForNvidia } from "../diepxuan/nvidia/cleanToolIds.js";',
          'import { stripBuiltinTools } from "../diepxuan/transformers/stripBuiltinTools.js";',
          'import { stripCodexModelMarkersFromBody } from "../diepxuan/transformers/stripCodexModelMarkers.js";',
          'import { collectCustomToolNames } from "../diepxuan/codex/customToolBridge.js";',
          "",
        ].join("\n"),
      },
      {
        find: "  ensureInitialized();\n  let result = body;\n  // Role the client actually ended on, before any translator drops an emptied turn.\n  const clientLastRole = detectClientLastRole(body);\n",
        mode: "after",
        insert: [
          "  // diepxuan: remember custom tool declarations before translation so the",
          "  // response side can emit custom_tool_call events (Codex apply_patch etc.).",
          '  if (clientTool === "codex") {',
          "    const customToolNames = collectCustomToolNames(result);",
          "    if (customToolNames.length > 0) result._customToolNames = customToolNames;",
          "  }",
          "",
        ].join("\n"),
      },
      {
        find: "  // Capture thinking intent from the original (pre-translation) body, before any\n",
        mode: "before",
        insert: [
          "  // diepxuan: NVIDIA NIM requires [a-zA-Z0-9]{9} tool_call ids (stricter than",
          "  // Anthropic pattern). Rewrite ids for NVIDIA target after base sanitizer.",
          "  sanitizeToolCallIdsForNvidia(result, provider);",
          "",
        ].join("\n"),
      },
      {
        find: "  // Claude cloaking: rename client tools with CLAUDE_TOOL_SUFFIX (anti-ban)\n",
        mode: "before",
        insert: [
          "  // diepxuan: strip Codex model delimiter markers from conversation text",
          "  // so upstream models do not see/echo `]<]model[>`.",
          "  stripCodexModelMarkersFromBody(result);",
          "",
          "  // diepxuan: strip nameless builtin tools from providers that declare",
          "  // stripBuiltinTools in their per-format transport entry (e.g. MiniMax Claude endpoint).",
          "  const stripCfg = credentials?.runtimeTransport?.stripBuiltinTools;",
          "  if (stripCfg) stripBuiltinTools(result, model, stripCfg);",
          "",
        ].join("\n"),
      },
    ],
  },

  // Standalone Responses-format conversion (used by handlers/responsesHandler.js):
  // master does not handle custom_tool_call here; the fork bridge does.
  {
    file: "open-sse/translator/formats/responsesApi.js",
    edits: [
      {
        find: 'import { ROLE, OPENAI_BLOCK, RESPONSES_ITEM } from "../schema/index.js";\n',
        mode: "after",
        insert: 'import { isCustomTool, wrapCustomToolArguments } from "../../diepxuan/codex/customToolBridge.js";\n',
      },
      {
        find: "    else if (itemType === RESPONSES_ITEM.FUNCTION_CALL) {\n",
        mode: "replace",
        insert: "    else if (itemType === RESPONSES_ITEM.FUNCTION_CALL || itemType === RESPONSES_ITEM.CUSTOM_TOOL_CALL) {\n",
      },
      {
        find: "      if (!item.name || typeof item.name !== \"string\" || item.name.trim() === \"\") continue;\n      currentAssistantMsg.tool_calls.push({\n        id: item.call_id,\n        type: OPENAI_BLOCK.FUNCTION,\n        function: {\n          name: item.name,\n          arguments: item.arguments\n        }\n      });\n",
        mode: "replace",
        insert: [
          "      if (!item.name || typeof item.name !== \"string\" || item.name.trim() === \"\") continue;",
          "      const isCustom = isCustomTool(item);",
          "      const toolInput = isCustom ? wrapCustomToolArguments(item.input ?? item.arguments) : item.arguments;",
          "      currentAssistantMsg.tool_calls.push({",
          "        id: item.call_id,",
          "        type: OPENAI_BLOCK.FUNCTION,",
          "        function: {",
          "          name: item.name,",
          "          arguments: toolInput",
          "        }",
          "      });",
        ].join("\n") + "\n",
      },
      {
        find: "    else if (itemType === RESPONSES_ITEM.FUNCTION_CALL_OUTPUT) {\n",
        mode: "replace",
        insert: "    else if (itemType === RESPONSES_ITEM.FUNCTION_CALL_OUTPUT || itemType === RESPONSES_ITEM.CUSTOM_TOOL_CALL_OUTPUT) {\n",
      },
    ],
  },

  // Standalone non-streaming Response conversion: master keys custom tools off
  // translator metadata (`customToolNames`). Fork also recognises apply_patch
  // directly so a Codex custom call round-trips when metadata was lost.
  {
    file: "open-sse/handlers/chatCore/nonStreamingHandler.js",
    edits: [
      {
        find: 'import { ROLE, RESPONSES_ITEM } from "../../translator/schema/index.js";\n',
        mode: "after",
        insert: 'import { isCustomTool } from "../../diepxuan/codex/customToolBridge.js";\n',
      },
      {
        find: "    const custom = customToolNames?.has(fn.name);\n",
        mode: "replace",
        insert: "    const custom = customToolNames?.has(fn.name) || isCustomTool({ name: fn.name });\n",
      },
    ],
  },
  {
    file: "open-sse/handlers/chatCore/sseToJsonHandler.js",
    edits: [
      {
        find: 'import { ROLE, RESPONSES_ITEM } from "../../translator/schema/index.js";\n',
        mode: "after",
        insert: 'import { isCustomTool } from "../../diepxuan/codex/customToolBridge.js";\n',
      },
      {
        find: "    const custom = customToolNames?.has(fn.name);\n",
        mode: "replace",
        insert: "    const custom = customToolNames?.has(fn.name) || isCustomTool({ name: fn.name });\n",
      },
    ],
  },

  // Response side: master keys custom tools off state.customToolNames. Fork also
  // recognises apply_patch directly so a Codex custom call round-trips even when
  // the declaration metadata was lost (e.g. state built from initState alone).
  {
    file: "open-sse/translator/response/openai-responses.js",
    edits: [
      {
        find: 'import { FORMATS } from "../formats.js";\n',
        mode: "after",
        insert: 'import { isCustomTool as isDiepXuanCustomTool } from "../../diepxuan/codex/customToolBridge.js";\n',
        optional: true,
      },
      {
        find: "function isCustomTool(state, name) {\n  return !!name && state.customToolNames?.has(name);\n}\n",
        mode: "replace",
        insert: [
          "function isCustomTool(state, name) {",
          "  if (name && state.customToolNames?.has(name)) return true;",
          "  return isDiepXuanCustomTool({ name });",
          "}",
          "",
        ].join("\n"),
      },
    ],
  },
];
