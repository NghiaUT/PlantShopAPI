# Project Progress — PlantShop API

> **Mục đích:** Lưu giữ trạng thái triển khai sống (Live Status) và nhật ký xuyên suốt các phiên làm việc. Mọi AI Agent và lập trình viên **bắt buộc đọc file này đầu tiên** trước khi bắt đầu một task mới và **cập nhật ngay sau khi hoàn thành task**.
> **Tham chiếu:** [docs/planning/task.md](./docs/planning/task.md) | [docs/planning/implementation-plan.md](./docs/planning/implementation-plan.md) | [AGENTS.md](./AGENTS.md)

---

## 1. Live Status Dashboard

| Hạng mục | Trạng thái hiện tại |
| :--- | :--- |
| **Phase hiện tại** | Chuẩn bị bước vào **Phase 1 — Core MVP (Stage 1.1)** |
| **Milestone mục tiêu** | **M1 (17/12/2026)** |
| **Tiến độ Docs & Planning** | `100%` (Hoàn tất `docs/requirements/`, `docs/architecture/`, `docs/planning/`, `README.md`, `progress.md`, `AGENTS.md`) |
| **Tiến độ Implementation Tasks** | `1 / 33` (`T-101` hoàn thành; còn `T-102`..`T-306`) |
| **Task tiếp theo (Next Unblocked)** | **`T-102`** — Thiết lập `docker-compose.yml` & `Dockerfile` (hoặc **`T-103`** — Common Infrastructure, Swagger `/docs` & `GET /health`) |
| **Blockers / Open Decisions** | Không có |
| **Cập nhật lần cuối** | `2026-12-04` |

---

## 2. Session Log (Mới nhất lên trên)

### [2026-12-04] — Hoàn thành Task T-101 (Khởi tạo NestJS, TypeScript, ESLint/Prettier & env.validation)
- **Task đã xử lý:** `T-101` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - Cấu hình dự án: `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `nest-cli.json`, `.prettierrc`, `.prettierignore`, `eslint.config.mjs`, `test/jest-e2e.json`, `.env.example` (đủ biến P1–P3), cập nhật `.gitignore`.
  - Mã nguồn đã hoàn thiện: `src/config/env.validation.ts` (`EnvironmentVariables`, `formatValidationErrors`, `validateEnv`), `src/app.module.ts`, `src/main.ts`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`, đã tạo `dist/main.js`)
  - `npm.cmd test -- --passWithNoTests`: Pass (exit code `0`, `No tests found`)
  - `validateEnv` (`dist/config/env.validation.js`): Pass (báo lỗi rõ khi thiếu biến bắt buộc; parse `PORT=3000` thành `number` và `AUTO_SEED='false'` thành `boolean false`).
  - `npm run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - Trên Windows PowerShell, `npm.ps1` bị chặn ExecutionPolicy nên cần dùng `npm.cmd` (hoặc bật ExecutionPolicy phù hợp).
- **Bước kế tiếp:** Thực hiện **`T-102`** (`docker-compose.yml` & `Dockerfile`) hoặc **`T-103`** (Common Infrastructure, Swagger `/docs` & `GET /health`).

### [2026-12-04] — Hoàn tất bộ tài liệu Requirements, Architecture, Planning & Governance
- **Task đã xử lý:** Khởi tạo toàn bộ khung tài liệu chuẩn trước khi code (Pre-implementation Docs).
- **Thay đổi chính:**
  - `docs/requirements/`: `functional-requirements.md` (`FR-001`..`FR-028`), `non-functional-requirements.md` (`NFR-001`..`NFR-015`), `business-rules.md` (`BR-001`..`BR-028` + Error Code Registry).
  - `docs/architecture/`: `architecture.md` (11 domain modules + 3 pure services + transaction/event/cron boundaries), `data-model.md` (ERD 10 bảng + 13 Enum + indexes), `api-specification.md` (41 endpoints + `/docs` + `/uploads/*`), `technical-decisions.md` (`ADR-001`..`ADR-014`).
  - `docs/planning/`: `implementation-plan.md`, `task.md` (`T-101`..`T-306`), `test-plan.md` (`IT-01`..`IT-04` + table-driven unit tests).
  - Root governance: `README.md`, `progress.md`, `AGENTS.md`.
- **Kiểm chứng đã chạy:** Đối chiếu chéo toàn bộ tài liệu với `docs/PRD.md` (không có tính năng Out-of-Scope V1 lọt vào thiết kế).
- **Lưu ý cho phiên sau:** Dự án chưa khởi tạo mã nguồn (`package.json`, `src/`, `Dockerfile`). Bắt đầu code từ `T-101` → `T-102` → `T-103`.
- **Bước kế tiếp:** Thực hiện **`T-101`** (Khởi tạo NestJS project, `.env.example` & `env.validation.ts`).

---

## 3. Template cập nhật cho các phiên sau (Copy & Dán lên đầu mục 2)

```markdown
### [YYYY-MM-DD] — <Tiêu đề ngắn gọn của phiên làm việc>
- **Task đã xử lý:** `T-xxx` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có/Không)
- **Thay đổi chính:**
  - <Module / File đã tạo hoặc sửa>
- **Kiểm chứng đã chạy:**
  - `npm run lint`: <Pass / Fail / Chưa chạy>
  - `npm run build`: <Pass / Fail / Chưa chạy>
  - `npm test` / `npm run test:cov`: <Kết quả thực tế, % coverage nếu có>
  - `npm run test:e2e` / `docker compose`: <Kết quả thực tế nếu có>
- **Quyết định / Lưu ý cho phiên sau:**
  - <Vấn đề tồn đọng, lưu ý kỹ thuật hoặc blocker nếu có>
- **Bước kế tiếp:** Thực hiện **`T-yyy`** (<Tên ngắn gọn của task tiếp theo>).
```
