# PlantShop API — Hệ thống E-Commerce Cây Cảnh

Backend RESTful API cho nền tảng thương mại điện tử cây cảnh (**PlantShop API**). Bên cạnh các luồng lõi của một hệ thống thương mại điện tử (xác thực JWT, danh mục/sản phẩm, upload ảnh, quản lý đơn hàng COD), hệ thống tích hợp **thuật toán gợi ý cây theo điều kiện không gian sống** (`US-10`) và **gợi ý phụ kiện chậu/đất đi kèm** (`US-12`).

---

## 1. Tech Stack

### Đang sử dụng thực tế (Phase 1 — Core MVP)

- **Framework:** NestJS 12 (TypeScript strict)
- **ORM & Database:** TypeORM 0.3 (`synchronize: false`, `SnakeNamingStrategy`) + PostgreSQL 16
- **Xác thực & Bảo mật:** JWT (`@nestjs/jwt`, `bcryptjs`), Atomic Refresh Token Rotation (SHA-256 + reuse detection), `helmet`, `@nestjs/throttler` (`10 req/phút/IP` cho `login`/`register`), `class-validator` / `class-transformer`
- **Upload & Lưu trữ ảnh:** Multer (kiểm tra magic bytes JPEG/PNG/WebP, giới hạn `5MB`, lưu trên Docker Volume, phục vụ qua `/uploads/*`)
- **Tác vụ định kỳ:** `@nestjs/schedule` (cron dọn refresh token hết hạn `0 3 * * *`)
- **Tài liệu API:** Swagger / OpenAPI 3.0 tại `/docs` (OpenAPI JSON tại `/docs-json`)
- **Đóng gói, CI & Kiểm thử:** Docker Compose, GitHub Actions CI (`format:check`, `lint`, `build`, `test:cov`), Jest + Supertest (Unit Test `>= 70%` & Integration/E2E Test trên PostgreSQL thật)

### Lộ trình mở rộng (Chưa triển khai)

- **Phase 2 (`P2`):** `@nestjs/event-emitter` (sự kiện `product.restocked`), VNPay Sandbox + IPN idempotent, Expiry Cron & CLI `vnpay:mock-ipn`
- **Phase 3 (`P3`):** Google OAuth 2.0, Mailpit SMTP (xác thực email)

---

## 2. Phân kỳ triển khai & Trạng thái hiện tại

| Giai đoạn                                    | Mục tiêu                                                                                                                                                                                                                                                       | Mốc bàn giao        | Trạng thái                                       |
| :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------ | :----------------------------------------------- |
| **Phase 1 — Core MVP (`M`)**                 | Hạ tầng NestJS + Docker, Auth (JWT + Atomic Refresh Rotation), Categories, Uploads, Products + Search không dấu, Gợi ý cây (`US-10`) & phụ kiện (`US-12`), Orders COD + State Machine, Seed Data, Unit Test `>= 70%` + Integration Test P1 (`IT-01`..`IT-03`). | **M1 (17/12/2026)** | **Hoàn thành (`18/18` tasks: `T-101`..`T-118`)** |
| **Phase 2 — Trải nghiệm & Thanh toán (`S`)** | Reviews (`US-13`, `US-18`) → Wishlist & Back-in-Stock Notifications (`US-11`) → VNPay Sandbox, IPN idempotent, Expiry Cron & CLI `vnpay:mock-ipn` (`US-07`).                                                                                                   | **M2 (24/12/2026)** | Chưa triển khai (tiếp theo: **`T-201`**)         |
| **Phase 3 — Mở rộng (`C`)**                  | Green Points (`US-14`), Google OAuth 2.0 (`US-08`), Email Verification + Mailpit (`US-09`), regression & fresh Docker build.                                                                                                                                   | **M3 (31/12/2026)** | Chưa triển khai (`T-301`..`T-306`)               |

### Các nhóm endpoint Phase 1 hiện có (`22` paths trên `/docs`)

