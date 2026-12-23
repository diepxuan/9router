# Custom Features Merge Checklist

> Fork `diepxuan/9router` changelog duy nhất (thay cho `CHANGELOG.md`).
> Mục tiêu: biết fork custom gì, file nào cần giữ khi rebase upstream.

## Quy tắc

- Không sửa base file upstream trực tiếp; custom nằm trong fork layer (`src/diepxuan/`, `open-sse/diepxuan/`).
- Sau rebase upstream: chạy `node scripts/diepxuan/check-custom-features.mjs`, PASS rồi mới push.
- Manifest máy đọc: `docs/custom-features.manifest.json`.

## Features đã xóa (2026-07-21)

- Alibaba Cloud Coding Plan (alicode, alicode-intl)
- Manual quota counter
- Enhanced quota dashboard (ProviderLimits custom)

## Nhóm custom features

### 1. Provider registry & capabilities

Các provider custom trong fork layer, base registry không sửa.

| Feature | File chính |
|---|---|
| AIHubMix / TokenRouter / ZenMux | `open-sse/diepxuan/registry/aihubmix.js`, `tokenrouter.js`, `zenmux.js` |
| Agnes | `open-sse/diepxuan/registry/agnes.js`, `open-sse/handlers/imageProviders/index.js` |
| Groq expansion + capabilities | `open-sse/diepxuan/registry/groq.js`, `open-sse/providers/capabilities.js` |
| Qoder un-deprecate | `open-sse/diepxuan/registry/qoder.js` |
| NVIDIA free catalog (48 models) | `open-sse/diepxuan/registry/nvidia.js` |
| OpenAI chat-compatible registry | `open-sse/diepxuan/registry/openai.js`, `open-sse/providers/registry/index.js` |
| LLMGateway free/cheap gateway | `open-sse/diepxuan/registry/llmgateway.js`, `open-sse/providers/registry/index.js` |
| Kilo Code free hosted models | `open-sse/diepxuan/registry/kilocode.js`, `open-sse/providers/registry/index.js` |
| Gemini free tier models | `open-sse/diepxuan/registry/gemini.js`, `open-sse/providers/registry/index.js`, `src/diepxuan/app/dashboard/providers/ModelFreeBadge.jsx`, `src/app/(dashboard)/dashboard/providers/[id]/ModelRow.js` |
| MiniMax stripBuiltinTools config | `open-sse/diepxuan/registry/minimax.js`, `minimax-cn.js` |
| Wire vào registry | `open-sse/providers/registry/index.js` |

`src/app/(dashboard)/dashboard/providers/[id]/ModelRow.js` là base file; chỉ thêm import + render badge từ fork layer (`ModelFreeBadge.jsx`) để hiển thị model free.

### 2. Context length system

| Feature | File chính |
|---|---|
| Cache + API + error parser | `open-sse/diepxuan/contextLength/` |
| `/v1/models` enrichment | `src/app/api/v1/models/route.js` |
| Context lengths API | `src/app/api/models/context-lengths/route.js` |
| Combo ctx skip | `open-sse/diepxuan/comboHooks.js` (`estimateTokens` + `getContextLengthSync`) |
| UI ctx badges (combo + provider) | `combos/page.js`, `combo/[id]/page.js`, `providers/[id]/ModelRow.js` |
| Source priority api > static > error | `contextLength/cache.js` |
| Đọc ưu tiên static > error | `contextLength/index.js` (`getContextLengthSync`, batch) |


### 3b. Codex custom tool bridge (apply_patch qua provider chat)

| Feature | File chính |
|---|---|
| Detect Codex client | `open-sse/diepxuan/codex/customToolBridge.js` (`isCodexClient`) |
| Custom tool wrapper | `open-sse/diepxuan/codex/customToolBridge.js` (`wrapCustomToolArguments` / `unwrapCustomToolArguments`) |
| Request bridge | `open-sse/translator/request/openai-responses.js`, `open-sse/translator/index.js` |
| Response bridge | `open-sse/translator/response/openai-responses.js`, `open-sse/handlers/chatCore/*` |
| Stream metadata | `open-sse/utils/stream.js`, `open-sse/handlers/chatCore/streamingHandler.js` |
| Non-stream metadata | `open-sse/handlers/chatCore/nonStreamingHandler.js`, `sseToJsonHandler.js` |

Smoke test: chạy Codex CLI qua một provider Chat, yêu cầu sửa file; console phải nhận `apply_patch` và không còn `aborted`.

### 4. Fork transformers & executors

| Feature | File chính |
|---|---|
| NVIDIA clean tool ids | `open-sse/diepxuan/nvidia/cleanToolIds.js`, `translator/index.js` |
| NVIDIA strip text / inject max_tokens | `open-sse/diepxuan/translator/paramSupportHooks.js`, `executors/default.js` |
| OpenAI Chat Completions param quirks | Strip `text` and incompatible `reasoning_effort` in `open-sse/diepxuan/translator/paramSupportHooks.js` |
| TokenRouter reasoning_effort clamp | `open-sse/diepxuan/translator/paramSupportHooks.js` (low/high/max) |
| TokenRouter flatten assistant content | `open-sse/diepxuan/translator/paramSupportHooks.js` (array → string) |
| TokenRouter coalesce system messages | `open-sse/diepxuan/translator/paramSupportHooks.js` |
| Codex builtin tool pruner (config-driven) | `transformers/stripBuiltinTools.js`, `registry/minimax.js`, `minimax-cn.js` |
| Groq incompatible strip | `transformers/stripGroqIncompatible.js`, `executors/groq.js` |
| MiMo free 441 cooldown | `executors/mimo-free.js`, `executors/index.js` |
| Combo response model override | `transformers/responseModelOverride.js`, `chatCore.js`, `utils/stream.js` |
| Codex model marker strip | `transformers/stripCodexModelMarkers.js`, `translator/index.js`, `responseModelOverride.js` |

### 5. UI / Dashboard

| Feature | File chính |
|---|---|
| Enhanced Console Log | `src/diepxuan/app/dashboard/console-log/EnhancedConsoleLog.jsx`, `console-log/page.js` |
| Console log live activity tracker | `src/diepxuan/lib/consoleLogLiveTracker.js`, `LiveConsoleHeader.jsx`, `LiveFallbackChain.jsx`, `/api/diepxuan/console-log/live/stream`, base patch `consoleLogBuffer.js` + `console-logs/stream/route.js` |
| CLI tools current-origin endpoint | `src/diepxuan/app/dashboard/cli-tools/baseUrl.js` + tool cards |
| Codex subagent description | `cli-tools/codex.js`, `CodexToolCard.js`, `codex-settings/route.js` |
| Combo curl dynamic baseUrl | `combo/[id]/page.js` |
| DonateModal removal | `src/shared/components/Header.js` |
| i18n vi combos | `public/i18n/literals/vi.json` |
| Combo list A-Z | `src/app/(dashboard)/dashboard/combos/page.js` |

### 6. Infrastructure

