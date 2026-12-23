// DiepXuan fork — overlay hooks: stream/chat pipeline quirks.
//
// Anchors are applied to a copy of the base ref; the repo itself stays clean.
// Every anchor must match exactly once or the build aborts (fail-loud).

export default [
  {
    "file": "open-sse/utils/stream.js",
    "edits": [
      {
        "find": "    apiKey = null,\n    credentials = null\n  } = options;\n",
        "mode": "replace",
        "insert": "    apiKey = null,\n    credentials = null,\n    responseModel = null  // diepxuan: override the model field (e.g. combo name)\n  } = options;\n"
      },
      {
        "find": "              let parsed = JSON.parse(trimmed.slice(5).trim());\n",
        "mode": "after",
        "insert": "              // diepxuan: keep the client-requested model name (combo name) so\n              // Codex CLI does not leak upstream provider/model names.\n              if (responseModel && typeof parsed.model === \"string\" && parsed.model !== responseModel) {\n                parsed.model = responseModel;\n              }\n"
      },
      {
        "find": "    const completed = translateResponse(targetFormat, sourceFormat, null, state);\n",
        "mode": "after",
        "insert": "    overrideModelInTranslations(completed, responseModel);\n"
      },
      {
        "find": "        // Translate: targetFormat -> openai -> sourceFormat\n        const translated = translateResponse(targetFormat, sourceFormat, parsed, state);\n",
        "mode": "after",
        "insert": "        overrideModelInTranslations(translated, responseModel);\n        overrideModelInTranslations(translated?._openaiIntermediate, responseModel);\n        if (responseModel && state?.model !== responseModel) state.model = responseModel;\n"
      },
      {
        "find": "            if (extracted) state.usage = mergeUsage(state.usage, extracted);\n\n            const translated = translateResponse(targetFormat, sourceFormat, parsed, state);\n",
        "mode": "after",
        "insert": "            overrideModelInTranslations(translated, responseModel);\n            overrideModelInTranslations(translated?._openaiIntermediate, responseModel);\n            if (responseModel && state?.model !== responseModel) state.model = responseModel;\n"
      },
      {
        "find": "        const flushed = translateResponse(targetFormat, sourceFormat, null, state);\n",
        "mode": "after",
        "insert": "        overrideModelInTranslations(flushed, responseModel);\n        overrideModelInTranslations(flushed?._openaiIntermediate, responseModel);\n        if (responseModel && state?.model !== responseModel) state.model = responseModel;\n"
      },
      {
        "find": "export function createSSETransformStreamWithLogger(",
        "mode": "before",
        "insert": "/**\n * diepxuan: override the model field in translated SSE items at all nesting\n * levels (top-level model, response.model, message.model).\n */\nfunction overrideModelInTranslations(items, responseModel) {\n  if (!responseModel || !items?.length) return;\n  for (const item of items) {\n    if (!item) continue;\n    if (typeof item.model === \"string\" && item.model !== responseModel) item.model = responseModel;\n    if (item.response && typeof item.response.model === \"string\" && item.response.model !== responseModel) item.response.model = responseModel;\n    if (item.message && typeof item.message.model === \"string\" && item.message.model !== responseModel) item.message.model = responseModel;\n  }\n}\n"
      },
      {
        "find": "export function createSSETransformStreamWithLogger(targetFormat, sourceFormat, provider = null, reqLogger = null, toolNameMap = null, model = null, connectionId = null, body = null, onStreamComplete = null, apiKey = null, customToolNames = null, credentials = null, onTerminal = null) {",
        "mode": "replace",
        "insert": "export function createSSETransformStreamWithLogger(targetFormat, sourceFormat, provider = null, reqLogger = null, toolNameMap = null, model = null, connectionId = null, body = null, onStreamComplete = null, apiKey = null, customToolNames = null, credentials = null, onTerminal = null, responseModel = null) {"
      },
      {
        "find": "    onTerminal,\n    apiKey,\n    credentials\n  });\n}\n\nexport function createPassthroughStreamWithLogger(",
        "mode": "replace",
        "insert": "    onTerminal,\n    apiKey,\n    credentials,\n    responseModel\n  });\n}\n\nexport function createPassthroughStreamWithLogger("
      },
      {
        "find": "export function createPassthroughStreamWithLogger(provider = null, reqLogger = null, model = null, connectionId = null, body = null, onStreamComplete = null, apiKey = null, toolNameMap = null, onTerminal = null) {",
        "mode": "replace",
        "insert": "export function createPassthroughStreamWithLogger(provider = null, reqLogger = null, model = null, connectionId = null, body = null, onStreamComplete = null, apiKey = null, toolNameMap = null, onTerminal = null, responseModel = null) {"
      },
      {
        "find": "    toolNameMap,\n    model,\n    connectionId,\n    body,\n    onStreamComplete,\n    onTerminal,\n    apiKey\n  });\n}\n",
        "mode": "replace",
        "insert": "    toolNameMap,\n    model,\n    connectionId,\n    body,\n    onStreamComplete,\n    onTerminal,\n    apiKey,\n    responseModel\n  });\n}\n"
      }
    ]
  },
  {
    "file": "open-sse/handlers/chatCore/streamingHandler.js",
    "edits": [
      {
        "find": "function buildTransformStream({ provider, sourceFormat, targetFormat, userAgent, reqLogger, toolNameMap, customToolNames, model, connectionId, body, onStreamComplete, onTerminal, apiKey, credentials }) {",
        "mode": "replace",
        "insert": "function buildTransformStream({ provider, sourceFormat, targetFormat, userAgent, reqLogger, toolNameMap, customToolNames, model, connectionId, body, onStreamComplete, onTerminal, apiKey, credentials, responseModel }) {"
      },
      {
        "find": "    return createSSETransformStreamWithLogger(FORMATS.OPENAI_RESPONSES, codexTarget, provider, reqLogger, toolNameMap, model, connectionId, body, onStreamComplete, apiKey, customToolNames, credentials, onTerminal);",
        "mode": "replace",
        "insert": "    return createSSETransformStreamWithLogger(FORMATS.OPENAI_RESPONSES, codexTarget, provider, reqLogger, toolNameMap, model, connectionId, body, onStreamComplete, apiKey, customToolNames, credentials, onTerminal, responseModel);"
      },
      {
        "find": "    return createSSETransformStreamWithLogger(targetFormat, sourceFormat, provider, reqLogger, toolNameMap, model, connectionId, body, onStreamComplete, apiKey, customToolNames, credentials, onTerminal);",
        "mode": "replace",
        "insert": "    return createSSETransformStreamWithLogger(targetFormat, sourceFormat, provider, reqLogger, toolNameMap, model, connectionId, body, onStreamComplete, apiKey, customToolNames, credentials, onTerminal, responseModel);"
      },
      {
        "find": "  return createPassthroughStreamWithLogger(provider, reqLogger, model, connectionId, body, onStreamComplete, apiKey, toolNameMap, onTerminal);",
        "mode": "replace",
        "insert": "  return createPassthroughStreamWithLogger(provider, reqLogger, model, connectionId, body, onStreamComplete, apiKey, toolNameMap, onTerminal, responseModel);"
      },
      {
        "find": "export async function handleStreamingResponse({ providerResponse, provider, model, sourceFormat, targetFormat, userAgent, body, stream, translatedBody, finalBody, requestStartTime, connectionId, apiKey, clientRawRequest, onRequestSuccess, reqLogger, toolNameMap, customToolNames, streamController, onStreamComplete, onTerminal, streamDetailId, pxpipe, reqTag, log, credentials }) {",
        "mode": "replace",
        "insert": "export async function handleStreamingResponse({ providerResponse, provider, model, sourceFormat, targetFormat, userAgent, body, stream, translatedBody, finalBody, requestStartTime, connectionId, apiKey, clientRawRequest, onRequestSuccess, reqLogger, toolNameMap, customToolNames, streamController, onStreamComplete, onTerminal, streamDetailId, pxpipe, reqTag, log, credentials, responseModel }) {"
      },
      {
        "find": "  const transformStream = buildTransformStream({ provider, sourceFormat, targetFormat, userAgent, reqLogger, toolNameMap, customToolNames, model, connectionId, body, onStreamComplete, onTerminal, apiKey, credentials });",
        "mode": "replace",
        "insert": "  const transformStream = buildTransformStream({ provider, sourceFormat, targetFormat, userAgent, reqLogger, toolNameMap, customToolNames, model, connectionId, body, onStreamComplete, onTerminal, apiKey, credentials, responseModel });"
      }
    ]
  },
  {
    "file": "open-sse/handlers/chatCore.js",
    "edits": [
      {
        "find": "import { resolveSessionId } from \"../utils/sessionManager.js\";\n",
        "mode": "after",
        "insert": "import { captureOriginalRequestedModel, wrapResponseBodyWithModelOverride, wrapNonStreamingResponseWithModelOverride } from \"../diepxuan/transformers/responseModelOverride.js\";\n"
      },
      {
        "find": "  // Provider returned error\n  if (!providerResponse.ok) {\n",
        "mode": "before",
        "insert": "  // diepxuan: capture the combo name the client originally requested so we can\n  // restore it on the response (Codex CLI leaks the upstream model name via its\n  // `modelname[>` delimiter otherwise).\n  const originalClientModel = captureOriginalRequestedModel(clientRawRequest, body);\n"
      },
      {
        "find": "    const { statusCode, message, resetsAtMs } = await parseUpstreamError(providerResponse, executor)\n      .finally(() => pending?.finish(true));\n",
        "mode": "replace",
        "insert": "    // diepxuan: capture raw upstream body + structured error fields so root-cause\n    // analysis does not lose info (type/code/etc.) that `message` strips.\n    const {\n      statusCode,\n      message,\n      resetsAtMs,\n      body: upstreamBody,\n      errorBody: upstreamErrorBody,\n    } = await parseUpstreamError(providerResponse, executor)\n      .finally(() => pending?.finish(true));\n    const messageCount = Array.isArray(translatedBody?.messages)\n      ? translatedBody.messages.length\n      : Array.isArray(body?.messages)\n        ? body.messages.length\n        : Array.isArray(body?.input)\n          ? body.input.length\n          : 0;\n    const errorType = upstreamErrorBody && typeof upstreamErrorBody === \"object\"\n      ? upstreamErrorBody.error?.type || upstreamErrorBody.type || undefined : undefined;\n    const errorCode = upstreamErrorBody && typeof upstreamErrorBody === \"object\"\n      ? upstreamErrorBody.error?.code ?? upstreamErrorBody.code ?? undefined : undefined;\n"
      },
      {
        "find": "      response: { error: message, status: statusCode, thinking: null },\n      pxpipe: pxpipeSummary,\n      status: \"error\"\n    })).catch(() => { });\n",
        "mode": "replace",
        "insert": "      response: {\n        error: message, status: statusCode, thinking: null,\n        errorType, errorCode, errorBody: upstreamErrorBody, body: upstreamBody,\n      },\n      pxpipe: pxpipeSummary,\n      status: \"error\"\n    }), { messageCount }).catch(() => { });\n"
      },
      {
        "find": "  if (!stream) {\n    const result = await handleNonStreamingResponse({ ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, reqLogger, toolNameMap, customToolNames, trackDone, appendLog });\n    streamController.handleComplete();\n    return result;\n  }\n",
        "mode": "replace",
        "insert": "  if (!stream) {\n    const result = await handleNonStreamingResponse({ ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, reqLogger, toolNameMap, customToolNames, trackDone, appendLog });\n    streamController.handleComplete();\n    return { ...result, response: wrapNonStreamingResponseWithModelOverride(result.response, originalClientModel) };\n  }\n"
      },
      {
        "find": "    return await handleStreamingResponse({\n      ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, userAgent,\n      reqLogger, toolNameMap, customToolNames, streamController, streamDetailId, credentials,\n      onStreamComplete, onTerminal: trackDone,\n    });\n",
        "mode": "replace",
        "insert": "    const streamResult = await handleStreamingResponse({\n      ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, userAgent,\n      reqLogger, toolNameMap, customToolNames, streamController, streamDetailId, credentials,\n      onStreamComplete, onTerminal: trackDone, responseModel: originalClientModel,\n    });\n    return { ...streamResult, response: wrapResponseBodyWithModelOverride(streamResult.response, originalClientModel) };\n"
      }
    ]
  },
  {
    "file": "open-sse/services/combo.js",
    "edits": [
      {
        "find": "      // For transient errors (503/502/504), wait for cooldown before falling through\n      // so a briefly-overloaded provider gets a chance to recover rather than being\n      // skipped immediately (fixes: combo falls through on transient 503)\n      if (cooldownMs && cooldownMs > 0 && cooldownMs <= 5000 &&\n          (result.status === 503 || result.status === 502 || result.status === 504)) {\n        log.info(\"COMBO\", `Model ${modelStr} transient ${result.status}, waiting ${cooldownMs}ms before next`);\n        await new Promise(r => setTimeout(r, cooldownMs));\n      }\n",
        "mode": "replace",
        "insert": "      // diepxuan: fall back to the next combo model immediately; the account/model\n      // layer owns cooldown state, and sleeping here only adds latency.\n"
      }
    ]
  },
  {
    "file": "src/sse/handlers/chat.js",
    "edits": [
      {
        "find": "import { handleChatCore } from \"open-sse/handlers/chatCore.js\";\n",
        "mode": "after",
        "insert": "import { ensureDefaultCombo, resolveDefaultComboFallback } from \"@/diepxuan/lib/defaultCombo.js\";\n"
      },
      {
        "find": "  const { model: modelStr, contextMarker } = compactModel\n    ? stripModelContextMarker(compactModel)\n    : { model: originalModel, contextMarker: originalMarker };\n",
        "mode": "replace",
        "insert": "  let { model: modelStr, contextMarker } = compactModel\n    ? stripModelContextMarker(compactModel)\n    : { model: originalModel, contextMarker: originalMarker };\n"
      },
      {
        "find": "  const bypassResponse = handleBypassRequest(body, modelStr, userAgent, !!settings.ccFilterNaming);\n  if (bypassResponse) return bypassResponse.response || bypassResponse;\n",
        "mode": "replace",
        "insert": "  const bypassResponse = handleBypassRequest(body, modelStr, userAgent, !!settings.ccFilterNaming);\n  if (bypassResponse) return bypassResponse.response || bypassResponse;\n\n  // DiepXuan: an unresolvable chat model falls back to the `default` combo.\n  const resolvedModel = await resolveDefaultComboFallback(modelStr);\n  if (resolvedModel.fallback && resolvedModel.modelStr !== modelStr) {\n    log.warn(\"CHAT\", `Invalid model format, using default combo`, { model: modelStr });\n    // Re-check key access for the rewritten target so a restricted key cannot\n    // be routed to a combo its allow-list does not name.\n    const fallbackDenied = await enforceKeyAccess(keyAccess, resolvedModel.modelStr);\n    if (fallbackDenied) return fallbackDenied;\n  }\n  modelStr = resolvedModel.modelStr;\n"
      },
      {
        "find": "  const keyAccessDenied = await enforceKeyAccess(keyAccess, originalModel);\n  if (keyAccessDenied) return keyAccessDenied;\n",
        "mode": "after",
        "insert": "\n  // DiepXuan: ensure the fork `default` combo exists on every LLM request.\n  await ensureDefaultCombo();\n"
      }
    ]
  },
  {
    "file": "src/sse/handlers/fetch.js",
    "edits": [
      {
        "find": "import { assertPublicUrlResolved } from \"@/shared/utils/ssrfGuard.js\";\n",
        "mode": "after",
        "insert": "import { ensureDefaultCombo } from \"@/diepxuan/lib/defaultCombo.js\";\n"
      },
      {
        "find": "  if (!providerInput || typeof providerInput !== \"string\") {\n    log.warn(\"FETCH\", \"Missing provider/model\");\n    return errorResponse(HTTP_STATUS.BAD_REQUEST, \"Missing required field: provider (or model)\");\n  }\n",
        "mode": "before",
        "insert": "  await ensureDefaultCombo();\n\n"
      }
    ]
  },
  {
    "file": "src/sse/handlers/search.js",
    "edits": [
      {
        "find": "import { handleComboChat, getComboModelsFromData } from \"open-sse/services/combo.js\";\n",
        "mode": "after",
        "insert": "import { ensureDefaultCombo } from \"@/diepxuan/lib/defaultCombo.js\";\n"
      },
      {
        "find": "  if (!providerInput || typeof providerInput !== \"string\") {\n    log.warn(\"SEARCH\", \"Missing provider/model\");\n    return errorResponse(HTTP_STATUS.BAD_REQUEST, \"Missing required field: provider (or model)\");\n  }\n",
        "mode": "before",
        "insert": "  await ensureDefaultCombo();\n\n"
      }
    ]
  }
];
