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
| AIHubMix / ZenMux / LLMGateway (fork-only, upstream chưa có) | `open-sse/diepxuan/registry/aihubmix.js`, `zenmux.js`, `llmgateway.js` |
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
| next.config allowedDevOrigins (`localhost`, `9router.diepxuan.corp`, `10.0.0.101`) | `next.config.mjs` |
| Fork local-only paths trong `.gitignore` (`memory/`, `.openclaw/`, `scripts/sync.sh`) | `.gitignore` |
| CI/CD pipeline (check → inject → build app → build CLI → publish → restore) | `.github/workflows/build-and-deploy.yml` |
| Governance files | `diepxuan/governance/*.md` |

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

Chạy: `node --test tests/unit/<file>.mjs` hoặc `npx vitest run unit/<file>.test.js` trong `tests/`.

## Smoke test nhanh

- Proxy: `curl http://localhost:3000/api/health`
- Combo: mở `/dashboard/combos` — `default` đầu list, không nút Delete, không đổi được tên
- Gọi `/v1/chat/completions` với model không tồn tại → log `Invalid model format, using default combo`, chạy `default`
- `/v1/models`: `context_length` lấy từ base (capabilities) — không còn custom context-length layer
- `/api/models/context-lengths` → 404 (đã bỏ)

## Lịch sử thay đổi

### 2026-12-23 — Dọn các custom không dùng (PR #88)

Đã xoá khỏi fork layer: context-length system, combo fail-skip tracker, migration 002 drop rate-limit tables, web combo fallback, ModelFreeBadge + toàn bộ hook ModelRow, stripCodexModelMarkers, Codex subagent description, `.editorconfig`, sharedDb, route `/api/models/context-lengths` + test.

### 2026-12-23 — Dọn tiếp các custom trùng base/không dùng (PR #89)

- Xoá toàn bộ override registry trùng base upstream: `tokenrouter.js`, `qoder.js`, `gemini.js`, `kilocode.js`, `groq.js`, `openai.js` (+ `executors/groq.js`, `transformers/stripGroqIncompatible.js`, test gemini/openai fork registry, `public/providers/tokenrouter.png`, hook capabilities Groq). Các provider giờ lấy registry base.
- Xoá error observability (`error.js` 4 edit + `chatCore.js` 2 edit: `errorBody`, `errorType`, `errorCode`, `messageCount`, `body`) — không consumer nào đọc, và `saveRequestDetail` không nhận tham số thứ 2 nên `messageCount` chưa bao giờ được lưu.
- Xoá hook `aihubmix` trong `testUtils.js` (đi cùng override provider fork-only đã bỏ).
- `hasFree: true` (metadata chết, không consumer) xoá khỏi `aihubmix.js`, `llmgateway.js`, `zenmux.js`.
- `allowedDevOrigins`: giữ `localhost`, `9router.diepxuan.corp`, `10.0.0.101`; bỏ `10.0.0.122`.
- Manifest viết lại: 8 feature → 7 feature, 25 overlay file, không trùng lặp claim, bỏ documentedFiles không có hook nào chạm.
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

## Ghi chú merge/rebase

- PR chỉ tạo trên `diepxuan/9router`, không lên upstream `decolua/9router`.
- Không push trực tiếp main/master.
- Không sửa base file upstream ngoài CI workflow; mọi custom đi qua overlay/hooks.
