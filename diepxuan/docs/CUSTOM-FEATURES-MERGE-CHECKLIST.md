# Custom Features Merge Checklist

> Fork `diepxuan/9router` changelog duy nhất (thay cho `CHANGELOG.md`).
> Mục tiêu: biết fork custom gì, file nào cần giữ khi rebase upstream.

## Quy tắc

- Không sửa base file upstream trực tiếp; custom nằm trong fork layer (`diepxuan/overlay/**`, `diepxuan/hooks/*.mjs`).
- Sau rebase upstream: chạy `node diepxuan/scripts/check-custom-features.mjs`, PASS rồi mới push.
- Manifest máy đọc: `diepxuan/manifest.json` (schema 2 — feature → overlayFiles + documentedFiles).
- Trạng thái gốc: overlay trên nền upstream `v0.6.3` (`baseRef` trong manifest).

## Nhóm custom features

### 1. Provider registry & capabilities

| Feature | File chính |
|---|---|
| AIHubMix / ZenMux / LLMGateway / FreeAI / FPT AI Factory (fork-only, upstream chưa có) | `open-sse/diepxuan/registry/aihubmix.js`, `zenmux.js`, `llmgateway.js`, `freeai.js`, `fpt.js` |
| FreeAI capabilities (context window thật từ `/models`) | `open-sse/providers/capabilities.js` (`PROVIDER_CAPABILITIES["freeai"]`) |
| Agnes image models | `open-sse/diepxuan/registry/agnes.js`, `open-sse/handlers/imageProviders/index.js` |
| NVIDIA free catalog (refresh + remove EOL) | `open-sse/diepxuan/registry/nvidia.js` |
| MiniMax / MiniMax-CN stripBuiltinTools config | `open-sse/diepxuan/registry/minimax.js`, `minimax-cn.js` |

Các provider còn lại (gemini, groq, kilocode, openai, qoder, tokenrouter, …) đã về base upstream — không còn override trong fork layer.

### 2. Fork transformers & executors

| Feature | File chính |
|---|---|
| NVIDIA clean tool ids | `open-sse/diepxuan/nvidia/cleanToolIds.js`, `translator/index.js` |
| NVIDIA strip `text` / inject `max_tokens` | `open-sse/diepxuan/translator/paramSupportHooks.js`, `executors/default.js` |
| OpenAI Chat Completions param quirks | strip `text` + `reasoning_effort` (gpt-5.4*/5.5/5.6, gpt-4*) trong `paramSupportHooks.js` |
| TokenRouter param rules | clamp `reasoning_effort` (low/high/max), flatten assistant content, coalesce system messages trong `paramSupportHooks.js` |
| Codex builtin tool pruner (config-driven) | `transformers/stripBuiltinTools.js` + `registry/minimax*.js` |
| DiepxuanDefaultExecutor | `executors/default.js` |

### 3. Combo response model override

| Feature | File chính |
|---|---|
| Override `model` trả về client thành combo name (chống leak provider/model cho Codex CLI) | `transformers/responseModelOverride.js`, `chatCore.js`, `streamingHandler.js`, `utils/stream.js` |

### 4. Codex custom tool bridge (apply_patch qua provider chat)

| Feature | File chính |
|---|---|
| Detect Codex client, wrap/unwrap custom tool args | `open-sse/diepxuan/codex/customToolBridge.js` |
| Request bridge | `open-sse/translator/index.js`, `translator/formats/responsesApi.js` |
| Response bridge | `translator/response/openai-responses.js`, `handlers/chatCore/*` |
| Stream metadata | `open-sse/utils/stream.js`, `handlers/chatCore/streamingHandler.js` |
| Non-stream metadata | `handlers/chatCore/nonStreamingHandler.js`, `sseToJsonHandler.js` |

Smoke test: chạy Codex CLI qua một provider Chat, yêu cầu sửa file; console phải nhận `apply_patch` và không còn `aborted`.

### 5. Default combo

