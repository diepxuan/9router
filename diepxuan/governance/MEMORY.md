# MEMORY.md - Bộ nhớ Chiến lược 9Router

> Chỉ MAIN SESSION mới được đọc file này. Các session thông thường chỉ ghi vào nhật ký hàng ngày.

---

## 1. Trạng thái dự án

| Thuộc tính | Giá trị |
|------------|---------|
| Kho lưu trữ | `diepxuan/9router` (fork) |
| Nền | upstream `v0.6.3` + lớp overlay fork (`diepxuan/overlay/**`, `diepxuan/hooks/*.mjs`) |
| Dashboard | `http://9router.diepxuan.corp:3000/` |
| Triển khai | `9router.service` (prod), `9router-dev.service` (dev, overlay inject tại chỗ) |

---

## 2. Runtime đặc thù (do Sếp chỉ định)

| Mục | Giá trị / Quyết định |
|-----|---------------------|
| Cổng Proxy | **3000** (Sếp chỉ định; upstream mặc định 20128) |
| Timeout stall | 30 giây |
| DATA_DIR | `~/.9router` |
| SQLite backend | `better-sqlite3` -> `node:sqlite` (Node >= 22.5) -> `sql.js` (cuối cùng) |
| Service | stop `9router-dev` → `ExecStopPost` bật lại `9router`; start dev → prod bị `Conflicts` tắt |

Mô tả chung về kiến trúc (RTK / Fallback / Multi-account / Format Translation): xem [SOUL.md §4](./SOUL.md#4-chuyên-môn-dự-án).

---

## 3. Provider trong fork layer (cập nhật 2026-12-23)

| Provider | Trạng thái fork layer |
|----------|----------------------|
| AIHubMix / ZenMux / LLMGateway / FreeAI | Provider fork-only (upstream chưa có), định nghĩa trong `open-sse/diepxuan/registry/` |
| Agnes | Chỉ thêm image models; chat models lấy từ base |
| NVIDIA | Refresh catalog free + clean tool ids + param hooks |
| MiniMax / MiniMax-CN | `stripBuiltinTools` config cho Codex CLI |

Các provider còn lại (gemini, groq, kilocode, openai, qoder, tokenrouter, …) dùng registry của base upstream — không còn override fork.

---

## 4. Nợ kỹ thuật (Technical Debt)

| Vấn đề | Trạng thái | Ghi chú |
|-------|--------|-------|
| CHANGELOG bị ngắt quãng | Không còn áp dụng | Fork dùng `diepxuan/docs/CUSTOM-FEATURES-MERGE-CHECKLIST.md` làm changelog duy nhất (AGENTS.md §7). |
| Workspace `.git` read-only | Đã ghi nhận | `.git` mount `ro` trong môi trường dev hiện tại — thao tác tạo nhánh/commit cần Sếp phê duyệt. Xem `TOOLS.md §13`. |
| Custom không dùng đã dọn | Đã xử lý (2026-12-23, PR #88/#89) | Xoá context-length, fail-skip tracker, migration 002, web combo fallback, badge FREE, Codex markers/subagent, `.editorconfig`, sharedDb, error observability, các override provider trùng base (gemini/groq/kilocode/openai/qoder/tokenrouter), `hasFree` chết. |

---

## 5. Bài học kinh nghiệm

- Nén RTK phải kiểm tra kỹ trước khi merge — sai = mất token.
- Logic Fallback cần unit test chặt chẽ; không drop request.
- Trước khi thêm custom: xác định consumer thật (log/DB/route) để tránh feature chết.
- Override file base gây nợ khi upstream cập nhật — ưu tiên spread base hoặc hook nhỏ.

---

*MEMORY.md được cập nhật bởi MAIN SESSION. Các session thông thường không đọc/ghi file này.*

## 6. Cập nhật gần đây

| Ngày | Sự kiện |
|------|---------|
| 2026-12-24 | PR #90: thêm provider FreeAI (freeai.com) + 8 model free + capabilities; DB connection node chuyển sang `freeai`. |
| 2026-12-23 | PR #89: dọn tiếp custom trùng base + tài liệu + manifest + DB + `hasFree`. |
| 2026-12-23 | PR #88: dọn context-length, fail-tracker, migration 002, web fallback, badge FREE, Codex markers/subagent, `.editorconfig`. |
| 2026-12-23 | PR #85/#86: xoá custom console-log còn sót + fix CI. |
| 2026-12-23 | PR #87: vòng đời service dev (`ExecStopPost`, rollback inject, dev state file). |
| 2026-12-22 | PR #78: chuyển fork sang kiến trúc overlay build-time (`diepxuan/overlay/**` + hooks). |
| 2026-08-09 | PR #74: default LLM combo + fallback cho model không resolve. |
| 2026-08-07 | PR #73: disable model cascade xoá khỏi combos + đổi tên combo fan-out reference. |
| 2026-08-06 | PR #68/#70/#71: bỏ rate-limit engine, migration drop bảng rác, bỏ MiMo 441. |
| 2026-07-24 | PR #52/#53/#54: NVIDIA tool id sanitizer, strip `text`, strip builtin tools. |
| 2026-07-23 | PR #51: i18n vi combos. |
| 2026-07-21 | PR #44: tách SOUL/IDENTITY/USER/TOOLS single source of truth. |

### Phiên bản sau merge
- main: nền upstream v0.6.3 + overlay fork; `diepxuan/scripts/check-custom-features.mjs` PASS