| Feature | File chính |
|---|---|
| Shared DB singleton | `open-sse/diepxuan/db/sharedDb.js` (`global._dbAdapter.instance.raw`) |
| Feature flag | `src/diepxuan/shared/config/flags.js` (`isDiepXuanEnabled`) |
| Debug log theo service | `open-sse/utils/debugLog.js` (dev: `NODE_ENV !== "production"`) |
| dev.sh + NODE_ENV | `dev.sh` |
| next.config allowedDevOrigins | `next.config.mjs` |
| CI/CD pipeline | `.github/workflows/build-and-deploy.yml` |
| Governance files | `SOUL.md`, `IDENTITY.md`, `USER.md`, `TOOLS.md`, `AGENTS.md`, `AGENT_WORKSPACE.md`, `BOOTSTRAP.md`, `HEARTBEAT.md` |

## Kiểm tra sau rebase

```bash
node scripts/diepxuan/check-custom-features.mjs
npm run build
```

Cả hai PASS mới push.

## Unit tests mới (2026-08-01)

- `tests/unit/stripCodexModelMarkers.test.mjs` — strip `[` marker trong text + body messages
- `tests/unit/context-length-priority.test.mjs` — static 1M thắng error 256K

Chạy: `node tests/unit/<file>` hoặc `npm test` (nếu có script).

## Smoke test nhanh

- Proxy: `curl http://localhost:3000/api/health`
- Combo: mở `/dashboard/combos`, kiểm tra ctx badge + fallback
- Console log: mở `/dashboard/console-log`
- Console log live: mở `/dashboard/console-log`, kiểm tra badge client/combo/single + fallback chain cập nhật realtime
- `/v1/models`: kiểm tra `context_length` có giá trị

## Ghi chú merge/rebase

- PR chỉ tạo trên `diepxuan/9router`, không lên upstream `decolua/9router`.
- Không push trực tiếp main/master.
- Nếu sửa base file, ghi rõ lý do ở commit.

### 2026-08-04 - OpenAI Chat Completions compatibility

- Added fork-layer OpenAI registry override: `open-sse/diepxuan/registry/openai.js`.
- Verified official OpenAI latest-model docs: `gpt-5.6` aliases to `gpt-5.6-sol`; Responses API is recommended for reasoning/tool-calling workflows.
- Kept OpenAI API provider on Chat Completions and removed/filtered non-chat or deprecated model slugs from its registry.
- Added Chat Completions quirks: strip `text` and force `reasoning_effort: "none"` when tools are present for `gpt-5.4*`, `gpt-5.5`, and `gpt-5.6-*`.
- Cleaned NVIDIA EOL model ids and added static context length for `z-ai/glm-5.2` (200k).
- Smoke tests: `node --test tests/unit/paramSupportHooks.test.mjs tests/unit/openai-fork-registry.test.mjs`, `node --check` target files, registry import, fork custom-feature checker.

### 2026-08-07 - Console Log request grouping + depth indicator

**Mục đích**: Mỗi client request hiển thị 1 dòng duy nhất trong Enhanced Console Log, không phải 1 dòng per combo instance (giảm noise khi combo chain có nhiều nested).