| Feature | File chính |
|---|---|
| Auto-ensure `default` = `["llmfree"]`, đứng đầu list, cấm xoá/đổi tên, model không resolve được fallback về `default` | `src/diepxuan/lib/defaultCombo.js`, `api/combos/*`, `api/v1/models`, `sse/handlers/{chat,fetch,search}.js`, `dashboard/combos/page.js` |
| Kiểm tra lại key-access sau khi rewrite sang `default` (restricted key không bị route ngoài allow-list) | `src/sse/handlers/chat.js` hook |

### 6. UI / Dashboard

| Feature | File chính |
|---|---|
| CLI tools current-origin baseUrl | `src/diepxuan/app/dashboard/cli-tools/baseUrl.js` + tool cards |
| Combo curl dynamic baseUrl | `dashboard/media-providers/combo/[id]/page.js` |
| DonateModal removal | `src/shared/components/Header.js` |
| Combo list A-Z + default pinned/không nút Delete/disable rename | `dashboard/combos/page.js` |
| i18n vi combos | `public/i18n/literals/vi.json` |
| Combo cascade: disable model → xoá khỏi mọi combo; đổi tên combo → fan-out reference | `api/models/disabled/route.js`, `api/combos/[id]/route.js`, `lib/db/repos/combosRepo.js` |

### 7. Infrastructure

| Feature | File chính |
|---|---|
| Feature flag `DIEPXUAN_ENABLED` / `DIEPXUAN_SAFE_MODE` | `src/diepxuan/shared/config/flags.js` |
| dev.sh + `dev.mjs` + unit `9router-dev.service` + rollback inject | `diepxuan/scripts/dev.sh`, `dev.mjs`, `inject.mjs` |
| next.config allowedDevOrigins (`localhost`, `9router.diepxuan.corp`, `9router.diepxuan.io.vn`, `10.0.0.101`) | `next.config.mjs` |
| Fork local-only paths trong `.gitignore` (`memory/`, `.openclaw/`, `scripts/sync.sh`) | `.gitignore` |
| CI/CD pipeline (check → inject → build app → build CLI → publish → restore) | `.github/workflows/build-and-deploy.yml` |
| Governance files | `diepxuan/governance/*.md` |

### 8. OpenCode 429 bypass — WARP egress hop

| Feature | File chính |
|---|---|
| WARP engine: native WARP device registration, wgcf profile + wireproxy SOCKS5, blue-green tunnel, hop/cooldown/health, chọn endpoint song song | `open-sse/diepxuan/warp/index.js` |
| Proxy pool type `warp` (autoHop, maxHops) + resolve egress + API `/api/warp/{status,hop}` | `src/lib/network/connectionProxy.js`, `src/app/api/proxy-pools/*`, `src/app/api/warp/*`, `dashboard/proxy-pools/page.js` |
| Retry-on-429 cùng request: `chat.js` loop gọi `maybeHopRetry`, session OpenCode keyed by egress epoch | `src/sse/handlers/chat.js`, `src/sse/services/auth.js`, `open-sse/executors/opencode.js` |
| Test | `tests/unit/warp-hop.test.mjs` |

