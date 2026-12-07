# Project Progress — PlantShop API

> **Mục đích:** Lưu giữ trạng thái triển khai sống (Live Status) và nhật ký xuyên suốt các phiên làm việc. Mọi AI Agent và lập trình viên **bắt buộc đọc file này đầu tiên** trước khi bắt đầu một task mới và **cập nhật ngay sau khi hoàn thành task**.
> **Tham chiếu:** [docs/planning/task.md](./docs/planning/task.md) | [docs/planning/implementation-plan.md](./docs/planning/implementation-plan.md) | [AGENTS.md](./AGENTS.md)

---

## 1. Live Status Dashboard

| Hạng mục | Trạng thái hiện tại |
| :--- | :--- |
| **Phase hiện tại** | Phase 1 — Core MVP (Hoàn thành Stage 1.1–1.2, chuẩn bị Stage 1.3) |
| **Milestone mục tiêu** | **M1 (17/12/2026)** |
| **Tiến độ Docs & Planning** | `100%` (Hoàn tất `docs/requirements/`, `docs/architecture/`, `docs/planning/`, `README.md`, `progress.md`, `AGENTS.md`) |
| **Tiến độ Implementation Tasks** | `4 / 33` (`T-101`, `T-102`, `T-103`, `T-104` hoàn thành) |
| **Task tiếp theo (Next Unblocked)** | **`T-105`** — Implement `UsersModule` (`User` entity & `GET /users/me`) |
| **Blockers / Open Decisions** | Không có |
| **Cập nhật lần cuối** | `2026-12-07` |

---

## 2. Session Log (Mới nhất lên trên)

### [2026-12-07] — Hoàn thành Task T-104 (TypeORM Config & Migration P1 InitPhase1Schema) & Nghiệm thu runtime T-102
- **Task đã xử lý:** `T-104`, `T-102` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - Cài đặt `@nestjs/typeorm`, `typeorm@^0.3.20`, `pg`, `typeorm-naming-strategies`, `dotenv`, `@types/pg` (cùng `cors`, `@types/cors`) và bổ sung các script `typeorm`, `migration:run`, `migration:revert`, `migration:show` trỏ tới `dist/config/typeorm.config.js` trong `package.json`.
  - Tạo `src/common/enums/database.enums.ts` (10 Enum Phase 1 + `PG_ENUM_NAMES`).
  - Tạo `src/config/typeorm.config.ts` (`SnakeNamingStrategy`, `synchronize: false`, `buildTypeOrmOptions`, `AppDataSource` duy nhất cho TypeORM CLI).
  - Triển khai `src/database/migrations/1765114800000-InitPhase1Schema.ts`: 10 PostgreSQL ENUM types, 7 bảng P1 (`users`, `refresh_tokens`, `categories`, `products`, `product_images`, `orders`, `order_items`) kèm cột nullable/default cho P2–P3, ràng buộc `PK`/`UNIQUE`/`CHECK`/`FK (ON DELETE RESTRICT/CASCADE)` và 6 B-Tree indexes (bao gồm `idx_orders_vnpay_expiry`).
  - Gắn `TypeOrmModule.forRootAsync` trong `src/app.module.ts`, cập nhật `src/modules/health/health.service.ts` chạy `SELECT 1` qua `@Optional() @InjectDataSource()` (ném `ServiceUnavailableException` khi DB lỗi), và tạm comment `npm run seed` trong `docker-entrypoint.sh` chờ `T-116`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, 0 errors)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd test -- --passWithNoTests`: Pass (exit code `0`, `No tests found`)
  - `docker compose` & `GET /health`: Người dùng đã chạy Docker Compose và kiểm chứng `migration:run` + endpoint `/health` thành công (nghiệm thu hoàn tất `T-102` và `T-104`).
- **Quyết định / Lưu ý cho phiên sau:**
  - Nhớ mở lại dòng `npm run seed` trong `docker-entrypoint.sh` khi triển khai `T-116`.
  - `src/modules/health/health.service.ts`: nhánh `!this.dataSource || !this.dataSource.isInitialized` hiện trả về `{ status: 'error', database: 'not_configured' }` với HTTP `200`; có thể cân nhắc ném `ServiceUnavailableException` nếu muốn fail healthcheck ngay khi `DataSource` chưa khởi tạo.
- **Bước kế tiếp:** Thực hiện **`T-105`** (Implement `UsersModule` — `User` entity & `GET /users/me`).

### [2026-12-07] — Hoàn thành Task T-103 (Common Infrastructure, Swagger /docs & GET /health)
- **Task đã xử lý:** `T-103` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - Cài `helmet`, `@nestjs/swagger`, `cors`, `@types/cors`.
  - Hoàn thiện `src/common/`: `constants/{error-codes.ts (29 mã lỗi),pagination.constants.ts}`, `dto/pagination-query.dto.ts`, `decorators/{transform-boolean.decorator.ts,bypass-envelope.decorator.ts}`, `exceptions/app.exception.ts`, `pipes/{validation.pipe.ts,parse-uuid.pipe.ts}`, `transformers/bigint.transformer.ts`, `interceptors/transform-response.interceptor.ts`, `filters/all-exceptions.filter.ts`.
  - Hoàn thiện `src/modules/health/{health.controller.ts,health.service.ts,health.module.ts}`, đăng ký `APP_INTERCEPTOR` / `APP_FILTER` trong `src/app.module.ts` và cấu hình `helmet`, CORS, `/api/v1` (exclude `GET /health`), `/uploads/*`, Swagger `/docs` (có `addBearerAuth()`) trong `src/main.ts`.
  - Tái sử dụng `@TransformBoolean()` và chuẩn hóa format thông báo lỗi trong `src/config/env.validation.ts`.
  - Audit & sửa lỗi trước commit: sửa `bigintTransformer.from` (parse `Number` trước khi `isSafeInteger`), thêm `return;` ở nhánh bypass `vnpay-ipn` của `AllExceptionsFilter`, sửa đường dẫn Swagger từ `/api` sang `/docs` + `.addBearerAuth()`, và xử lý sạch 7 lỗi ESLint.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, 0 errors)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd test -- --passWithNoTests`: Pass (exit code `0`, `No tests found`)
  - Smoke test runtime (`dist/main.js`): `bigintTransformer` OK; `GET /health` trả `200` envelope; `GET /docs-json` trả `200` OpenAPI 3.0.0 có `bearer`; `GET /api/v1/non-existent` trả `404 NOT_FOUND` ẩn stack trace; `AllExceptionsFilter` bypass `/api/v1/payments/vnpay-ipn` trả `200 { RspCode: '99' }`.
- **Quyết định / Lưu ý cho phiên sau:**
  - `T-102` đã commit file Docker (`b91b67b`), giữ `[ ]` trong `task.md` để nghiệm thu chạy thật `docker compose up --build` ngay sau khi hoàn thành `T-104` (`migration:run` + `SELECT 1` trên `HealthService`).
- **Bước kế tiếp:** Thực hiện **`T-104`** (Cấu hình TypeORM `SnakeNamingStrategy`, `synchronize: false` & Migration P1 `InitPhase1Schema`).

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