| Nhóm                           | Endpoints chính                                                                                                                                                                                            |
| :----------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Health**                     | `GET /health` _(bypass `/api/v1`)_                                                                                                                                                                         |
| **Auth**                       | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`                                                                                           |
| **Users**                      | `GET /api/v1/users/me`                                                                                                                                                                                     |
| **Categories**                 | `GET /api/v1/categories`, `GET/POST /api/v1/admin/categories`, `PATCH/DELETE /api/v1/admin/categories/:id`                                                                                                 |
| **Uploads**                    | `POST /api/v1/uploads/products`, `GET /uploads/*` _(static, bypass `/api/v1`)_                                                                                                                             |
| **Products & Recommendations** | `GET /api/v1/products`, `POST /api/v1/products/recommend`, `GET /api/v1/products/:id`, `GET/POST /api/v1/admin/products`, `GET/PATCH /api/v1/admin/products/:id`, `PATCH /api/v1/admin/products/:id/stock` |
| **Orders (COD)**               | `POST/GET /api/v1/orders`, `GET /api/v1/orders/:id`, `PATCH /api/v1/orders/:id/cancel`, `GET /api/v1/admin/orders`, `GET /api/v1/admin/orders/:id`, `PATCH /api/v1/admin/orders/:id/status`                |

---

## 3. Sơ đồ tài liệu dự án (Documentation Map)

| Tài liệu                                                                                               | Vai trò                                                                                         |
| :----------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| [docs/PRD.md](./docs/PRD.md)                                                                           | Tài liệu yêu cầu sản phẩm gốc (**Source of Truth cao nhất**)                                    |
| [docs/requirements/functional-requirements.md](./docs/requirements/functional-requirements.md)         | 28 yêu cầu chức năng (`FR-001`..`FR-028`), ma trận phân quyền & truy vết `US-01`..`US-19`       |
| [docs/requirements/non-functional-requirements.md](./docs/requirements/non-functional-requirements.md) | 15 nhóm yêu cầu phi chức năng (`NFR-001`..`NFR-015`): bảo mật, concurrency, testing, vận hành   |
| [docs/requirements/business-rules.md](./docs/requirements/business-rules.md)                           | 28 quy tắc nghiệp vụ (`BR-001`..`BR-028`), State Machine 18 dòng, bảng `RspCode` VNPay & mã lỗi |
| [docs/architecture/architecture.md](./docs/architecture/architecture.md)                               | Kiến trúc Modular Monolith, cấu trúc `src/`, Pure Services, Transaction & Event boundaries      |
| [docs/architecture/data-model.md](./docs/architecture/data-model.md)                                   | ERD 10 bảng, 13 Enum, ràng buộc PostgreSQL, Indexing & Seed specification                       |
| [docs/architecture/api-specification.md](./docs/architecture/api-specification.md)                     | Hợp đồng REST API đầy đủ cho toàn bộ endpoints & Unified Response Envelope                      |
| [docs/architecture/technical-decisions.md](./docs/architecture/technical-decisions.md)                 | 14 Architecture Decision Records (`ADR-001`..`ADR-014`)                                         |
| [docs/planning/implementation-plan.md](./docs/planning/implementation-plan.md)                         | Lộ trình 4 tuần & thứ tự triển khai từng Stage                                                  |
| [docs/planning/task.md](./docs/planning/task.md)                                                       | Danh sách 33 task (`T-101`..`T-306`), dependencies & acceptance criteria                        |
| [docs/planning/test-plan.md](./docs/planning/test-plan.md)                                             | Chiến lược kiểm thử Unit, Integration concurrency (`IT-01`..`IT-04`) & Exit Criteria            |
| [progress.md](./progress.md)                                                                           | Theo dõi tiến độ & nhật ký xuyên suốt các phiên làm việc                                        |
| [AGENTS.md](./AGENTS.md)                                                                               | Trung tâm điều phối AI Agent, Coding Conventions & Guardrails                                   |

---

## 4. Hướng dẫn Cài đặt & Chạy dự án

### 4.1. Yêu cầu môi trường

- **Node.js** `>= 20 LTS` (khuyến nghị **Node.js 22**, khớp `Dockerfile` và GitHub Actions CI) & **npm**
- **Docker** & **Docker Compose v2**

### 4.2. Biến môi trường

Sao chép [`.env.example`](./.env.example) thành `.env` và điền giá trị phù hợp:

```bash
cp .env.example .env
```

- **Phase 1 (được validate khi khởi động qua `src/config/env.validation.ts`):**
  - `NODE_ENV` (`development` | `production` | `test`, mặc định `development`)
  - `PORT` (mặc định `3000`)
  - `TZ` (mặc định `Asia/Ho_Chi_Minh`)
  - `DATABASE_URL` (bắt buộc, ví dụ `postgresql://plantshop:plantshop@localhost:5432/plantshop`)
  - `CORS_ORIGINS` (mặc định `*`)
  - `AUTO_SEED` (`true` | `false`, mặc định `false`)
  - `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (bắt buộc và **phải khác nhau**)
  - `JWT_ACCESS_EXPIRES` (mặc định `15m`) & `JWT_REFRESH_EXPIRES` (mặc định `1d`)
  - `PUBLIC_BASE_URL` (bắt buộc, ví dụ `http://localhost:3000`)
  - `UPLOAD_DIR` (bắt buộc, ví dụ `./uploads`)
- **Docker Compose (tùy chọn):**
  - `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` (mặc định `plantshop`)
- **Phase 2 — VNPay Sandbox (tùy chọn ở P1):**
  - `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `VNP_URL`, `VNP_RETURN_URL`
- **Phase 3 — Google OAuth 2.0 & Mailpit SMTP (tùy chọn ở P1–P2):**
  - `SMTP_HOST`, `SMTP_PORT`, `GOOGLE_CLIENT_ID`

### 4.3. Chạy bằng Docker Compose

Đảm bảo đã tạo file `.env` (service `api` đọc `env_file: .env`):

```bash
# Khởi động 2 service hiện có: postgres (16-alpine) và api (tự chạy migration:run và AUTO_SEED=true)
docker compose up --build
```

> Lưu ý: Service `mailpit` (SMTP `1025` + UI `8025`) sẽ được bổ sung ở Phase 3 (`T-303`).

- **API Base URL:** `http://localhost:3000/api/v1` _(hoặc cổng theo `PORT`)_
- **Swagger UI:** `http://localhost:3000/docs`
- **OpenAPI JSON:** `http://localhost:3000/docs-json`
- **Healthcheck:** `GET http://localhost:3000/health`
- **Static Uploads:** `http://localhost:3000/uploads/<key>`

### 4.4. Chạy local (Development)

```bash
# 1. Cài dependencies và tạo .env
npm ci
cp .env.example .env

# 2. Khởi động PostgreSQL
docker compose up -d postgres

# 3. Build, chạy migrations và seed data
npm run build
npm run migration:run
npm run seed

# 4. Chạy dev server (watch mode)
npm run start:dev
```

### 4.5. Migration & Seed Data thủ công

```bash
# Build dự án trước khi chạy migration/seed (các script chạy trên thư mục dist/)
npm run build

# Quản lý database migrations (synchronize luôn đặt false)
npm run migration:run
npm run migration:show
npm run migration:revert

# Chạy seed data idempotent (hoặc đặt AUTO_SEED=true khi chạy Docker)
npm run seed

# Xóa sạch dữ liệu cũ rồi seed lại từ đầu
npm run seed -- --reset
```

**Dữ liệu seed mặc định** (idempotent — chạy lặp không nhân đôi và **không** ghi đè `stock`/`price`/ảnh sản phẩm đã được Admin chỉnh sửa):

- **3 tài khoản mẫu** (mật khẩu chung `PlantShop@123`):
  - **Admin:** `admin@plantshop.local`
  - **Customer 1** (`63` `greenPoints`, có sẵn **3 đơn `DELIVERED/PAID` COD** để test Review `US-13`): `customer1@plantshop.local`
  - **Customer 2:** `customer2@plantshop.local`
- **5 danh mục**, **40 sản phẩm** (`30 PLANT`, `4 POT`, `3 SOIL_FERTILIZER`, `3 MEDICINE`) và **130 ảnh mẫu** trong `src/database/seeds/assets/` (tự copy vào `${UPLOAD_DIR}/products/`).

### 4.6. Kiểm thử & Chất lượng mã nguồn

```bash
# Kiểm tra định dạng, lint và build
npm run format:check
npm run lint
npm run build

# Unit Tests & Coverage (17 suites, 706 tests; ngưỡng >= 70% lines và statements)
npm test
npm run test:cov

# Integration / E2E Tests trên PostgreSQL thật (3 suites, 17 tests: IT-01..IT-03, auth/upload security & M1 acceptance)
# Yêu cầu PostgreSQL đã chạy và đã chạy migration:run
npm run test:e2e
```

_(Trên Windows PowerShell nếu bị chặn execution policy, thay `npm` bằng `npm.cmd`.)_

> **Kế hoạch Phase 2 (chưa có trong `package.json` hiện tại):** Kịch bản E2E `IT-04` (VNPay IPN idempotent, `T-209`) và CLI giả lập IPN `npm run vnpay:mock-ipn -- <orderId> [success|fail]` (`T-208`).
