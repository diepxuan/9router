// DiepXuan fork — overlay hooks: request pipeline core.
//
// stream.js / chatCore.js / combo.js / sse handlers / models API.

export default [
  // ── stream.js: combo response-model override ──────────────────────────
  {
    file: "open-sse/utils/stream.js",
    edits: [
      {
        find: "    apiKey = null,\n    credentials = null\n  } = options;\n",
        mode: "replace",
        insert: [
          "    apiKey = null,",
          "    credentials = null,",
          "    responseModel = null  // diepxuan: override the model field (e.g. combo name)",
          "  } = options;",
          "",
        ].join("\n"),
      },
      {
        // passthrough: rewrite the model BEFORE any output branch builds its line
        find: "              let parsed = JSON.parse(trimmed.slice(5).trim());\n",
        mode: "after",
        insert: [
          "              // diepxuan: keep the client-requested model name (combo name) so",
          "              // Codex CLI does not leak upstream provider/model names.",
          "              if (responseModel && typeof parsed.model === \"string\" && parsed.model !== responseModel) {",
          "                parsed.model = responseModel;",
          "              }",
          "",
        ].join("\n"),
      },
      {
        find: "    const completed = translateResponse(targetFormat, sourceFormat, null, state);\n",
        mode: "after",
        insert: "    overrideModelInTranslations(completed, responseModel);\n",
      },
      {
        find: "        // Translate: targetFormat -> openai -> sourceFormat\n        const translated = translateResponse(targetFormat, sourceFormat, parsed, state);\n",
        mode: "after",
        insert: [
          "        overrideModelInTranslations(translated, responseModel);",
          "        overrideModelInTranslations(translated?._openaiIntermediate, responseModel);",
          "        if (responseModel && state?.model !== responseModel) state.model = responseModel;",
          "",
        ].join("\n"),
      },
      {
        find: "            if (extracted) state.usage = mergeUsage(state.usage, extracted);\n\n            const translated = translateResponse(targetFormat, sourceFormat, parsed, state);\n",
        mode: "after",
        insert: [
          "            overrideModelInTranslations(translated, responseModel);",
          "            overrideModelInTranslations(translated?._openaiIntermediate, responseModel);",
          "            if (responseModel && state?.model !== responseModel) state.model = responseModel;",
          "",
        ].join("\n"),
      },
      {
        find: "        const flushed = translateResponse(targetFormat, sourceFormat, null, state);\n",
        mode: "after",
        insert: [
          "        overrideModelInTranslations(flushed, responseModel);",
          "        overrideModelInTranslations(flushed?._openaiIntermediate, responseModel);",
          "        if (responseModel && state?.model !== responseModel) state.model = responseModel;",
          "",
        ].join("\n"),
      },
      {
        find: "export function createSSETransformStreamWithLogger(",
        mode: "before",
        insert: [
          "/**",
          " * diepxuan: override the model field in translated SSE items at all nesting",
          " * levels (top-level model, response.model, message.model).",
          " */",
          "function overrideModelInTranslations(items, responseModel) {",
          "  if (!responseModel || !items?.length) return;",
          "  for (const item of items) {",
          "    if (!item) continue;",
          "    if (typeof item.model === \"string\" && item.model !== responseModel) item.model = responseModel;",
          "    if (item.response && typeof item.response.model === \"string\" && item.response.model !== responseModel) item.response.model = responseModel;",
          "    if (item.message && typeof item.message.model === \"string\" && item.message.model !== responseModel) item.message.model = responseModel;",
          "  }",
          "}",
          "",
        ].join("\n"),
      },
      {
        find: "export function createSSETransformStreamWithLogger(targetFormat, sourceFormat, provider = null, reqLogger = null, toolNameMap = null, model = null, connectionId = null, body = null, onStreamComplete = null, apiKey = null, customToolNames = null, credentials = null, onTerminal = null) {",
        mode: "replace",
        insert: "export function createSSETransformStreamWithLogger(targetFormat, sourceFormat, provider = null, reqLogger = null, toolNameMap = null, model = null, connectionId = null, body = null, onStreamComplete = null, apiKey = null, customToolNames = null, credentials = null, onTerminal = null, responseModel = null) {",
      },
      {
        find: "    onTerminal,\n    apiKey,\n    credentials\n  });\n}\n\nexport function createPassthroughStreamWithLogger(",
        mode: "replace",
        insert: [
          "    onTerminal,",
          "    apiKey,",
          "    credentials,",
          "    responseModel",
          "  });",
          "}",
          "",
          "export function createPassthroughStreamWithLogger(",
        ].join("\n"),
      },
      {
        find: "export function createPassthroughStreamWithLogger(provider = null, reqLogger = null, model = null, connectionId = null, body = null, onStreamComplete = null, apiKey = null, toolNameMap = null, onTerminal = null) {",
        mode: "replace",
        insert: "export function createPassthroughStreamWithLogger(provider = null, reqLogger = null, model = null, connectionId = null, body = null, onStreamComplete = null, apiKey = null, toolNameMap = null, onTerminal = null, responseModel = null) {",
      },
      {
        find: "    toolNameMap,\n    model,\n    connectionId,\n    body,\n    onStreamComplete,\n    onTerminal,\n    apiKey\n  });\n}\n",
        mode: "replace",
        insert: [
          "    toolNameMap,",
          "    model,",
          "    connectionId,",
          "    body,",
          "    onStreamComplete,",
          "    onTerminal,",
          "    apiKey,",
          "    responseModel",
          "  });",
          "}",
          "",
        ].join("\n"),
      },
    ],
  },

  // ── streamingHandler: hand responseModel to the stream transform ──────
  {
    file: "open-sse/handlers/chatCore/streamingHandler.js",
    edits: [
      {
        find: "function buildTransformStream({ provider, sourceFormat, targetFormat, userAgent, reqLogger, toolNameMap, customToolNames, model, connectionId, body, onStreamComplete, onTerminal, apiKey, credentials }) {",
        mode: "replace",
        insert: "function buildTransformStream({ provider, sourceFormat, targetFormat, userAgent, reqLogger, toolNameMap, customToolNames, model, connectionId, body, onStreamComplete, onTerminal, apiKey, credentials, responseModel }) {",
      },
      {
        find: "    return createSSETransformStreamWithLogger(FORMATS.OPENAI_RESPONSES, codexTarget, provider, reqLogger, toolNameMap, model, connectionId, body, onStreamComplete, apiKey, customToolNames, credentials, onTerminal);",
        mode: "replace",
        insert: "    return createSSETransformStreamWithLogger(FORMATS.OPENAI_RESPONSES, codexTarget, provider, reqLogger, toolNameMap, model, connectionId, body, onStreamComplete, apiKey, customToolNames, credentials, onTerminal, responseModel);",
      },
      {
        find: "    return createSSETransformStreamWithLogger(targetFormat, sourceFormat, provider, reqLogger, toolNameMap, model, connectionId, body, onStreamComplete, apiKey, customToolNames, credentials, onTerminal);",
        mode: "replace",
        insert: "    return createSSETransformStreamWithLogger(targetFormat, sourceFormat, provider, reqLogger, toolNameMap, model, connectionId, body, onStreamComplete, apiKey, customToolNames, credentials, onTerminal, responseModel);",
      },
      {
        find: "  return createPassthroughStreamWithLogger(provider, reqLogger, model, connectionId, body, onStreamComplete, apiKey, toolNameMap, onTerminal);",
        mode: "replace",
        insert: "  return createPassthroughStreamWithLogger(provider, reqLogger, model, connectionId, body, onStreamComplete, apiKey, toolNameMap, onTerminal, responseModel);",
      },
      {
        find: "export async function handleStreamingResponse({ providerResponse, provider, model, sourceFormat, targetFormat, userAgent, body, stream, translatedBody, finalBody, requestStartTime, connectionId, apiKey, clientRawRequest, onRequestSuccess, reqLogger, toolNameMap, customToolNames, streamController, onStreamComplete, onTerminal, streamDetailId, pxpipe, reqTag, log, credentials }) {",
        mode: "replace",
        insert: "export async function handleStreamingResponse({ providerResponse, provider, model, sourceFormat, targetFormat, userAgent, body, stream, translatedBody, finalBody, requestStartTime, connectionId, apiKey, clientRawRequest, onRequestSuccess, reqLogger, toolNameMap, customToolNames, streamController, onStreamComplete, onTerminal, streamDetailId, pxpipe, reqTag, log, credentials, responseModel }) {",
      },
      {
        find: "  const transformStream = buildTransformStream({ provider, sourceFormat, targetFormat, userAgent, reqLogger, toolNameMap, customToolNames, model, connectionId, body, onStreamComplete, onTerminal, apiKey, credentials });",
        mode: "replace",
        insert: "  const transformStream = buildTransformStream({ provider, sourceFormat, targetFormat, userAgent, reqLogger, toolNameMap, customToolNames, model, connectionId, body, onStreamComplete, onTerminal, apiKey, credentials, responseModel });",
      },
    ],
  },

  // ── chatCore: response model override + raw upstream error detail ─────
  {
    file: "open-sse/handlers/chatCore.js",
    edits: [
      {
        find: 'import { resolveSessionId } from "../utils/sessionManager.js";\n',
        mode: "after",
        insert: 'import { captureOriginalRequestedModel, wrapResponseBodyWithModelOverride, wrapNonStreamingResponseWithModelOverride } from "../diepxuan/transformers/responseModelOverride.js";\n',
      },
      {
        find: "  // Provider returned error\n  if (!providerResponse.ok) {\n",
        mode: "before",
        insert: [
          "  // diepxuan: capture the combo name the client originally requested so we can",
          "  // restore it on the response (Codex CLI leaks the upstream model name via its",
          "  // `modelname[>` delimiter otherwise).",
          "  const originalClientModel = captureOriginalRequestedModel(clientRawRequest, body);",
          "",
        ].join("\n"),
      },
      {
        find: "    const { statusCode, message, resetsAtMs } = await parseUpstreamError(providerResponse, executor)\n      .finally(() => pending?.finish(true));\n",
        mode: "replace",
        insert: [
          "    // diepxuan: capture raw upstream body + structured error fields so root-cause",
          "    // analysis does not lose info (type/code/etc.) that `message` strips.",
          "    const {",
          "      statusCode,",
          "      message,",
          "      resetsAtMs,",
          "      body: upstreamBody,",
          "      errorBody: upstreamErrorBody,",
          "    } = await parseUpstreamError(providerResponse, executor)",
          "      .finally(() => pending?.finish(true));",
          "    const messageCount = Array.isArray(translatedBody?.messages)",
          "      ? translatedBody.messages.length",
          "      : Array.isArray(body?.messages)",
          "        ? body.messages.length",
          "        : Array.isArray(body?.input)",
          "          ? body.input.length",
          "          : 0;",
          "    const errorType = upstreamErrorBody && typeof upstreamErrorBody === \"object\"",
          "      ? upstreamErrorBody.error?.type || upstreamErrorBody.type || undefined : undefined;",
          "    const errorCode = upstreamErrorBody && typeof upstreamErrorBody === \"object\"",
          "      ? upstreamErrorBody.error?.code ?? upstreamErrorBody.code ?? undefined : undefined;",
          "",
        ].join("\n"),
      },
      {
        find: "      response: { error: message, status: statusCode, thinking: null },\n      pxpipe: pxpipeSummary,\n      status: \"error\"\n    })).catch(() => { });\n",
        mode: "replace",
        insert: [
          "      response: {",
          "        error: message, status: statusCode, thinking: null,",
          "        errorType, errorCode, errorBody: upstreamErrorBody, body: upstreamBody,",
          "      },",
          "      pxpipe: pxpipeSummary,",
          "      status: \"error\"",
          "    }), { messageCount }).catch(() => { });",
          "",
        ].join("\n"),
      },
      {
        find: "  if (!stream) {\n    const result = await handleNonStreamingResponse({ ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, reqLogger, toolNameMap, customToolNames, trackDone, appendLog });\n    streamController.handleComplete();\n    return result;\n  }\n",
        mode: "replace",
        insert: [
          "  if (!stream) {",
          "    const result = await handleNonStreamingResponse({ ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, reqLogger, toolNameMap, customToolNames, trackDone, appendLog });",
          "    streamController.handleComplete();",
          "    return { ...result, response: wrapNonStreamingResponseWithModelOverride(result.response, originalClientModel) };",
          "  }",
          "",
        ].join("\n"),
      },
      {
        find: "    return await handleStreamingResponse({\n      ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, userAgent,\n      reqLogger, toolNameMap, customToolNames, streamController, streamDetailId, credentials,\n      onStreamComplete, onTerminal: trackDone,\n    });\n",
        mode: "replace",
        insert: [
          "    const streamResult = await handleStreamingResponse({",
          "      ...sharedCtx, providerResponse, sourceFormat, targetFormat: providerResponseFormat, userAgent,",
          "      reqLogger, toolNameMap, customToolNames, streamController, streamDetailId, credentials,",
          "      onStreamComplete, onTerminal: trackDone, responseModel: originalClientModel,",
          "    });",
          "    return { ...streamResult, response: wrapResponseBodyWithModelOverride(streamResult.response, originalClientModel) };",
          "",
        ].join("\n"),
      },
    ],
  },

  // ── combo.js: fail-skip tracker + context-length guard ────────────────
  {
    file: "open-sse/services/combo.js",
    edits: [
      {
        find: 'import { parseModel } from "./model.js";\n',
        mode: "after",
        insert: 'import { afterComboModelAttempt, beforeComboModelAttempt } from "../diepxuan/comboHooks.js";\n',
      },
      {
        find: "    const modelStr = rotatedModels[i];\n    log.info(\"COMBO\", `Trying model ${i + 1}/${rotatedModels.length}: ${modelStr}`);\n\n    try {\n",
        mode: "replace",
        insert: [
          "    const modelStr = rotatedModels[i];",
          "    log.info(\"COMBO\", `Trying model ${i + 1}/${rotatedModels.length}: ${modelStr}`);",
          "",
          "    // diepxuan: skip models that already failed repeatedly in this combo, or",
          "    // whose context window cannot fit the request body.",
          "    if ((await beforeComboModelAttempt({ modelStr, comboName, log, body })).skip) {",
          "      continue;",
          "    }",
          "",
          "    try {",
          "",
        ].join("\n"),
      },
      {
        // record outcome for every attempt that returned a Response
        find: "      const result = await handleSingleModel(body, modelStr);\n",
        mode: "after",
        insert: "      afterComboModelAttempt({ modelStr, comboName, ok: !!result?.ok });\n",
      },
      {
        find: "      lastError = error.message || String(error);\n      if (!lastStatus) lastStatus = 500;\n      log.warn(\"COMBO\", `Model ${modelStr} threw error, trying next`, { error: lastError });\n",
        mode: "replace",
        insert: [
          "      afterComboModelAttempt({ modelStr, comboName, ok: false });",
          "      lastError = error.message || String(error);",
          "      if (!lastStatus) lastStatus = 500;",
          "      log.warn(\"COMBO\", `Model ${modelStr} threw error, trying next`, { error: lastError });",
          "",
        ].join("\n"),
      },
      {
        // fork: combo must NOT sleep for transient cooldowns — the account/model
        // layer owns cooldown state; sleeping just delays the next candidate.
        find: "      // For transient errors (503/502/504), wait for cooldown before falling through\n      // so a briefly-overloaded provider gets a chance to recover rather than being\n      // skipped immediately (fixes: combo falls through on transient 503)\n      if (cooldownMs && cooldownMs > 0 && cooldownMs <= 5000 &&\n          (result.status === 503 || result.status === 502 || result.status === 504)) {\n        log.info(\"COMBO\", `Model ${modelStr} transient ${result.status}, waiting ${cooldownMs}ms before next`);\n        await new Promise(r => setTimeout(r, cooldownMs));\n      }\n",
        mode: "replace",
        insert: "      // diepxuan: fall back to the next combo model immediately; the account/model\n      // layer owns cooldown state, and sleeping here only adds latency.\n",
      },
    ],
  },

  // ── sse/chat: default-combo fallback for unresolvable models ──────────
  {
    file: "src/sse/handlers/chat.js",
    edits: [
      {
        find: 'import { handleChatCore } from "open-sse/handlers/chatCore.js";\n',
        mode: "after",
        insert: 'import { resolveDefaultComboFallback } from "@/diepxuan/lib/defaultCombo.js";\n',
      },
      {
        // modelStr must be reassignable so the fallback can rewrite it once
        find: "  const { model: modelStr, contextMarker } = compactModel\n    ? stripModelContextMarker(compactModel)\n    : { model: originalModel, contextMarker: originalMarker };\n",
        mode: "replace",
        insert: "  let { model: modelStr, contextMarker } = compactModel\n    ? stripModelContextMarker(compactModel)\n    : { model: originalModel, contextMarker: originalMarker };\n",
      },
      {
        find: "  const bypassResponse = handleBypassRequest(body, modelStr, userAgent, !!settings.ccFilterNaming);\n  if (bypassResponse) return bypassResponse.response || bypassResponse;\n",
        mode: "replace",
        insert: [
          "  const bypassResponse = handleBypassRequest(body, modelStr, userAgent, !!settings.ccFilterNaming);",
          "  if (bypassResponse) return bypassResponse.response || bypassResponse;",
          "",
          "  // DiepXuan: an unresolvable chat model falls back to the `default` combo.",
          "  const resolvedModel = await resolveDefaultComboFallback(modelStr);",
          "  if (resolvedModel.fallback && resolvedModel.modelStr !== modelStr) {",
          '    log.warn("CHAT", `Invalid model format, using default combo`, { model: modelStr });',
          "  }",
          "  modelStr = resolvedModel.modelStr;",
          "",
        ].join("\n"),
      },
    ],
  },

  // ── sse/fetch: webFetch combo fallback + default combo ────────────────
  {
    file: "src/sse/handlers/fetch.js",
    edits: [
      {
        find: 'import { assertPublicUrlResolved } from "@/shared/utils/ssrfGuard.js";\n',
        mode: "after",
        insert: [
          'import { handleDiepXuanWebComboFallback } from "@/diepxuan/sse/webComboFallback.js";',
          'import { ensureDefaultCombo } from "@/diepxuan/lib/defaultCombo.js";',
          "",
        ].join("\n"),
      },
      {
        find: "  if (!providerInput || typeof providerInput !== \"string\") {\n    log.warn(\"FETCH\", \"Missing provider/model\");\n    return errorResponse(HTTP_STATUS.BAD_REQUEST, \"Missing required field: provider (or model)\");\n  }\n",
        mode: "replace",
        insert: "  await ensureDefaultCombo();\n\n",
      },
      {
        find: "  // Combo expansion: providerInput may be a combo name → run fallback/round-robin across providers\n  const combos = await getCombos();\n  const comboModels = getComboModelsFromData(providerInput, combos);\n",
        mode: "replace",
        insert: [
          "  // Combo expansion: providerInput may be a combo name → run fallback/round-robin across providers",
          "  const combos = await getCombos();",
          "  const providerId = providerInput && typeof providerInput === \"string\" ? resolveProviderId(providerInput) : null;",
          "  const resolvedProvider = providerId ? AI_PROVIDERS[providerId] : null;",
          "  const comboModels = getComboModelsFromData(providerInput, combos);",
          "",
        ].join("\n"),
      },
      {
        find: "  const keyAccessDenied = await enforceKeyAccessProvider(await getKeyAccessContext(request), providerInput, comboModels);\n  if (keyAccessDenied) return keyAccessDenied;\n  if (comboModels) {\n",
        mode: "replace",
        insert: [
          "  const keyAccessDenied = await enforceKeyAccessProvider(await getKeyAccessContext(request), providerInput, comboModels);",
          "  if (keyAccessDenied) return keyAccessDenied;",
          "",
          "  // diepxuan: unknown/missing provider falls back to the first webFetch combo",
          "  const customComboResponse = await handleDiepXuanWebComboFallback({",
          "    body,",
          "    providerInput,",
          "    combos,",
          "    kind: \"webFetch\",",
          "    resolvedProvider,",
          "    settings,",
          "    handleComboChat,",
          "    handleSingleModel: (b, m) => handleSingleProviderFetch(b, m, request, apiKey, settings),",
          "    log,",
          "    logScope: \"FETCH\",",
          "  });",
          "  if (customComboResponse) return customComboResponse;",
          "",
          "  if (!providerInput || typeof providerInput !== \"string\") {",
          "    log.warn(\"FETCH\", \"No provider/model specified and no webFetch combo available\");",
          "    return errorResponse(HTTP_STATUS.BAD_REQUEST, \"No provider/model specified and no webFetch combo available\");",
          "  }",
          "",
          "  if (comboModels) {",
          "",
        ].join("\n"),
      },
    ],
  },

  // ── sse/search: webSearch combo fallback + default combo ──────────────
  {
    file: "src/sse/handlers/search.js",
    edits: [
      {
        find: 'import { handleComboChat, getComboModelsFromData } from "open-sse/services/combo.js";\n',
        mode: "after",
        insert: [
          'import { handleDiepXuanWebComboFallback } from "@/diepxuan/sse/webComboFallback.js";',
          'import { ensureDefaultCombo } from "@/diepxuan/lib/defaultCombo.js";',
          "",
        ].join("\n"),
      },
      {
        find: "  if (!providerInput || typeof providerInput !== \"string\") {\n    log.warn(\"SEARCH\", \"Missing provider/model\");\n    return errorResponse(HTTP_STATUS.BAD_REQUEST, \"Missing required field: provider (or model)\");\n  }\n",
        mode: "replace",
        insert: "  await ensureDefaultCombo();\n\n",
      },
      {
        find: "  // Combo expansion: providerInput may be a combo name → run fallback/round-robin across providers\n  const combos = await getCombos();\n  const comboModels = getComboModelsFromData(providerInput, combos);\n",
        mode: "replace",
        insert: [
          "  // Combo expansion: providerInput may be a combo name → run fallback/round-robin across providers",
          "  const combos = await getCombos();",
          "  const providerId = providerInput && typeof providerInput === \"string\" ? resolveProviderId(providerInput) : null;",
          "  const resolvedProvider = providerId ? AI_PROVIDERS[providerId] : null;",
          "  const comboModels = getComboModelsFromData(providerInput, combos);",
          "",
        ].join("\n"),
      },
      {
        find: "  const keyAccessDenied = await enforceKeyAccessProvider(await getKeyAccessContext(request), providerInput, comboModels);\n  if (keyAccessDenied) return keyAccessDenied;\n  if (comboModels) {\n",
        mode: "replace",
        insert: [
          "  const keyAccessDenied = await enforceKeyAccessProvider(await getKeyAccessContext(request), providerInput, comboModels);",
          "  if (keyAccessDenied) return keyAccessDenied;",
          "",
          "  // diepxuan: unknown/missing provider falls back to the first webSearch combo",
          "  const customComboResponse = await handleDiepXuanWebComboFallback({",
          "    body,",
          "    providerInput,",
          "    combos,",
          "    kind: \"webSearch\",",
          "    resolvedProvider,",
          "    settings,",
          "    handleComboChat,",
          "    handleSingleModel: (b, m) => handleSingleProviderSearch(b, m, request, apiKey, settings),",
          "    log,",
          "    logScope: \"SEARCH\",",
          "  });",
          "  if (customComboResponse) return customComboResponse;",
          "",
          "  if (!providerInput || typeof providerInput !== \"string\") {",
          "    log.warn(\"SEARCH\", \"No provider/model specified and no webSearch combo available\");",
          "    return errorResponse(HTTP_STATUS.BAD_REQUEST, \"No provider/model specified and no webSearch combo available\");",
          "  }",
          "",
          "  if (comboModels) {",
          "",
        ].join("\n"),
      },
    ],
  },
];