Cơ chế: OpenCode Free tính quota theo egress identity (và theo `x-opencode-session` affinity — issue upstream #76178). Upstream trả 429 `FreeUsageLimitError` → pool `warp` đăng ký WARP device mới (đăng ký *qua* tunnel hiện tại vì Cloudflare chặn 1015 theo IP host), dựng wireproxy SOCKS5 ở cổng mới, chuyển active port (blue-green, cổng cũ giữ 60s cho request đang bay), tăng `warpEpoch` để OpenCode mint session mới, rồi replay đúng request đó. `maxHops` mặc định 12. Bootstrap đăng ký dùng relay pool đang có (`WARP_REGISTER_RELAY` hoặc Cloudflare/Vercel/Deno/Netlify pool).

Health/cooldown theo pool: đếm số identity WARP mới liên tiếp vẫn bị limit (`WARP_LIMIT_STREAK`, mặc định 6). Khi vượt ngưỡng, mở circuit và ngừng hop trong `WARP_COOLDOWN_MS` (mặc định 10 phút) để không đốt account vô hạn — vì cùng lúc đó chính CLI OpenCode chính thức cũng 429. Request WARP thành công gọi `noteWarpSuccess()` để reset streak/đóng circuit. Health hiển thị ở `GET /api/warp/status` (`health.*`).

## Kiểm tra sau rebase

```bash
node diepxuan/scripts/check-custom-features.mjs
node diepxuan/scripts/inject.mjs --json
npm run build
```

Cả ba PASS mới push.

## Unit tests fork layer

| File | Nội dung |
|---|---|
| `tests/unit/paramSupportHooks.test.mjs` | NVIDIA strip text / max_tokens, OpenAI quirk, TokenRouter clamp/flatten/coalesce |
| `tests/unit/responseModelOverride.test.js`, `passthroughModelOverride.test.js` | override model field (stream + non-stream) |
| `tests/unit/codex-custom-tools-bridge.test.js` | custom tool wrap/unwrap + apply_patch round-trip |
| `tests/unit/diepxuan-default-combo.test.js` | ensure default + fallback rewrite |
| `tests/unit/combo-immediate-fallback-node.test.mjs` | combo không sleep khi 503/502/504/timeout |
| `tests/unit/combos-remove-models.test.js` | disable model → xoá khỏi combos |
| `tests/unit/diepxuan-feature-flags.test.js` | `DIEPXUAN_ENABLED` / safe mode |
| `tests/unit/freeai-provider.test.mjs` | provider `freeai` (alias `fai`), 8 model free + context window, capabilities |
| `tests/unit/warp-hop.test.mjs` | parse profile WireGuard, build config wireproxy SOCKS5, `profileFromRegistration`, pinned sha256, quyết định hop (limit/epoch/maxHops), `sameBlock`, `reservePorts`, `shouldTripCircuit` + health/cooldown, `parseWireproxyProcesses` (orphan sweep), `canonicalEgressIdentity` /64, `nextFreeReset`, `burnedExpiresAt`, burn set, `rankWarpEndpoints`, `validWarpEndpoint`, pool mặc định, `cooldownForLevel` + level cap |
| `tests/unit/opencode-session-mint-on-429.test.js` | 429 session native: retire + replay 1 lần, mapping dùng cho request sau, 403 không replay, credential trần giữ hành vi upstream, session native xoay theo `warpEpoch` |

Chạy: `node --test tests/unit/<file>.mjs` hoặc `npx vitest run unit/<file>.test.js` trong `tests/`.

## Smoke test nhanh

- Proxy: `curl http://localhost:3000/api/health`
- Combo: mở `/dashboard/combos` — `default` đầu list, không nút Delete, không đổi được tên
- Gọi `/v1/chat/completions` với model không tồn tại → log `Invalid model format, using default combo`, chạy `default`
- `/v1/models`: `context_length` lấy từ base (capabilities) — không còn custom context-length layer
- `/api/models/context-lengths` → 404 (đã bỏ)
- FreeAI: `curl .../v1/chat/completions -d '{"model":"fai/auto/coding:free",...}'` → 200; `GET /api/providers` có card `FreeAI` (nhóm Free Tier); `/v1/models` có 8 model `fai/...` kèm `context_length` đúng (128k → 1048576)

## Lịch sử thay đổi

### 2026-12-24 — Thêm provider FreeAI (freeai.com) + 8 model free

- Registry fork layer: `open-sse/diepxuan/registry/freeai.js` — `id: freeai`, `alias: fai`, `uiAlias: fai`, `category: freeTier`, OpenAI-compatible, `passthroughModels: true`.
- 8 model free (verify live `GET https://www.freeai.com/api/v1/models` ngày 2026-12-24, mọi entry `free: true`): `auto/coding:free`, `auto/chat:free`, `auto/reasoning:free`, `cheaperinference/nemotron-3.5-lightning-free`, `cheaperinference/glyph-cluster`, `cheaperinference/beam-contributor`, `cheaperinference/flint-v1.1`, `cheaperinference/toolcall`.
- `open-sse/providers/capabilities.js`: `PROVIDER_CAPABILITIES["freeai"]` theo đúng `context_length` của endpoint (128000 / 256000 / 262144 / 1000000 / 1048576), reasoning cho `auto/reasoning:free` + `nemotron-3.5-lightning-free`.
- Wiring: `d4` append trong `providers/registry/index.js`, case test key `freeai` trong `testUtils.js`, snapshot golden-url-header thêm 2 entry `freeai`.
- Không khai báo `modelsFetcher`: endpoint `/models` yêu cầu auth (401 nếu thiếu token), proxy dashboard không gửi token.
- DB: chuyển connection của node `openai-compatible-chat-fcc8361f...` (prefix `fai`) sang provider built-in `freeai`, xoá node + 8 customModels cũ, giữ nguyên combo `llmfree` (`fai/auto/coding:free`). Backup: `~/.9router/db/freeai-node-migration-backup-2026-12-24.json`.
- Test: `tests/unit/freeai-provider.test.mjs` (3 test).
- Verify: checker PASS, isolated inject 38 hook entry / 26 overlay file, `node --test` 3/3, vitest golden 179/179 (7 fail là 7 fail sẵn có của base), smoke `fai/auto/chat:free` qua proxy.

### 2026-12-23 — Dọn các custom không dùng (PR #88)

Đã xoá khỏi fork layer: context-length system, combo fail-skip tracker, migration 002 drop rate-limit tables, web combo fallback, ModelFreeBadge + toàn bộ hook ModelRow, stripCodexModelMarkers, Codex subagent description, `.editorconfig`, sharedDb, route `/api/models/context-lengths` + test.

### 2026-12-23 — Dọn tiếp các custom trùng base/không dùng (PR #89)

- Xoá toàn bộ override registry trùng base upstream: `tokenrouter.js`, `qoder.js`, `gemini.js`, `kilocode.js`, `groq.js`, `openai.js` (+ `executors/groq.js`, `transformers/stripGroqIncompatible.js`, test gemini/openai fork registry, `public/providers/tokenrouter.png`, hook capabilities Groq). Các provider giờ lấy registry base.
- Xoá error observability (`error.js` 4 edit + `chatCore.js` 2 edit: `errorBody`, `errorType`, `errorCode`, `messageCount`, `body`) — không consumer nào đọc, và `saveRequestDetail` không nhận tham số thứ 2 nên `messageCount` chưa bao giờ được lưu.
- `hasFree: true` (metadata chết, không consumer) xoá khỏi `aihubmix.js`, `llmgateway.js`, `zenmux.js`.
- `allowedDevOrigins`: giữ `localhost`, `9router.diepxuan.corp`, `10.0.0.101`; bỏ `10.0.0.122`.
- Manifest viết lại: 8 feature (thêm `combo-extra`), 25 overlay file / 55 documentedFile, không claim trùng nhau, bỏ documentedFiles không có hook nào chạm (`agnes.png`, `openai-responses.js`).
- DB: DROP `model_context_info_diepxuan` (36 dòng rác từ context-length đã bỏ; backup `~/.9router/db/diepxuan-orphan-tables-2026-12-23.json`). Hai bảng rate-limit đã drop tay ở PR #88.
- Tài liệu: viết lại checklist (bỏ section đã xoá) + dọn `diepxuan/governance/MEMORY.md` các dòng stale.

### 2026-08-09 — Default LLM combo + unresolvable fallback

`src/diepxuan/lib/defaultCombo.js` + hook `api/combos/*`, `api/v1/models`, `sse/handlers/{chat,search,fetch}.js`, `dashboard/combos/page.js`. `default` = `["llmfree"]`, đứng đầu, cấm xoá/đổi tên, model không resolve được → `default`.

### 2026-08-15 — TokenRouter coalesce system messages

`paramSupportHooks.js`: gộp system/developer message thứ 2+ vào system đầu (tránh 400 `System message must be at the beginning` trên TokenRouter).

### 2026-08-07 — Cascade disable model → remove from combos

`combosRepo.js` thêm `removeModelsFromAllCombos` + `renameComboReferences`, wire vào `POST /api/models/disabled` và `PUT /api/combos/[id]`.

### 2026-12-22 — Kiến trúc overlay build-time

Toàn bộ custom nằm trong `diepxuan/overlay/**` (whole file) + `diepxuan/hooks/*.mjs` (anchor fail-loud). Base upstream giữ byte-identical (`.github/workflows/build-and-deploy.yml` là ngoại lệ duy nhất, thuộc CI).

### 2026-12-23 — Vòng đời service `9router-dev`

- `dev.sh`: bỏ quản lý `/etc/hosts`; unit sinh `ExecStopPost` khởi động lại `9router.service` chỉ khi stop thủ công (`systemctl list-jobs | grep "9router-dev.service stop running"`).
- `dev.mjs`: ghi state inject ra `tmpdir`, restore trước khi inject, exit 0 khi bị yêu cầu dừng.
- `inject.mjs`: rollback khi `--inplace` inject lỗi giữa chừng.
- Test thật: stop → prod active; start dev → prod inactive; crash `kill -9` → dev tự restart, prod không bật.

### 2026-12-23 — Hoàn tất xoá custom console-log (PR #85/#86)

Xoá 6 file UI/route console-log + 5 chỗ sót (hook, manifest, test tracker). Base vẫn dùng `ConsoleLogClient` của upstream.

### 2026-12-26 — Bypass 429 OpenCode Free bằng WARP egress hop

- Engine mới `open-sse/diepxuan/warp/index.js` (fork layer): đăng ký WARP device trực tiếp qua API Cloudflare (X25519 keypair tự sinh, `profileFromRegistration`), dựng `wireproxy` SOCKS5; không dùng `wgcf register` vì bị Cloudflare chặn 1015 theo IP host — hop đăng ký device *qua* tunnel SOCKS5 hiện tại, bootstrap qua relay pool hoặc `WARP_REGISTER_RELAY`.
- Blue-green tunnel: 6 slot cổng (mặc định 42910-42915), hop dựng tunnel mới trên cổng khác rồi đổi active port, cổng cũ giữ 60s cho request đang bay; race tối đa 3 endpoint song song (162.159.192.1:1701/4500, .2:1701, .1:2408, 195.1:1701, engage:2408) nên mỗi hop còn ~2.5s.
- Pool type `warp` (autoHop, maxHops mặc định 12) + API `/api/warp/status`, `/api/warp/hop`; `chat.js` retry-on-429 cùng request (`maybeHopRetry` → "hopped"/"rotated"), `open-sse/executors/opencode.js` key session theo `warpEpoch` để mint session mới sau hop; `resolveConnectionProxyConfig` trả `connectionProxyUrl` từ engine, strictProxy=true.
- Verify live: 5 request liên tiếp `oc/deepseek-v4.1-flash-free` qua router đều 200 (request cần tới 8 hop, các request sau 1-2s); `ensureStarted` ~9s, hop ~2.5-9s.
- Test: `tests/unit/warp-hop.test.mjs` (20 test lúc đó; 41 test hiện tại sau khi gộp test trùng).
- Health/cooldown theo pool: `shouldTripCircuit` mở circuit sau N identity mới liên tiếp vẫn 429 (`WARP_LIMIT_STREAK` mặc định 6, `WARP_COOLDOWN_MS` mặc định 10 phút); `noteWarpSuccess()` reset khi request WARP thành công; `GET /api/warp/status` trả `health.*`.
- Sửa 2026-12-26: `burnEgressIdentity` gọi `loadHealth()` trước `saveHealth()` — tránh ghi đè mất cooldown/outcomes đã persist khi cold start (nhánh "rotated" burn trước lần load đầu).
- Sửa 2026-12-26: reserve slot probe half-open trước khi hop (`reserveProbeSlot`/`releaseProbeSlot`) — hết race `4/3 probes` khi hai request 429 đồng thời.
- Sửa 2026-12-26: burn /64 ưu tiên `retry-after` của upstream (`parseRetryAfterMs`); `hop({checkCooldown})` + `queuedHopBlocked` chặn hop xếp hàng sau khi circuit đã mở (manual `POST /api/warp/hop` vẫn bypass).
- Bổ sung 2026-12-26 (học từ Tazmyan/LarpCode): pool endpoint WARP 15 địa chỉ + `WARP_ENDPOINTS` override + `rankWarpEndpoints` theo `endpointStats`; burn identity IPv6 /64 (`canonicalEgressIdentity`, `nextFreeReset` = UTC midnight+65 phút, lưu `health.json` `burned[]`); readiness proof qua Cloudflare trace (`warp=on` + `ip=`) trong `bringUpOnEndpoints`/`testWarpPool`; clamp `MAX_COOLDOWN_LEVEL`.
- Sửa 2026-12-26: cooldown 10 phút khoá cứng hop → half-open circuit: backoff mũ 60s→5 phút (`cooldownForLevel`) + `HALF_OPEN_PROBES` (mặc định 3) probe mỗi lần hết cooldown. Health thêm `cooldownLevel`, `probesUsed`, `probeBudget`.
- Sửa 2026-12-26: wireproxy mồ côi giữ cổng slot làm hop fail (`fresh tunnel exited before it could be activated`) → `sweepOrphanWireproxies` + `reclaimPort` + race loser `token.cancelled`; winner phải còn tracked.
- Sửa 2026-12-26: hook `noteWarpSuccess` bị inject sau `return` (code chết) → đổi anchor thành replace để chạy trước `if (result.success) return result.response;`; test unit cô lập `DATA_DIR` để không ghi đè `health.json` thật.
- Quan sát 2026-12-26: upstream siết free lane toàn cầu — chính CLI OpenCode v2.6.7, mọi model free (9/9), mọi egress (host NAT, 16 account WARP mới, WARP IPv4/IPv6, Tor, các máy LAN) đều 429; circuit breaker giữ cho router không đốt thêm identity trong giai đoạn này.
- Ghi chú: `WARP_REGISTER_RELAY` và `WARP_SOCKS_PORT` đọc từ env; pool `warp-egress` (`98699484-…`) đã tạo và gán cho `opencode` trong DB local.

### 2026-12-27 — allowedDevOrigins thêm `9router.diepxuan.io.vn`

- Thêm `9router.diepxuan.io.vn` vào `allowedDevOrigins` (hook `registry.mjs`, file đích `next.config.mjs`), giữ nguyên `localhost`, `9router.diepxuan.corp`, `10.0.0.101`.
- Kiểm chứng wildcard của Next.js (`isCsrfOriginAllowed` trong `next/dist/server/app-render/csrf-protection.js`): `9router.diepxuan.*` chỉ khớp **đúng một label** (`.corp`, `.com`) nên **không** khớp `.io.vn` (hai label) — vẫn phải liệt kê tường minh; `9router.diepxuan.**` **không hoạt động** (Next chỉ cho `**` ở đầu pattern); `*.diepxuan.io.vn` / `**.diepxuan.io.vn` khớp `.io.vn` nhưng rộng hơn cần thiết nên không dùng.
- Kiểm chứng live trước khi sửa: `Origin: http://9router.diepxuan.io.vn:3000` trên dev asset bị 403 `Unauthorized`, trong khi `.corp` và `10.0.0.101` trả 404 (đã qua origin gate).

### 2026-12-27 — /v1/files trả 404 JSON (tránh Next.js nhận là Server Action)

- **Nguyên nhân**: Next.js coi mọi `POST` có `Content-Type: multipart/form-data` hoặc `application/x-www-form-urlencoded` là Server Action, bất kể path (`next/dist/server/lib/server-action-request-meta.js`). 9Router không có route `/v1/files` (không có trong base `44e0aa4f` lẫn upstream `v0.6.5`), nên client gửi file attachment (`POST /v1/files`, 4055 lần trong log dev) rơi vào `action-handler` và trả `400 Invalid Server Actions request.` (hoặc `409 Failed to find Server Action`) kèm stack trace.
- **Không phải lỗi fork**: cùng path `/foo/bar` multipart cũng 400; fork không đụng `src/proxy.js`, `src/dashboardGuard.js`, `next.config.mjs`; base tag cũng không có route.
- **Sửa**: thêm overlay route `src/app/api/v1/files/route.js` trả `404` JSON `not_found` ("Files API is not implemented … send base64 inline"), `OPTIONS` 204 CORS. Route handler dưới `/api/v1` được match trước nhánh Server Action (đã kiểm chứng: `POST /v1/embeddings` multipart trả JSON của handler, không phải action error); rewrite `/v1/:path*` → `/api/v1/:path*` là afterFiles nên route tĩnh được ưu tiên.
- Test: `tests/unit/v1-files-404.test.mjs` (3 test: POST 404 JSON, GET/DELETE 404, OPTIONS 204).

### 2026-12-27 — Mint session mới khi 429 (kể cả session native của desktop)

- Client OpenCode desktop/CLI v2.6.7 (Bearer `public`) **không** mint session mới khi 429: `QuotaExceeded.isRetryable = retryHint(http) ?? false` → `FreeUsageLimitError` không retry, CLI dừng (exit 1); upstream **#76178**: quota free theo affinity `x-opencode-session`, session bị chặn thì chặn mãi, fix client chưa có. `retry-after` bị jitter, không phải reset time.
- Lỗ hổng: router trả nguyên session native, nhánh 429 chỉ `forgetOpencodeSession` (chỉ xoá id router tự mint) → desktop luôn gửi session native nên không bao giờ mint mới; `warpEpoch` không áp cho native.
- Sửa (hook → `open-sse/executors/opencode.js`): `nativeOpencodeSessions` epoch-aware (bounded 1000, TTL 2h) — `resolveNativeSession` giữ id ở epoch 0, mint mới khi retire hoặc đổi `warpEpoch`; `retireNativeSession` mint id mới; `execute()` 429 → retire → thay `_opencodeSession` → replay **1 lần** (`sessionRetiredOn429`). Gate: native session + `providerSpecificData` + `status === 429` (403 tier gate; credential trần giữ hành vi upstream).
- Test: `diepxuan/overlay/tests/unit/opencode-session-mint-on-429.test.js` (7 test); 45/45 pass gồm 13 `opencode-overload-retry` + 25 `opencode-session`.
- Chi tiết: `diepxuan/docs/UPDATE-2026-12-27.md`.

### 2026-12-27 — Thêm provider FPT AI Factory (mkp-api.fptcloud.com)

- Registry fork layer: `open-sse/diepxuan/registry/fpt.js` — `id: fpt`, `alias: fpt`, `uiAlias: fpt`, `category: apikey`, OpenAI-compatible (Bearer key), `passthroughModels: true`, `modelsFetcher` `/v1/models`.
- Base URL `https://mkp-api.fptcloud.com` (OpenAI-compatible) — xác nhận `GET /v1/models` trả 401 khi thiếu key; catalogue thật nằm sau account API nên list tĩnh chỉ là seed (`glm-5.4`, `Qwen4-35B-A3B`) và `passthroughModels` nhận mọi id tài khoản có.
- Wiring: `d5` append trong `providers/registry/index.js` (hook `registry.mjs`), case `fpt` trong `testUtils` key test (`auto-clean.mjs`), `PROVIDER_CAPABILITIES["fpt"]` (glm-5.4: tools/reasoning 200k; Qwen4-35B-A3B: 131k).
- Test: `tests/unit/fpt-provider.test.mjs` (3 test).
- Nguồn: https://marketplace.fptcloud.com/en/models/glm-5.4 (snippet OpenAI client của Sếp) — nội dung marketplace là external, chỉ dùng làm thông tin endpoint/model.

## Ghi chú merge/rebase

- PR chỉ tạo trên `diepxuan/9router`, không lên upstream `decolua/9router`.
- Không push trực tiếp main/master.
- Không sửa base file upstream ngoài CI workflow; mọi custom đi qua overlay/hooks.