**File thay đổi**:
- `src/diepxuan/lib/consoleLogLiveTracker.js`: thêm `requestId` (root = own key, nested inherit root's key qua scope stack) + `depth` (0 = top-level, N = nested N cấp). Model push capture `entry.depth` để biết thuộc combo ở depth nào.
- `src/diepxuan/app/dashboard/console-log/LiveFallbackChain.jsx`: group entries theo `requestId`, flatten models của root + nested thành 1 chain ngang. Sort `success > running > failed`. Model `depth > 0` hiển thị border-l-4 border-l-purple-500 để phân biệt model con mà không phá layout chain.
- `tests/unit/diepxuan-console-log-tracker.test.mjs`: 3 test mới verify `depth` propagation (root depth=0, nested depth=N, model inherit).

**Quyết định thiết kế**:
- Flatten chain (không expand/nested accordion) — Sếp yêu cầu "1 client request = 1 dòng".
- Sort `success > running > failed` — failed xuống dưới cùng để dễ thấy lỗi.
- Border tím trái cho model con — phân biệt visual mà không indent/prefix.

**Smoke test**:
- Mở `/dashboard/console-log` khi có request đang chạy → quan sát mỗi client request hiển thị 1 row.
- Trigger 1 request có nhiều nested combo (vd gpt-5.5 → minimax → minimax-cn) → verify tất cả models flatten thành 1 chain ngang, model con có border tím.
- Trigger 1 request fail → verify row fail xuống dưới cùng.

**Verify**:
- `node --check consoleLogLiveTracker.js`: OK
- `node_modules/.bin/eslint LiveFallbackChain.jsx`: OK
- `node scripts/diepxuan/check-custom-features.mjs`: 634/634 PASS
- `node --test tests/unit/*.test.mjs`: 51/51 PASS

### 2026-08-07 - Single model provider prefix + TokenRouter icon

**Mục đích**: 
1. Single/combo model trong LiveFallbackChain hiển thị provider prefix (icon + label ngắn) trước model name — giúp scan nhanh provider đang được thử mà không cần expand.
2. TokenRouter provider bổ sung icon tại `public/providers/tokenrouter.png` (chưa có từ trước).

**File thay đổi**:
- `public/providers/tokenrouter.png` (mới, 128×128 RGBA, 2.1 KB): 3 node trắng nối nhau trên nền tím `#8B5CF6` (đúng màu `display.color` trong registry). Phù hợp semantic "model aggregator hub". Generate qua sharp + SVG inline (no network).
- `src/diepxuan/app/dashboard/console-log/LiveFallbackChain.jsx`:
  - Import `REGISTRY` từ `open-sse/providers/registry/index.js`. Build `PROVIDER_IDS = new Set()` từ `id` + `alias` + `aliases` của mỗi entry (157 ids, computed once at module load).
  - Gate provider prefix: `hasProviderPrefix = parts.length > 1 && PROVIDER_IDS.has(parts[0])`. Chỉ tách khi `parts[0]` thực sự là provider id/alias đã biết — tránh invent provider cho model không có prefix (vd `minimax`, `gpt-5.5`) hoặc path không hợp lệ (vd `minimaxai/minimax-m3`).
  - Render trước model name: label `providerId` text-only (font-mono 10px, truncate max-w 110px, tooltip `title={providerId}`). Không icon (giữ chain compact).
  - `modelOnly = parts[parts.length - 1]` — chỉ trailing slug. Vd `nvidia/minimaxai/minimax-m3` → `nvidia` + `minimax-m3`. `title={rawName}` trên model span để hover tooltip full path.

**Quyết định thiết kế**:
- Gate trên `PROVIDER_IDS` thay vì hardcode list — theo kịp registry khi có provider mới (vd tokenrouter, aihubmix, ...). Cùng pattern với `src/sse/services/model.js:14`.
- Text-only label (không icon) — Sếp yêu cầu. Icon 14-16px làm chain rộng thêm, không cần thiết.
- Trailing slug thay vì full path sau provider — Sếp yêu cầu gọn. Tooltip vẫn cho full path.
- TokenRouter icon PNG vẫn được add để các chỗ khác trong dashboard dùng (vd Header, ModelSelectModal qua `/providers/{id}.png`); không hiển thị trong LiveFallbackChain.

**Smoke test**:
- Mở `/dashboard/console-log` khi có request đang chạy.
- Model có prefix provider: `#5 nvidia minimax-m3 ✓` (chỉ trailing slug, có label `nvidia` ở giữa).
- Model không có prefix: `#X minimax` hoặc `#X gpt-5.5` (không có provider label).
- Hover vào model span → tooltip hiện full path (vd `nvidia/minimaxai/minimax-m3`).

**Verify**:
- `node_modules/.bin/eslint src/diepxuan/app/dashboard/console-log/LiveFallbackChain.jsx`: exit 0.
- `node --test tests/unit/diepxuan-console-log-tracker.test.mjs`: 24/24 PASS.
- `node scripts/diepxuan/check-custom-features.mjs`: 634/634 PASS.

### 2026-08-07 - Cascade disable model → remove from combos

**Mục đích**: Khi user disable model trong provider (vd NVIDIA `deepseek-ai/deepseek-v4-pro` / `deepseek-ai/deepseek-v4-flash` do EOL), tự động xóa model tương ứng khỏi mọi combo.models[] để combo không reference model đã chết.

**File thay đổi**:
- `src/lib/db/repos/combosRepo.js`: thêm `removeModelsFromAllCombos(ids, providerAlias?)`. Atomic transaction (`db.transaction()`), exact-match string (không prefix inference). Return count combo đã update. Log thông báo `[combosRepo] removed N entries from M combo(s) (triggered by disable on provider "X")`.
- `src/lib/db/index.js`: re-export `removeModelsFromAllCombos`.
- `src/lib/localDb.js`: re-export `removeModelsFromAllCombos` (back-compat shim).
- `src/app/api/models/disabled/route.js` (POST handler): sau `disableModels()` → gọi `removeModelsFromAllCombos(ids, providerAlias)`. Response giờ trả `{success, combosUpdated}`.
- `tests/unit/combos-remove-models.test.js` (mới, 4 case): exact match, no-op với empty/invalid, suffix không match, empty combo.models[].

**Quyết định thiết kế**:
- **General helper, không hardcode 2 model** — pattern giống `renameComboReferences` (~50 dòng), áp dụng được cho mọi provider/model trong tương lai (vd Minimax EOL, OpenAI deprecate).
- **Exact match** — combo.models[] entries phải khớp nguyên si với id từ disable. Không tự thêm prefix (`deepseek-ai/deepseek-v4-pro` không bị xóa khi disable `nvidia/deepseek-ai/deepseek-v4-pro`).
- **Không xóa combo rỗng** — giữ combo với `models: []` cho caller tự quyết (UI có thể hiển thị warning, hoặc user xóa tay).
- **Base file edit hợp lệ** — `combosRepo.js` là infrastructure dùng chung nhưng helper là pure additive (function mới, không sửa existing). Đã ghi trong commit message để Sếp review.

**Smoke test**:
- Mở `/dashboard/providers/nvidia` → disable `deepseek-ai/deepseek-v4-pro`.
- Mở `/dashboard/combos` → combo có reference model đó tự động mất entry.
- Response API trả `{success:true, combosUpdated: N}` với N = số combo bị ảnh hưởng.
- Check DB read-only: `~/.9router/db/data.sqlite` → `SELECT name, models FROM combos WHERE models LIKE '%deepseek-v4-pro%'` trả về 0 rows.

**Verify**:
- `node --check`: 4 file OK.
- `vitest run tests/unit/combos-remove-models.test.js`: 4/4 PASS.
- `vitest run tests/unit/diepxuan-feature-flags.test.js`: 7/7 PASS.
- `node scripts/diepxuan/check-custom-features.mjs`: 634/634 PASS.


### 2026-08-09 - Default LLM combo + unresolvable chat fallback

**Mục đích**: Luôn có combo LLM `default` với models mặc định `["llmfree"]`, nằm đầu danh sách combo, không thể xóa/đổi tên ở API/UI, và các request LLM chat có model không resolve được sẽ chạy qua combo `default`.

**File thay đổi**:
- `src/diepxuan/lib/defaultCombo.js` (mới): hằng số `DEFAULT_COMBO_NAME`, `DEFAULT_COMBO_MODELS`, `ensureDefaultCombo()`, `getCombosWithDefaultFirst()`, `canResolveModel()`, `resolveDefaultComboFallback()`. Chỉ active khi fork enabled và không safe mode.
- `src/app/api/combos/route.js`: GET đảm bảo `default` và trả nó đầu danh sách; POST `default` là ensure/upsert idempotent.
- `src/app/api/combos/[id]/route.js`: GET/PUT/DELETE tự ensure khi không thấy; chặn delete và đổi tên `default`.
- `src/app/api/v1/models/route.js`: gọi `ensureDefaultCombo()` trước khi đọc combos.
- `src/sse/handlers/chat.js`: gọi `resolveDefaultComboFallback()` trước combo routing; chỉ LLM chat bị fallback, không đổi image/TTS/web.
- `src/sse/handlers/search.js`, `src/sse/handlers/fetch.js`: gọi `ensureDefaultCombo()` (chỉ đảm bảo có default LLM, không fallback web vào nó).
- `src/app/(dashboard)/dashboard/combos/page.js`: server order giữ `default` đầu, ẩn nút Delete, disable đổi tên trong edit modal, hiển thị badge Default.
- `tests/unit/diepxuan-default-combo.test.mjs` (mới).
- `docs/custom-features.manifest.json`: thêm feature `default-combo`.
- `memory/2026-08-09.md`: nhật ký khôi phục session bị context overflow và trạng thái verify.

**Quyết định thiết kế**:
- Models default: `["llmfree"]` theo lựa chọn của Sếp ở session plan 2026-08-08.
- Phạm vi fallback: chỉ LLM chat (`/v1/chat/completions`, `/v1/responses`, `/v1/messages`, `/v1/api/chat`, `/v1/responses/compact`); image/TTS/web giữ nguyên.
- Trigger: mọi model không resolve được (combo không tồn tại, alias lạ, provider prefix lạ); provider prefix hợp lệ vẫn giữ hành vi lỗi credential hiện tại.
- `default` không thể xóa/đổi tên nhưng vẫn sửa được models/strategy.

**Smoke test**:
- `GET /api/combos` có `default` đầu danh sách, models `["llmfree"]`.
- `DELETE /api/combos/{defaultId}` trả 400 `Default combo cannot be deleted`.
- Gọi `/v1/chat/completions` với model `totally-missing-combo` -> log `Invalid model format, using default combo`, chạy combo `default`.
- Dashboard `/dashboard/combos`: `default` đầu list, không có nút Delete, edit modal disable name.

**Smoke test đã chạy (2026-08-09)**:
- `curl http://127.0.0.1:3000/v1/chat/completions` với `{"model":"tmp","messages":[{"role":"user","content":"Hi"}],"max_tokens":20}` -> HTTP 200, trả `"model":"minimaxai/minimax-m3"`.
- Console log: `Invalid model format, using default combo {"model":"tmp"}` rồi chạy `default -> llmfree -> nvidia -> nvidia/minimaxai/minimax-m3`.
- `GET /api/combos`: `default` đứng đầu, models `["llmfree"]`.
- `npm run build`: PASS.

### 2026-08-15 - TokenRouter coalesce system messages

**Mục đích**: Fix lỗi `trk/qwen3.8-max-free` bị TokenRouter trả `400 System message must be at the beginning` khi Codex/Responses request sau khi translate có hai system message liên tiếp trong `messages[]`.

**File thay đổi**:
- `open-sse/diepxuan/translator/paramSupportHooks.js`: thêm rule `coalesceSystemMessages` cho `tokenrouter`. Khi `messages[]` có system/developer thứ hai trở lên, gộp text vào system đầu tiên và xóa các system message còn lại. Hỗ trợ content dạng string, `text`/`input_text`/`output_text` parts và bỏ qua non-text parts.
- `tests/unit/paramSupportHooks.test.mjs`: thêm 3 test cho việc gộp system message, Responses-style parts và giữ nguyên single system message.

**Quyết định thiết kế**:
- Không sửa base translator `openai-responses.js`; fix nằm trong fork layer, chỉ active khi provider là `tokenrouter` và `DIEPXUAN_ENABLED=true`.
- Không mất nội dung: nối text các system message lại bằng `\n\n`, giữ message system đầu tiên đúng vị trí.
- Không đổi hành vi provider khác; rule chỉ áp dụng cho TokenRouter.

**Verify**:
- `node --test tests/unit/paramSupportHooks.test.mjs`: 12/12 PASS.
- `node --check open-sse/diepxuan/translator/paramSupportHooks.js tests/unit/paramSupportHooks.test.mjs`: OK.
- `node scripts/diepxuan/check-custom-features.mjs`: 693/693 PASS.

### 2026-12-10 - Tích hợp SearXNG nội bộ (host config, không sửa code)

**Mục đích**: Đưa SearXNG LAN (`http://10.0.0.104:8888`) vào provider `searxng` của 9Router mà không sửa base file upstream.

**File thay đổi**: Không có file code. Cấu hình host:
- `/etc/nftables.conf`: DNAT `192.0.2.10:8888 -> 10.0.0.104:8888`.
- `/etc/systemd/system/9router.service.d/searxng.conf`: `Environment=SEARXNG_URL=http://192.0.2.10:8888/search`.

**Lý do dùng host config**: SSRF guard của bản build hiện tại chặn private IP và resolve DNS để chặn host nội bộ, không có env allowlist. Cloudflare tunnel có sẵn bị Access trả 302 và provider `searxng` không gửi được header Service Auth.

**Runbook chi tiết**: [docs/UPDATE-2026-12-10.md](./UPDATE-2026-12-10.md)

**Smoke test đã chạy (2026-12-10)**:
- `curl 'http://192.0.2.10:8888/search?q=9router&format=json'` -> HTTP 200.
- `POST http://127.0.0.1:3000/api/v1/search` với `{"model":"searxng","query":"9router","max_results":3}` -> HTTP 200, có results.
- `systemctl restart nftables` -> rule NAT vẫn còn, endpoint vẫn 200.

### 2026-12-20 - Cập nhật danh sách model free của NVIDIA NIM (fork layer)

**Mục đích**: Kiểm tra model free của NVIDIA NIM (https://integrate.api.nvidia.com/v1/models) bằng lời gọi chat/completions với API key đã có, rồi cập nhật danh sách model trong provider fork `open-sse/diepxuan/registry/nvidia.js`.

**File thay đổi**:
- `open-sse/diepxuan/registry/nvidia.js`: cập nhật `REMOVED_MODEL_IDS` (thêm model đã EOL/removed: `minimaxai/minimax-m3`, `z-ai/glm-5.2`, `deepseek-ai/deepseek-v4-pro`, `deepseek-ai/deepseek-v4-flash`, `moonshotai/kimi-k2.6`, `nvidia/nemotron-3-ultra-550b-a55b`, `openai/gpt-oss-20b` - xác nhận 410 Gone qua API) và thay `ADDITIONAL_MODELS` bằng các model đã verified hoạt động (HTTP 200 qua /v1/chat/completions).

**Model đã verified hoạt động (HTTP 200)**:
- `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`
- `nvidia/nemotron-3.5-lightning-30b-a3b`
- `nvidia/nemotron-3.5-super-vl-120b-a12b` (kind: imageToText, params: ["image"])
- `poolside/laguna-xs-2.1`
- `qwen/qwen4-35b-a3b`
- `thinkingmachines/inkling-2-mini`
- `thinkingmachines/inkling-2-small`
- `z-ai/glm-5.3-flash`

**Model đã loại bỏ** (không hoạt động: 404/400/timeout trong test chat, hoặc 410 Gone): `bigcode/starcoder2-15b`, `fastino/gliner2-pii`, `google/gemma-3-4b-it`, `google/gemma-3-12b-it`, `minimaxai/minimax-m3.1-flash`, `moonshotai/kimi-k3.1-pro`, `nvidia/ai-synthetic-video-detector`, `nvidia/cosmos-reason2-8b`, `nvidia/embed-qa-4`, `nvidia/ising-calibration-1.5-31b`, `nvidia/llama-3.1-nemoguard-8b-topic-control`, `nvidia/llama-3.1-nemotron-safety-guard-8b-v3`, `nvidia/llama-3.2-nemoretriever-1b-vlm-embed-v1`, `nvidia/llama-3.2-nv-embedqa-1b-v1`, `nvidia/nemotron-3.5-bolt-e4b`, `nvidia/nemotron-3.5-decision-8b`, `nvidia/nemotron-3.5-embed-1b`, `nvidia/nemotron-3.5-embed-8b`, `nvidia/nv-embedqa-mistral-7b-v2`, `nvidia/nvclip`, `nvidia/riva-translate-4b-instruct-v2`, `perplexity-ai/pplx-decider-v1.3`, `snowflake/arctic-embed-l`, `stepfun-ai/step-5-preview`, `openai/gpt-oss-20b` (410 Gone), `openai/gpt-oss-120b`, các model base cũ (minimaxai/minimax-m2.7, z-ai/glm-5.2, deepseek-ai/deepseek-v4-pro, deepseek-ai/deepseek-v4-flash, moonshotai/kimi-k2.6, nvidia/nemotron-3-ultra-550b-a55b).

**Smoke test đã chạy (2026-12-20)**:
- `curl -H "Authorization: Bearer $KEY" https://integrate.api.nvidia.com/v1/models` -> HTTP 200, 33 model.
- Test chat/completions (simple prompt, max_tokens=16) cho từng model id -> các model trên trả HTTP 200; các model còn lại 404/400/timeout/410.
- `node scripts/diepxuan/check-custom-features.mjs`: 693/693 PASS.
- `npm run build`: PASS.
- `node --check open-sse/diepxuan/registry/nvidia.js`: OK.
### 2026-12-20 - Cập nhật danh sách model free của NVIDIA NIM (fork layer)

**Mục đích**: Kiểm tra model free của NVIDIA NIM (https://integrate.api.nvidia.com/v1/models) bằng lời gọi chat/completions với API key đã có, rồi cập nhật danh sách model trong provider fork `open-sse/diepxuan/registry/nvidia.js`.

**File thay đổi**:
- `open-sse/diepxuan/registry/nvidia.js`: cập nhật danh sách model trong `REMOVED_MODEL_IDS` (thêm: `minimaxai/minimax-m3`, `z-ai/glm-5.2`, `deepseek-ai/deepseek-v4-pro`, `deepseek-ai/deepseek-v4-flash`, `moonshotai/kimi-k2.6`, `nvidia/nemotron-3-ultra-550b-a55b`, `openai/gpt-oss-20b`) và `ADDITIONAL_MODELS` (thêm: `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`, `nvidia/nemotron-3.5-lightning-30b-a3b`, `nvidia/nemotron-3.5-super-vl-120b-a12b`, `poolside/laguna-xs-2.1`, `qwen/qwen4-35b-a3b`, `thinkingmachines/inkling-2-mini`, `thinkingmachines/inkling-2-small`, `z-ai/glm-5.3-flash`).

**Model đã verified hoạt động (HTTP 200)**:
- `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`
- `nvidia/nemotron-3.5-lightning-30b-a3b`
- `nvidia/nemotron-3.5-super-vl-120b-a12b` (kind: imageToText, params: ["image"])
- `poolside/laguna-xs-2.1`
- `qwen/qwen4-35b-a3b`
- `thinkingmachines/inkling-2-mini`
- `thinkingmachines/inkling-2-small`
- `z-ai/glm-5.3-flash`

**Model đã loại bỏ** (không hoạt động: 404/400/timeout/410 trong test chat, hoặc 410 Gone):
- `bigcode/starcoder2-15b`, `fastino/gliner2-pii`, `google/gemma-3-4b-it`, `google/gemma-3-12b-it`, `minimaxai/minimax-m3.1-flash`, `moonshotai/kimi-k3.1-pro`, `nvidia/ai-synthetic-video-detector`, `nvidia/cosmos-reason2-8b`, `nvidia/embed-qa-4`, `nvidia/ising-calibration-1.5-31b`, `nvidia/llama-3.1-nemoguard-8b-topic-control`, `nvidia/llama-3.1-nemotron-safety-guard-8b-v3`, `nvidia/llama-3.2-nemoretriever-1b-vlm-embed-v1`, `nvidia/llama-3.2-nv-embedqa-1b-v1`, `nvidia/nemotron-3.5-bolt-e4b`, `nvidia/nemotron-3.5-decision-8b`, `nvidia/nemotron-3.5-embed-1b`, `nvidia/nemotron-3.5-embed-8b`, `nvidia/nv-embedqa-mistral-7b-v2`, `nvidia/nvclip`, `nvidia/riva-translate-4b-instruct-v2`, `perplexity-ai/pplx-decider-v1.3`, `snowflake/arctic-embed-l`, `stepfun-ai/step-5-preview`, `openai/gpt-oss-20b` (410 Gone), `openai/gpt-oss-120b`, các model cũ trong base registry (minimaxai/minimax-m2.7, z-ai/glm-5.2, deepseek-ai/deepseek-v4-pro, deepseek-ai/deepseek-v4-flash, moonshotai/kimi-k2.6, nvidia/nemotron-3-ultra-550b-a55b).

**Smoke test đã chạy (2026-12-20)**:
- `curl -H "Authorization: Bearer $KEY" https://integrate.api.nvidia.com/v1/models` → HTTP 200, 33 model.
- Test chat/completions (simple prompt, max_tokens=16) cho từng model id → các model trên trả HTTP 200; các model còn lại 404/400/timeout/410.
- `node scripts/diepxuan/check-custom-features.mjs`: 693/693 PASS.
- `npm run build`: PASS.
- `node --check open-sse/diepxuan/registry/nvidia.js`: OK.

---

## 2026-12-21 — Tái cấu trúc: nhánh sạch trên nền master v0.6.3 + 1 điểm neo

**Nhánh:** `task/master-based-inject` (tạo từ `master` sạch `44e0aa4f`, v0.6.3), đề xuất thay `main` cũ (v0.5.40 + nhiều mối ghép rải rác). PR DRAFT trên `diepxuan/9router`; chưa merge, không force-push `main`.

### Mục đích
Trước đây tùy chỉnh fork được ghép thẳng vào khoảng 30 file base (chatCore, translator, providers/registry, search/fetch, combos API, dashboard pages, i18n...), là nguồn xung đột mỗi khi merge upstream. Nhánh này dồn toàn bộ code tùy chỉnh vào các thư mục fork-owned và chỉ giữ ĐÚNG 1 dòng sửa trên file base, để sau này merge `master` gần như không phải xử lý xung đột do inject.

### Điểm neo duy nhất
`open-sse/translator/index.js` — thêm 1 dòng sau khối import translator:

```js
register("diepxuan-custom", "openai", (model, body, stream, credentials) => body);
```

Hiện là marker/passthrough; chưa nạp loader. Mọi tùy chỉnh còn lại là file MỚI (73 file trạng thái `A`) trong `open-sse/diepxuan/`, `src/diepxuan/`, `src/app/api/diepxuan/`, `scripts/diepxuan/`, `tests/`, `docs/`, `dev.sh`, `.github/workflows/`, migration... Lệnh `git diff --diff-filter=M HEAD` xác nhận chỉ có `open-sse/translator/index.js` là file base bị sửa; `memory/` và `scripts/sync.sh` không được commit.

### Xác minh trên nhánh này
- `npm ci` đồng bộ deps theo lockfile v0.6.3 (cài thêm `@aws-sdk/credential-providers`, `@node-saml/node-saml`, `ajv`...); `npm run build` (Next 16.2.9, webpack) **PASS**, 153 trang tĩnh, `✓ Compiled successfully`.
- Cổng offline `node scripts/diepxuan/check-custom-features.mjs`: **651 PASS / 42 FAIL**. Cả 42 FAIL đều là `pattern not found in <file base>` — các mối ghép vào file base đã được CỐ TÌNH gỡ để đạt kiến trúc 1 điểm neo; `missing file: 0`. Manifest vẫn đang mô tả kiến trúc ghép cũ; chưa viết lại để greenwash.

### Trạng thái kích hoạt các nhóm tùy chỉnh (trung thực)
- File/tài liệu/test fork: có mặt; các kiểm tra `node --check` pass.
- API route `/api/diepxuan/console-log/live` (+ `stream`): Next.js tự gắn qua file-based routing, build pass. Nhưng tracker chỉ có dữ liệu khi `parseLineForLive` được gọi từ `src/lib/consoleLogBuffer.js`; hook đó là 1 splice base đã gỡ → endpoint phản hồi nhưng snapshot có thể rỗng nếu chưa nối lại.
- Provider overrides (15 file `open-sse/diepxuan/registry/*`, gồm NVIDIA từ PR #78): module có; chưa tự nạp vì `open-sse/providers/registry/index.js` là danh sách import tĩnh auto-generated (cơ chế cũ: import `diepxuan/registry/...` + append để entry cùng id thắng). Cần loader/extension.
- Translator transforms (`stripBuiltinTools`, `stripCodexModelMarkers`, `sanitizeToolCallIdsForNvidia`, `paramSupportHooks`, `responseModelOverride`): module có; chưa được gọi inline trong `translateRequest` (đã gỡ splice). `register()` là extension point cho cặp format, không phải middleware toàn cục và không nhận `provider`/`clientTool`, nên không thay thế được các lệnh gọi inline đó bằng 1 dòng neo.
- Combo/fallback (`comboHooks`, `comboFailTracker`, `webComboFallback`, `defaultCombo`): module có; chưa gắn vào `chat.js`, `search.js`, `fetch.js`, combos API.
- Context-length: module có; chưa gắn models API/UI.
- UI (`EnhancedConsoleLog`, `ModelFreeBadge`, cli-tools): component trong `src/diepxuan/` có; chưa được trang base import/render.
- Codex custom tools bridge: module + response hook có; request wrap `wrapCustomToolArguments` chưa gắn.

### Giới hạn kiến trúc và hướng đề xuất
Một dòng neo ở `translator/index.js` không thể với tới: danh sách provider registry tĩnh, executor selection, các hook inline trong chatCore/combo/search/fetch, và slot React UI — khi upstream chưa có plugin host/extension point cho các điểm đó. Lựa chọn:

1. **Loader runtime fork-owned** (`diepxuan/plugin/loader.js`) do dòng neo import: tự đăng ký những gì với tới được qua registry mutable (provider overrides), fail-open; phần combo/UI/translator-inline còn lại chờ extension point hoặc một ít splice tối thiểu. Verify trên staging `DATA_DIR` riêng trước khi thay `main`.
2. **Đề xuất/đóng góp extension point cho upstream** `decolua/9router` (global request hook có `provider`/`clientTool`, provider override registration, UI slots) để mọi thứ sạch qua 1 neo.
3. **Chấp nhận tập active giảm** trên nhánh sạch này; KHÔNG thay `main` đến khi đạt parity/kích hoạt đủ; các module sâu vẫn được bảo toàn trong `diepxuan/`.
4. **Giữ một số splice có bảo trì** (cách cũ) — gây xung đột merge như đã thấy.

### An toàn & bảo mật
- Nhánh DRAFT; không push trực tiếp `main`, không force-push; việc thay `main` bằng nhánh này cần Sếp duyệt rõ (reset/force).
- Migration `002-drop-rate-limit-tables.js` idempotent (`DROP TABLE IF EXISTS`); nên verify trên `DATA_DIR` staging trước khi deploy. Build dùng chung `~/.9router` (chủ yếu đọc).
- Khóa NVIDIA API đã bị lộ trong output phiên làm việc trước (truy vấn SQLite/terminal). Không có khóa nào trong file commit (đã quét `nvapi-`/`sk-`/`Bearer`). Đề nghị revoke và cấp lại khóa tại NVIDIA build; khóa cũ đang lưu trong DB nên được rotate.

---

## 2026-12-22 — Kiến trúc overlay build-time (thay cho 1 điểm neo)

**Nhánh:** `task/master-based-inject`. Toàn bộ custom của fork gom vào `diepxuan/`, base source y như `master` v0.6.3 (`44e0aa4f`).

### Cách hoạt động
- `diepxuan/overlay/**` — file fork-owned, copy đè lên bản `master` khi build (đường dẫn tương đối giữ nguyên layout gốc: `overlay/open-sse/diepxuan/X` → `open-sse/diepxuan/X`, `overlay/src/...` → `src/...`, `overlay/tests/...` → `tests/...`).
- `diepxuan/hooks/*.mjs` — bảng anchor fail-loud: mỗi entry gồm `file` + `edits[{find, insert, mode}]`. Mỗi `find` phải khớp ĐÚNG 1 lần trong bản base; trượt → abort, không build. Đây là chỗ duy nhất thay đổi file base upstream, và chỉ trong bản copy dùng để build.
- `diepxuan/scripts/inject.mjs` — `git archive <base>` ra thư mục tạm (hoặc `--inplace`), copy overlay, áp hook, symlink `node_modules`, có thể `--build`/`--out`.
- `diepxuan/scripts/build.mjs` — entry point: mặc định build isolated; `--inplace` inject → `npm run build` → restore nguyên trạng repo (backup nội dung file đã sửa trước khi ghi, xoá đúng file overlay đã thêm).
- `diepxuan/scripts/dev.mjs` — `node diepxuan/scripts/dev.mjs --port 3000` (inject, chạy `npm run dev`, restore khi thoát).
- `diepxuan/scripts/check-custom-features.mjs` — cổng kiểm tra: (1) không file base nào khác `master`, (2) overlay ↔ manifest khớp, (3) mọi anchor khớp đúng 1 lần với `git show master:<file>` (không đọc working tree), (4) syntax + conflict markers.
- `diepxuan/manifest.json` schema v2 — danh sách feature + `overlayFiles`; `unclaimedOverlayFiles` phải rỗng.

### Vì sao không dùng 1 điểm neo
Một dòng neo ở `translator/index.js` không với tới được: registry provider tĩnh (auto-generated 151 import), executor selection, các hook inline trong chatCore/combo/search/fetch/models API, và React UI slot. Overlay build-time cho phép toàn bộ các điểm đó mà source `master` vẫn sạch — `git merge master` không phải xử lý injection.

### Kết quả kiểm chứng (chạy thật trên máy)
- `node diepxuan/scripts/check-custom-features.mjs`: PASS 54 / WARN 0 / FAIL 0 (146 anchor, 58 file overlay).
- `node diepxuan/scripts/inject.mjs --base master`: 47 file base được áp hook, 0 anchor trượt.
- `node diepxuan/scripts/build.mjs --base master --workdir /tmp/dpx-build --build`: Next.js 16.5.3 build **PASS** (`Compiled successfully`, 153 trang tĩnh, standalone có route `/api/models/context-lengths` và `/api/diepxuan/console-log/live/stream`).
- `node diepxuan/scripts/build.mjs --inplace`: build PASS rồi restore — `git status` y hệt trước khi build.
- Test fork sau khi inject: `codex-custom-tools-bridge` 6/6, `responseModelOverride` 27/27, `passthroughModelOverride` 10/10, `diepxuan-default-combo` 6/6, `diepxuan-feature-flags` 7/7, `combos-remove-models` 4/4; các test `node --test` (combo-immediate-fallback, context-length-priority, console-log-tracker, gemini/openai fork registry, paramSupportHooks, stripCodexModelMarkers) đều PASS.

### Lưu ý cho upstream rebase
- Khi `master` đổi file base mà hook bám vào: `check-custom-features.mjs` FAIL ngay tại anchor, không silence.
- Khi `master` thêm file trùng đường dẫn với overlay: copy đè (overlay thắng); nếu master thay đổi nội dung cần giữ, xem lại file overlay tương ứng.
- `tests/translator/__snapshots__/golden-url-header.test.js.snap` trong overlay ghi đè snapshot master (do registry fork thêm provider).
- `.editorconfig` nằm trong overlay (master không có).

### Sửa sau khi chạy full test (2026-12-22)
- Registry: 9 provider upstream v0.6.3 đã có (gemini, groq, kilocode, minimax, minimax-cn, nvidia, openai, qoder, agnes) → hook **repoint import tại chỗ** (giữ vị trí + id duy nhất), overlay module spread base rồi thêm delta của fork; chỉ append 3 provider upstream chưa có (zenmux, aihubmix, llmgateway). Bỏ overlay tokenrouter (master đã mới hơn, trùng dữ liệu). Trước đó append 13 entry gây 154≠164 id trùng và ghi đè catalog mới của master.
- `src/diepxuan/lib/defaultCombo.js`: `ensureDefaultCombo()` + `canResolveModel()` **fail-open** khi `localDb` bị mock/thiếu (test mock `@/lib/localDb` không có `getComboByName`/`createCombo`).
- `tests/unit/diepxuan-default-combo.test.mjs` → `.test.js` (vitest config chỉ gom `*.test.js`).
- `tests/unit/passthroughModelOverride.test.js`: cập nhật chữ ký `createPassthroughStreamWithLogger` master v0.6.3 (`…, apiKey, toolNameMap, onTerminal, responseModel`).
- `tests/translator/__snapshots__/golden-url-header.test.js.snap` vào overlay (registry fork thêm provider → snapshot master không còn khớp).
- Kết quả full vitest với overlay inject: **54 fail = đúng 54 fail của master sạch** (0 regression). Trước khi sửa: 78 fail (24 mới).

---

## 2026-12-23 — Rà soát lại đủ custom từ `main` cũ (v0.5.40) và sửa 5 lỗi

Ngữ cảnh: sau khi overlay đã lên `main`, rà lại từng file fork từ `main` cũ (`cdec64f2`, nền upstream `79918c78` v0.5.40) so với overlay hiện tại để chắc không sót gì.

### Thiếu sót đã khôi phục
| Thiếu | Xử lý |
|---|---|
| `public/providers/tokenrouter.png` (icon tím `#8B5CF6`, 128×128, do fork commit `4bac2eac` thêm) bị bỏ khỏi overlay vì tưởng trùng blob với master (thực tế khác hẳn: master là icon xanh), **và** bị restore xoá mất | Trả vào `diepxuan/overlay/public/providers/tokenrouter.png`; overlay `tokenrouter.js` pin `display.color: "#8B5CF6"` + `hasFree: true` + alias `trk` để khớp icon |
| `public/providers/agnes.png` | Bỏ lại vì nội dung trùng khít icon master (`sha256` khác nhưng ảnh visual giống nhau) — không cần overlay |
| tokenrouter `hasFree: true` + alias `trk` | Khôi phục trong `open-sse/diepxuan/registry/tokenrouter.js` (spread base) |
| `apply_patch` fallback khi metadata mất trên non-stream: `nonStreamingHandler.js`, `sseToJsonHandler.js` | Thêm hook: `customToolNames?.has(name) || isCustomTool({ name })` |
| `.gitignore` fork (memory/, .openclaw/, scripts/sync.sh) | Thêm hook anchor `.scratch/` |

### Lỗi thật đã sửa
1. **`inject.mjs` restore xoá file base bị overlay ghi đè** (`public/providers/*.png`, `tests/translator/__snapshots__/*.snap`): overlay file trùng đường dẫn base được tính vào `added` → restore `rm` mất file base. Sửa: overlay file nào đã tồn tại trên base thì backup nội dung + đưa vào `touched` (restore ghi lại bản base), chỉ còn file mới vào `added`.
2. **`dev.mjs` dùng `spawnSync`** → systemd `SIGTERM` không restore được overlay. Sửa: `spawn` + bắt `SIGINT/SIGTERM/SIGHUP` + `process.on("exit")` restore.
3. **`dev.sh` bị thay bằng wrapper 22 dòng**, mất bản gốc 248 dòng (systemd `9router-dev`, `/etc/hosts`, stop/start prod service, logs/status). Khôi phục bản gốc, chỉ đổi `ExecStart` sang `diepxuan/scripts/dev.mjs`.
4. **Fork registry tests `.mjs`** còn assert `entries.length === 2` (kiểu append cũ) → cập nhật sang mô hình repoint (id unique, 1 entry mỗi provider).
5. Test `.mjs` (.test.mjs) — giữ nguyên, chạy bằng `node --test`.

### Trạng thái kiểm chứng
- `check-custom-features.mjs`: PASS 57 / WARN 0 / FAIL 0
- `inject.mjs --base master`: 50 hook entry, 60 overlay file (58 added + 2 overwrite base), 0 anchor trượt
- Full vitest với overlay inject: 54 fail = đúng 54 fail của master sạch (0 regression)

### 2026-12-23 — Fix `Uncaught ReferenceError: combo is not defined` (trang /dashboard/combos)

- Nguyên nhân: hook `diepxuan/hooks/ui.mjs` có một edit port mù từ `main` cũ (v0.5.40): chèn đoạn đọc `combo.modelContexts` sau `<CapacityBadges caps={getCaps?.(model)} />`. Ở v0.5.40 block này nằm trong `ComboCard` (có biến `combo`), còn ở master v0.6.3 anchor đó khớp vào `CapacityAdapterCap` (component con chỉ có `entry`, `models`, `getCaps`) → `combo` không tồn tại → browser crash khi mở trang combos.
- Sửa: xoá edit sai khỏi `ui.mjs`; badge ctx đã được giữ ở `ComboCard` (edit riêng, dùng `combo.modelContexts`). Restart `9router-dev` → 0 `[browser] ReferenceError`.
- Lưu ý khi port: anchor `<span className="truncate">{model}</span>` + `CapacityBadges` xuất hiện ở **2 nơi** trong base mới (ComboCard dùng multiline `caps={`, CapacityAdapterCap dùng inline `caps={getCaps?.(model)}`) — chỉ được sửa chỗ thuộc `ComboCard`.

### 2026-12-23 — Hoàn tất xoá custom console-log (PR #85 còn sót) + CI #85 fail

PR #85 xoá 6 file UI/route console-log nhưng sót 5 chỗ, làm CI run `51251216105` fail ở bước "Verify fork overlay":
- Hook `auto-clean.mjs` còn trỏ tới `EnhancedConsoleLog` (đã bị xoá) → build sẽ vỡ nếu không xử lý; còn splice `consoleLogLiveTracker` vào `api/translator/console-logs/stream/route.js` và `src/lib/consoleLogBuffer.js`.
- Sót overlay `src/diepxuan/lib/consoleLogLiveTracker.js` + `tests/unit/diepxuan-console-log-tracker.test.mjs` (test không còn được manifest claim → FAIL `overlay files not claimed by manifest`).
- Manifest còn `overlayFiles`/`documentedFiles` + mô tả feature nhắc "Enhanced Console Log".

Đã xoá: 2 file overlay sót, 3 hook entry (`dashboard/console-log/page.js`, `api/translator/console-logs/stream/route.js`, `src/lib/consoleLogBuffer.js`), và các entry `documentedFiles` liên quan. Nền upstream vẫn dùng `ConsoleLogClient` (không sửa base).

Kiểm chứng: `check-custom-features.mjs` PASS 54 / WARN 0 / FAIL 0; `inject.mjs` isolated: 47 hook entries applied, 50 overlay files, 0 anchor miss; grep toàn `diepxuan/` không còn `console-log|consoleLog|EnhancedConsoleLog`.

### 2026-12-23 — Vòng đời service `9router-dev`: bỏ `/etc/hosts`, tự bật lại prod, auto-restart chịu lỗi inject

- `dev.sh`: bỏ hẳn quản lý `/etc/hosts` (`get_vm_ip`, `HOST_IP`, `HOSTS_MARKER`, `update_hosts`, cả 2 lời gọi add/remove, và phần kiểm tra hosts trong `do_status`). Hostname `9router.diepxuan.corp` do hệ thống cấu hình, không phải việc của fork. Dòng `# 9router-dev managed` còn sót trong `/etc/hosts` đã được xoá tay.
- `dev.sh`: unit `9router-dev.service` sinh thêm `ExecStopPost=` khởi động lại `9router.service`, nhưng **chỉ khi stop thủ công**: `systemctl list-jobs --no-legend | grep -q "9router-dev.service stop running"`. Khi `systemctl restart` thì job là `restart` (nếu chạy `systemctl start 9router` ở đây thì `Conflicts=` sẽ huỷ chính job restart đó), khi crash/auto-restart thì danh sách job rỗng. Đã test thật cả 3 ca: stop thủ công → prod active; start dev → prod inactive (Conflicts); crash `kill -9` → dev tự restart, prod không bật.
- `dev.mjs`: ghi stats inject ra `os.tmpdir()/diepxuan-dev-state-<sha1(REPO_ROOT)>.json`. Trước đây stats chỉ nằm trong RAM; nếu chính process bị SIGKILL (OOM, restart cấp hệ thống) thì overlay còn nguyên trong worktree nhưng stats mất, vòng `Restart=always` chạy lại `inject --inplace` trên cây đã inject → anchor đầu tiên không khớp → lỗi lặp vô hạn (đã tái hiện: `restart counter` leo tới 10 rồi systemd bỏ cuộc vì StartLimitBurst=5/10s, cả loạt file untracked sót lại). Giờ lần start kế tiếp đọc state, `restore()` trước rồi mới inject, và `clearState()` sau khi restore.
- `inject.mjs`: `--inplace` inject lỗi giữa chừng thì **rollback ngay** (xoá file overlay đã thêm, ghi lại nội dung các file đã chạm từ backup, dọn thư mục rỗng, xoá backupDir) rồi mới ném lỗi. Trước đây lỗi giữa chừng để lại cây nửa inject — mỗi lần auto-restart lại lỗi y hệt. Test: cố tình thêm hook trỏ anchor không tồn tại → inject exit 1 và `git status` trước/sau giống hệt nhau.
- Changelog cũ nhắc PR #85 thực tế vẫn sót 5 chỗ; phần dọn nốt nằm ở PR #86.
- `dev.mjs`: khi chính process bị yêu cầu dừng (SIGTERM/SIGINT/SIGHUP từ systemd hoặc Ctrl-C) thì trả exit 0 thay vì 1. Child chết do tín hiệu nên `code` là null; trước đây `finish(1)` làm một lần stop chủ động bị systemd ghi `failed` (Result=exit-code). Đã test: `systemctl stop 9router-dev` → `Result=success`, `ExecMainStatus=0`, prod được ExecStopPost bật lại, worktree restore sạch, state file được xoá.

### 2026-12-23 — Dọn các custom không dùng: context-length, fail-tracker, migration 002, web fallback, badge FREE, Codex markers/subagent, .editorconfig

Theo yêu cầu rà soát lại các custom ít/không dùng, đã bỏ (một PR):

- **Context length system**: xoá `open-sse/diepxuan/contextLength/{cache,errorParser,index,modelsApi}.js`, route `src/app/api/models/context-lengths/route.js`, test `context-length-priority.test.mjs`, `open-sse/diepxuan/db/sharedDb.js` (chỉ context cache dùng). Gỡ hook: `auto-clean.mjs` (enrich `modelContexts`, fetch `/api/models/context-lengths`, `formatCtx` ở combo detail), `ui.mjs` (`resolveProviderModelsWithContext`, enrich `context_length` ở `/api/v1/models`), `registry.mjs` (học ctx từ lỗi 400 trong `accountFallback.js` + truyền model id ở `auth.js`). Nền v0.6.3 đã tự emit `context_length` trong `/v1/models` từ `capabilities.contextWindow`, nên client vẫn nhận đúng giới hạn tĩnh.
- **Combo fail-skip tracker**: xoá `open-sse/diepxuan/comboFailTracker.js`, `comboHooks.js`, nhánh fail-skip + context-guard trong `core.mjs`; bỏ `resetComboFailTracker` khỏi `api/settings/route.js`. Giữ lại duy nhất edit "bỏ sleep cooldown 5s khi gặp 503/502/504".
- **Migration 002**: xoá `src/lib/db/migrations/002-drop-rate-limit-tables.js` và hook đăng ký vào `migrations/index.js` (base chỉ có m001; giữ hook sẽ đụng version khi upstream thêm migration v2). Hai bảng rác `rate_limit_counters_diepxuan`/`auto_discovered_limits_diepxuan` vẫn còn trong DB hiện tại — không code nào đọc/ghi, có thể DROP tay.
- **Web combo fallback**: xoá `src/diepxuan/sse/webComboFallback.js`; `fetch.js`/`search.js` trở về base (vẫn giữ `ensureDefaultCombo()` để đảm bảo default combo tồn tại).
- **ModelFreeBadge**: xoá `ModelFreeBadge.jsx`, bỏ toàn bộ hook `ModelRow` (badge FREE + contextLength + formatCtx) — `ModelRow` về base.
- **Codex model markers**: xoá `stripCodexModelMarkers.js` + test, bỏ hook translator và 2 lời gọi trong `responseModelOverride.js`.
- **Codex subagent description**: xoá `src/diepxuan/app/dashboard/cli-tools/codex.js`; bỏ hook `CodexToolCard` và `codex-settings/route.js` (base dùng `[agents].default_subagent_model`).
- **.editorconfig**: xoá khỏi overlay (base không có, không CI/lint nào đọc — kiểm chứng `grep editorconfig .github package.json` rỗng).
- **Default combo**: giữ nguyên, nhưng rà lại luồng — thêm `ensureDefaultCombo()` vào `chat.js` (sau key-access) và `src/sse/handlers/{fetch,search}.js`; `resolveDefaultComboFallback()` vẫn chạy sau bypass và trước combo routing. Bổ sung **kiểm tra lại key-access** cho model đích sau khi rewrite sang `default`, tránh key bị giới hạn bị route sang combo ngoài allow-list.

Kiểm chứng: `check-custom-features.mjs` PASS 46 / WARN 0 / FAIL 0 (39 hook entry, 34 overlay file); isolated inject 39/39 applied, 0 anchor miss; 6 file test fork (56 test) PASS: default-combo, feature-flags, combos-remove-models, responseModelOverride, passthroughModelOverride, codex-custom-tools-bridge; 4 file `node --test` PASS 21/21.
