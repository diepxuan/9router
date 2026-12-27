// DiepXuan fork — register the fork-only `warp` proxy pool type.
export default [
  {
    "file": "src/lib/network/connectionProxy.js",
    "edits": [
      {
        "find": "import { getProxyPoolById } from \"@/models\";\n",
        "mode": "after",
        "insert": "import { getProxyUrl, getWarpEpoch, ensureStarted, setRegisterRelays } from \"open-sse/diepxuan/warp/index.js\";\n"
      },
      {
        "find": "        if (proxyPool.type === \"vercel\" || proxyPool.type === \"cloudflare\" || proxyPool.type === \"deno\" || proxyPool.type === \"netlify\") {\n",
        "mode": "before",
        "insert": "        // diepxuan: WARP userspace tunnel pool. The proxy URL is owned by the\n        // WARP engine (wgcf + wireproxy SOCKS5 on localhost), not the user; the\n        // stored proxyUrl is only a friendly placeholder. autoHop/maxHops decide\n        // whether the chat loop may rotate the egress on a 429.\n        if (proxyPool.type === \"warp\") {\n          // diepxuan: bring the userspace WARP tunnel up before the first\n          // request; a failed start is logged, the request then carries the\n          // upstream/proxy error and the next request retries the start.\n          try {\n            // Relay pools bootstrap WARP registration when Cloudflare rate-limits\n            // device creation from this host IP (error 1015).\n            try {\n              const { getProxyPools } = await import(\"@/models\");\n              const pools = await getProxyPools({ isActive: true });\n              const relayTypes = new Set([\"cloudflare\", \"vercel\", \"deno\", \"netlify\"]);\n              setRegisterRelays((pools || []).filter((p) => relayTypes.has(p.type) && p.proxyUrl).map((p) => p.proxyUrl));\n            } catch { /* ignore: env relay or direct registration still applies */ }\n            await ensureStarted();\n          } catch (error) {\n            console.log(`[WARP] tunnel not ready: ${String(error?.message || error)}`);\n          }\n          return {\n            source: \"warp\",\n            proxyPoolId,\n            proxyPool,\n            connectionProxyEnabled: true,\n            connectionProxyUrl: getProxyUrl(),\n            connectionNoProxy: noProxy,\n            strictProxy: true,\n            warpAutoHop: proxyPool.autoHop !== false,\n            warpMaxHops: Number(proxyPool.maxHops) > 0 ? Number(proxyPool.maxHops) : 12,\n            warpEpoch: getWarpEpoch(),\n          };\n        }\n\n"
      }
    ]
  },
  {
    "file": "src/sse/services/auth.js",
    "edits": [
      {
        "find": "      const resolvedProxy = await resolveConnectionProxyConfig({ proxyPoolId: pickedId || \"\" });\n      return {\n        id: \"noauth\",\n        connectionName: \"Public\",\n        isActive: true,\n        accessToken: \"public\",\n        providerSpecificData: {\n          connectionProxyEnabled: resolvedProxy.connectionProxyEnabled,\n          connectionProxyUrl: resolvedProxy.connectionProxyUrl,\n          connectionNoProxy: resolvedProxy.connectionNoProxy,\n          connectionProxyPoolId: resolvedProxy.proxyPoolId || null,\n          vercelRelayUrl: resolvedProxy.vercelRelayUrl || \"\",\n          strictProxy: resolvedProxy.strictProxy === true,\n        },\n      };\n",
        "mode": "replace",
        "insert": "      const resolvedProxy = await resolveConnectionProxyConfig({ proxyPoolId: pickedId || \"\" });\n      return {\n        id: \"noauth\",\n        connectionName: \"Public\",\n        isActive: true,\n        accessToken: \"public\",\n        providerSpecificData: {\n          connectionProxyEnabled: resolvedProxy.connectionProxyEnabled,\n          connectionProxyUrl: resolvedProxy.connectionProxyUrl,\n          connectionNoProxy: resolvedProxy.connectionNoProxy,\n          connectionProxyPoolId: resolvedProxy.proxyPoolId || null,\n          vercelRelayUrl: resolvedProxy.vercelRelayUrl || \"\",\n          strictProxy: resolvedProxy.strictProxy === true,\n          connectionProxyPoolType: resolvedProxy.proxyPool?.type || null,\n          warpAutoHop: resolvedProxy.warpAutoHop === true,\n          warpMaxHops: resolvedProxy.warpMaxHops || 0,\n          warpEpoch: resolvedProxy.warpEpoch || 0,\n        },\n      };\n"
      }
    ]
  },
  {
    "file": "src/sse/services/auth.js",
    "edits": [
      {
        "find": "      connectionName: connection.displayName || connection.name || connection.email || connection.id,\n      copilotToken: connection.providerSpecificData?.copilotToken,\n      providerSpecificData: {\n        ...(connection.providerSpecificData || {}),\n        connectionProxyEnabled: resolvedProxy.connectionProxyEnabled,\n        connectionProxyUrl: resolvedProxy.connectionProxyUrl,\n        connectionNoProxy: resolvedProxy.connectionNoProxy,\n        connectionProxyPoolId: resolvedProxy.proxyPoolId || null,\n        vercelRelayUrl: resolvedProxy.vercelRelayUrl || \"\",\n        strictProxy: resolvedProxy.strictProxy === true,\n      },\n",
        "mode": "replace",
        "insert": "      connectionName: connection.displayName || connection.name || connection.email || connection.id,\n      copilotToken: connection.providerSpecificData?.copilotToken,\n      providerSpecificData: {\n        ...(connection.providerSpecificData || {}),\n        connectionProxyEnabled: resolvedProxy.connectionProxyEnabled,\n        connectionProxyUrl: resolvedProxy.connectionProxyUrl,\n        connectionNoProxy: resolvedProxy.connectionNoProxy,\n        connectionProxyPoolId: resolvedProxy.proxyPoolId || null,\n        vercelRelayUrl: resolvedProxy.vercelRelayUrl || \"\",\n        strictProxy: resolvedProxy.strictProxy === true,\n        connectionProxyPoolType: resolvedProxy.proxyPool?.type || null,\n        warpAutoHop: resolvedProxy.warpAutoHop === true,\n        warpMaxHops: resolvedProxy.warpMaxHops || 0,\n        warpEpoch: resolvedProxy.warpEpoch || 0,\n      },\n"
      }
    ]
  },
  {
    "file": "src/app/api/proxy-pools/route.js",
    "edits": [
      {
        "find": "const VALID_PROXY_TYPES = [\"http\", \"vercel\", \"cloudflare\", \"deno\", \"netlify\"];\n",
        "mode": "replace",
        "insert": "const VALID_PROXY_TYPES = [\"http\", \"vercel\", \"cloudflare\", \"deno\", \"netlify\", \"warp\"];\n"
      },
      {
        "find": "  const type = VALID_PROXY_TYPES.includes(body?.type) ? body.type : \"http\";\n",
        "mode": "after",
        "insert": "  // diepxuan: a WARP pool's proxy URL is owned by the WARP engine (a local\n  // SOCKS5 tunnel); the UI may omit it and we store the engine URL.\n  const warpPool = type === \"warp\";\n  const warpAutoHop = warpPool ? body?.autoHop !== false : undefined;\n  const warpMaxHops = warpPool && Number(body?.maxHops) > 0 ? Number(body.maxHops) : undefined;\n"
      },
      {
        "find": "  if (!proxyUrl) {\n    return { error: \"Proxy URL is required\" };\n  }\n\n  return { name, proxyUrl, noProxy, isActive, strictProxy, type };\n",
        "mode": "replace",
        "insert": "  if (!proxyUrl && !warpPool) {\n    return { error: \"Proxy URL is required\" };\n  }\n\n  const resolvedProxyUrl = proxyUrl || \"socks5://127.0.0.1:42910\";\n  return {\n    name, proxyUrl: resolvedProxyUrl, noProxy, isActive, strictProxy, type,\n    ...(warpPool ? { autoHop: warpAutoHop, maxHops: warpMaxHops } : {}),\n  };\n"
      }
    ]
  },
  {
    "file": "src/app/api/proxy-pools/[id]/route.js",
    "edits": [
      {
        "find": "    const validTypes = [\"http\", \"vercel\", \"cloudflare\", \"deno\", \"netlify\"];\n    updates.type = validTypes.includes(body?.type) ? body.type : \"http\";\n  }\n\n  return { updates };\n",
        "mode": "replace",
        "insert": "    const validTypes = [\"http\", \"vercel\", \"cloudflare\", \"deno\", \"netlify\", \"warp\"];\n    updates.type = validTypes.includes(body?.type) ? body.type : \"http\";\n  }\n\n  // diepxuan: WARP pool knobs (autoHop/maxHops) are editable alongside the URL.\n  if (Object.prototype.hasOwnProperty.call(body, \"autoHop\")) {\n    updates.autoHop = body?.autoHop !== false;\n  }\n  if (Object.prototype.hasOwnProperty.call(body, \"maxHops\")) {\n    const n = Number(body?.maxHops);\n    if (Number.isFinite(n) && n > 0) updates.maxHops = n;\n  }\n\n  return { updates };\n"
      }
    ]
  },
  {
    "file": "src/app/api/proxy-pools/[id]/test/route.js",
    "edits": [
      {
        "find": "    const result = proxyPool.type === \"vercel\" || proxyPool.type === \"cloudflare\" || proxyPool.type === \"deno\" || proxyPool.type === \"netlify\"\n      ? await testVercelRelay(proxyPool.proxyUrl)\n      : await testProxyUrl({ proxyUrl: proxyPool.proxyUrl });\n",
        "mode": "replace",
        "insert": "    let result;\n    if (proxyPool.type === \"warp\") {\n      // diepxuan: a WARP pool owns its tunnel — bring it up and dial the SOCKS5 port.\n      const { testWarpPool } = await import(\"open-sse/diepxuan/warp/index.js\");\n      result = await testWarpPool();\n    } else {\n      result = proxyPool.type === \"vercel\" || proxyPool.type === \"cloudflare\" || proxyPool.type === \"deno\" || proxyPool.type === \"netlify\"\n        ? await testVercelRelay(proxyPool.proxyUrl)\n        : await testProxyUrl({ proxyUrl: proxyPool.proxyUrl });\n    }\n"
      }
    ]
  },
  {
    "file": "src/sse/handlers/chat.js",
    "edits": [
      {
        "find": "  let lastError = null;\n  let lastStatus = null;\n  let lastHeaders = null;\n",
        "mode": "after",
        "insert": "\n  // diepxuan: WARP egress hops already spent on this request (429 bypass).\n  let warpHopsUsed = 0;\n"
      },
      {
        "find": "    if (result.success) return result.response;",
        "mode": "replace",
        "insert": "    if (result.success) {\n      // diepxuan: a WARP-routed success clears the pool health/cooldown counters\n      // (closes the circuit) so hops resume once the free lane answers again.\n      if (credentials?.providerSpecificData?.connectionProxyPoolType === \"warp\") {\n        try {\n          const { noteWarpSuccess } = await import(\"open-sse/diepxuan/warp/index.js\");\n          noteWarpSuccess();\n        } catch { /* ignore */ }\n      }\n      return result.response;\n    }\n\n    // diepxuan: OpenCode Free meters its free lane per egress identity. A 429\n    // FreeUsageLimitError on a WARP pool rotates to a fresh WARP account (/64)\n    // and replays the same request instead of returning 429 to the client.\n    if (credentials?.providerSpecificData?.connectionProxyPoolType === \"warp\"\n        && Number(result.status) === 429) {\n      const { maybeHopRetry } = await import(\"open-sse/diepxuan/warp/index.js\");\n      const retry = await maybeHopRetry(credentials, result, warpHopsUsed, log);\n      if (retry) {\n        // \"hopped\" = a new identity was brought up; \"rotated\" = another request\n        // already rotated since this one was routed, so just replay on the new one.\n        if (retry === \"hopped\") warpHopsUsed += 1;\n        lastError = result.error;\n        lastStatus = result.status;\n        lastHeaders = upstreamResponseHeaders(result.response?.headers);\n        result.response?.body?.cancel?.().catch?.(() => { });\n        continue;\n      }\n    }"
      }
    ]
  },
  {
    "file": "src/app/(dashboard)/dashboard/proxy-pools/page.js",
    "edits": [
      {
        "find": "function normalizeFormData(data = {}) {\n  return {\n    name: data.name || \"\",\n    proxyUrl: data.proxyUrl || \"\",\n    noProxy: data.noProxy || \"\",\n    isActive: data.isActive !== false,\n    strictProxy: data.strictProxy === true,\n  };\n}\n",
        "mode": "replace",
        "insert": "function normalizeFormData(data = {}) {\n  return {\n    name: data.name || \"\",\n    proxyUrl: data.proxyUrl || \"\",\n    noProxy: data.noProxy || \"\",\n    isActive: data.isActive !== false,\n    strictProxy: data.strictProxy === true,\n    // diepxuan: fork-only `warp` type spins up a userspace WARP tunnel.\n    type: data.type === \"warp\" ? \"warp\" : \"http\",\n    autoHop: data.autoHop !== false,\n    maxHops: data.maxHops || 12,\n  };\n}\n"
      },
      {
        "find": "  const handleSave = async () => {\n    const payload = {\n      name: formData.name.trim(),\n      proxyUrl: formData.proxyUrl.trim(),\n      noProxy: formData.noProxy.trim(),\n      isActive: formData.isActive === true,\n      strictProxy: formData.strictProxy === true,\n    };\n\n    if (!payload.name || !payload.proxyUrl) return;\n",
        "mode": "replace",
        "insert": "  const handleSave = async () => {\n    const isWarp = formData.type === \"warp\";\n    const payload = {\n      name: formData.name.trim(),\n      proxyUrl: formData.proxyUrl.trim(),\n      noProxy: formData.noProxy.trim(),\n      isActive: formData.isActive === true,\n      strictProxy: formData.strictProxy === true,\n      ...(isWarp ? { type: \"warp\", autoHop: formData.autoHop !== false, maxHops: Number(formData.maxHops) > 0 ? Number(formData.maxHops) : 12 } : {}),\n    };\n\n    if (!payload.name || (!isWarp && !payload.proxyUrl)) return;\n"
      },
      {
        "find": "                    {pool.type === \"netlify\" && (\n                      <Badge variant=\"default\" size=\"sm\">netlify relay</Badge>\n                    )}\n",
        "mode": "replace",
        "insert": "                    {pool.type === \"netlify\" && (\n                      <Badge variant=\"default\" size=\"sm\">netlify relay</Badge>\n                    )}\n                    {pool.type === \"warp\" && (\n                      <Badge variant=\"default\" size=\"sm\">warp tunnel</Badge>\n                    )}\n"
      },
      {
        "find": "        <div className=\"flex flex-col gap-4\">\n          <Input\n            label=\"Name\"\n            value={formData.name}\n            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}\n            placeholder=\"Office Proxy\"\n          />\n          <Input\n            label=\"Proxy URL\"\n            value={formData.proxyUrl}\n            onChange={(e) => setFormData((prev) => ({ ...prev, proxyUrl: e.target.value }))}\n            placeholder=\"http://127.0.0.1:7897\"\n          />\n",
        "mode": "replace",
        "insert": "        <div className=\"flex flex-col gap-4\">\n          <div>\n            <label className=\"text-sm font-medium text-text-main mb-1 block\">Pool Type</label>\n            <select\n              value={formData.type}\n              onChange={(e) => setFormData((prev) => ({ ...prev, type: e.target.value }))}\n              className=\"w-full py-2.5 px-3.5 text-sm text-text-main lg-inset rounded-[14px]\"\n            >\n              <option value=\"http\">HTTP/SOCKS proxy</option>\n              <option value=\"warp\">WARP tunnel (Cloudflare /64, auto-hop on 429)</option>\n            </select>\n          </div>\n          <Input\n            label=\"Name\"\n            value={formData.name}\n            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}\n            placeholder=\"Office Proxy\"\n          />\n          <Input\n            label=\"Proxy URL\"\n            value={formData.proxyUrl}\n            onChange={(e) => setFormData((prev) => ({ ...prev, proxyUrl: e.target.value }))}\n            placeholder={formData.type === \"warp\" ? \"(managed by the WARP engine)\" : \"http://127.0.0.1:7897\"}\n            hint={formData.type === \"warp\" ? \"Leave empty: the tunnel is provisioned automatically via wgcf + wireproxy (SOCKS5 on localhost).\" : undefined}\n          />\n          {formData.type === \"warp\" && (\n            <>\n              <div className=\"flex flex-col gap-3 rounded-lg border border-border/50 p-3 sm:flex-row sm:items-center sm:justify-between\">\n                <div>\n                  <p className=\"font-medium text-sm\">Auto-hop on 429</p>\n                  <p className=\"text-xs text-text-muted\">Rotate to a fresh WARP /64 and replay the request when upstream rate-limits.</p>\n                </div>\n                <Toggle\n                  checked={formData.autoHop === true}\n                  onChange={() => setFormData((prev) => ({ ...prev, autoHop: !prev.autoHop }))}\n                  disabled={saving}\n                />\n              </div>\n              <Input\n                label=\"Max hops per request\"\n                value={String(formData.maxHops || 12)}\n                onChange={(e) => setFormData((prev) => ({ ...prev, maxHops: e.target.value.replace(/[^0-9]/g, \"\") }))}\n                placeholder=\"12\"\n              />\n            </>\n          )}\n"
      },
      {
        "find": "              disabled={!formData.name.trim() || !formData.proxyUrl.trim() || saving}\n",
        "mode": "replace",
        "insert": "              disabled={!formData.name.trim() || (formData.type !== \"warp\" && !formData.proxyUrl.trim()) || saving}\n"
      }
    ]
  },
  {
    "file": "open-sse/executors/opencode.js",
    "edits": [
      {
        "find": "  const connectionId = credentials?.connectionId || credentials?.id;\n  if (connectionId) return `opencode:conn:${String(connectionId).slice(0, 128)}`;\n",
        "mode": "replace",
        "insert": "  const connectionId = credentials?.connectionId || credentials?.id;\n  // diepxuan: include the WARP egress epoch so a request retried after a 429\n  // egress hop mints a fresh x-opencode-session instead of reusing the one the\n  // burnt identity was metered against.\n  if (connectionId) return `opencode:conn:${String(connectionId).slice(0, 128)}:w${Number(credentials?.providerSpecificData?.warpEpoch) || 0}`;\n"
      }
    ]
  },
  {
    "file": "open-sse/executors/opencode.js",
    "edits": [
      {
        "find": "  const hinted = incoming || normalizeSession(providerSessionId);\n  if (hinted) return translateSessionId(hinted, clientTool);\n",
        "mode": "replace",
        "insert": "  const hinted = incoming || normalizeSession(providerSessionId);\n  // diepxuan: a translated session is memoized per conversation, so key it by\n  // the WARP egress epoch too — after a 429 hop the retry starts a fresh one.\n  const warpSuffix = `:w${Number(credentials?.providerSpecificData?.warpEpoch) || 0}`;\n  if (hinted) return translateSessionId(hinted, `${clientTool}${warpSuffix}`);\n"
      }
    ]
  },
  {
    "file": "open-sse/executors/opencode.js",
    "edits": [
      {
        "find": "  const native = nativeSession(headers);\n  if (native) return native;\n",
        "mode": "replace",
        "insert": "  const native = nativeSession(headers);\n  // diepxuan: upstream meters the free lane per x-opencode-session affinity\n  // (issue #76178) and neither the OpenCode desktop nor the CLI re-mints after\n  // a 429, so a native session that was refused stays blocked forever. A\n  // session retired by the 429 handler below is replaced here instead, and a\n  // WARP egress hop (warpEpoch > 0) swaps the id for one metered against the\n  // fresh egress instead of replaying the burnt session on it.\n  if (native) {\n    const retired = retiredSessionId(native);\n    if (retired) return retired;\n    const epoch = Number(credentials?.providerSpecificData?.warpEpoch) || 0;\n    return epoch > 0 ? epochScopedNativeSession(native, epoch) : native;\n  }\n"
      },
      {
        "find": "function bodyHasSessionHints(body) {\n",
        "mode": "before",
        "insert": "// diepxuan: x-opencode-session ids retired after a 429, mapped to the fresh\n// session that replaces them. Keyed by the retired id; the mapping advances\n// when its own replacement is refused too. Bounded + TTL-expired like the\n// other session stores.\nconst retiredOpencodeSessions = new Map();\nconst MAX_RETIRED_SESSIONS = 1000;\n\nfunction retiredSessionId(sessionId) {\n  const entry = retiredOpencodeSessions.get(sessionId);\n  if (!entry) return null;\n  if (Date.now() - entry.lastUsed > MEMORY_CONFIG.sessionTtlMs) {\n    retiredOpencodeSessions.delete(sessionId);\n    return null;\n  }\n  entry.lastUsed = Date.now();\n  return entry.sessionId;\n}\n\nfunction retireOpencodeSession(sessionId) {\n  for (const entry of retiredOpencodeSessions.values()) {\n    if (entry.sessionId === sessionId) {\n      // The replacement was refused too: advance the mapping to a newer one.\n      entry.sessionId = generateSessionId();\n      entry.lastUsed = Date.now();\n      return entry.sessionId;\n    }\n  }\n  const existing = retiredOpencodeSessions.get(sessionId);\n  if (existing) {\n    existing.sessionId = generateSessionId();\n    existing.lastUsed = Date.now();\n    return existing.sessionId;\n  }\n  const entry = { sessionId: generateSessionId(), lastUsed: Date.now() };\n  if (retiredOpencodeSessions.size >= MAX_RETIRED_SESSIONS) {\n    retiredOpencodeSessions.delete(retiredOpencodeSessions.keys().next().value);\n  }\n  retiredOpencodeSessions.set(sessionId, entry);\n  return entry.sessionId;\n}\n\n// diepxuan: after a WARP egress hop the client-supplied native session was\n// metered against the burnt egress, so give the hop a session id of its own\n// (memoized per epoch) instead of replaying the burnt one on the fresh egress.\nconst nativeSessionEpochs = new Map();\nconst MAX_NATIVE_SESSION_EPOCHS = 1000;\n\nfunction epochScopedNativeSession(sessionId, epoch) {\n  const key = `${sessionId}:w${epoch}`;\n  const existing = nativeSessionEpochs.get(key);\n  if (existing) {\n    if (Date.now() - existing.lastUsed <= MEMORY_CONFIG.sessionTtlMs) {\n      existing.lastUsed = Date.now();\n      return existing.sessionId;\n    }\n    nativeSessionEpochs.delete(key);\n  }\n  const entry = { sessionId: generateSessionId(), lastUsed: Date.now() };\n  if (nativeSessionEpochs.size >= MAX_NATIVE_SESSION_EPOCHS) {\n    nativeSessionEpochs.delete(nativeSessionEpochs.keys().next().value);\n  }\n  nativeSessionEpochs.set(key, entry);\n  return entry.sessionId;\n}\n\n"
      },
      {
        "find": "    for (let attempt = 1; ; attempt++) {\n      const result = await run();\n",
        "mode": "replace",
        "insert": "    let sessionRetiredOn429 = false;\n    for (let attempt = 1; ; attempt++) {\n      const result = await run();\n"
      },
      {
        "find": "      if (rejection === \"session\") {\n        // A client-supplied native session is not ours to replace; this only\n        // drops ids we minted, so the next request starts on a fresh one.\n        if (forgetOpencodeSession(credentials[SESSION_FIELD])) {\n          args.log?.debug?.(\"SESSION\", `OpenCode ${result.response.status}: dropped cached session, next request re-mints`);\n        }\n        return result;\n      }\n",
        "mode": "replace",
        "insert": "      if (rejection === \"session\") {\n        // A client-supplied native session is not ours to replace; this only\n        // drops ids we minted, so the next request starts on a fresh one.\n        if (forgetOpencodeSession(credentials[SESSION_FIELD])) {\n          args.log?.debug?.(\"SESSION\", `OpenCode ${result.response.status}: dropped cached session, next request re-mints`);\n          return result;\n        }\n        // diepxuan: the OpenCode desktop/CLI does not mint a new session on a\n        // 429 (upstream #76178), so a refused native x-opencode-session stays\n        // blocked. Retire it (the mapping is reused by later requests that\n        // still carry the old id) and replay the same request on the fresh\n        // one once. A 403 is a tier gate, not a spent session; a credential\n        // without 9router routing metadata is a bare unit fixture.\n        if (\n          Number(result.response?.status) === 429\n          && credentials?.providerSpecificData\n          && nativeSession(credentials?.rawHeaders || {})\n        ) {\n          credentials[SESSION_FIELD] = retireOpencodeSession(nativeSession(credentials?.rawHeaders || {}) || credentials[SESSION_FIELD]);\n          if (sessionRetiredOn429) return result;\n          sessionRetiredOn429 = true;\n          args.log?.debug?.(\"SESSION\", \"OpenCode 429: minted a fresh x-opencode-session, replaying the request\");\n          result.response.body?.cancel?.().catch?.(() => {});\n          continue;\n        }\n        return result;\n      }\n"
      }
    ]
  },
  {
    "file": "src/lib/db/repos/proxyPoolsRepo.js",
    "edits": [
      {
        "find": "    strictProxy: data.strictProxy === true,\n    testStatus: data.testStatus || \"unknown\",\n",
        "mode": "replace",
        "insert": "    strictProxy: data.strictProxy === true,\n    ...(data.type === \"warp\" ? { autoHop: data.autoHop !== false, maxHops: Number(data.maxHops) > 0 ? Number(data.maxHops) : 12 } : {}),\n    testStatus: data.testStatus || \"unknown\",\n"
      }
    ]
  }
];
