# PlantShop API — Hệ thống E-Commerce Cây Cảnh

Backend RESTful API cho nền tảng thương mại điện tử cây cảnh (**PlantShop API**). Hệ thống bao phủ đầy đủ các luồng thương mại điện tử hiện đại: xác thực JWT + Atomic Refresh Rotation, Google OAuth 2.0 (`US-08`), xác thực email qua Mailpit (`US-09`), quản lý danh mục/sản phẩm & tìm kiếm tiếng Việt không dấu, upload ảnh kiểm tra magic bytes, **thuật toán gợi ý cây theo điều kiện không gian sống** (`US-10`), **gợi ý phụ kiện chậu/đất đi kèm** (`US-12`), đơn hàng **COD & VNPay Sandbox** (IPN idempotent + Expiry Cron), **Green Points** (`US-14`), **Đánh giá sản phẩm** (`US-13`, `US-18`), và **Wishlist & Thông báo có hàng lại** (`US-11`).

---

## 1. Tech Stack

- **Framework:** NestJS 12 (TypeScript strict)
- **ORM & Database:** TypeORM 0.3 (`synchronize: false`, `SnakeNamingStrategy`) + PostgreSQL 16
- **Xác thực & Bảo mật:** JWT (`@nestjs/jwt`, `bcryptjs`), Atomic Refresh Token Rotation (SHA-256 + reuse detection), Google OAuth 2.0 (`google-auth-library`), Email Verification (`nodemailer` + Mailpit SMTP), `helmet`, `@nestjs/throttler` (`10 req/phút/IP` cho `login`/`register`), `class-validator` / `class-transformer`
- **Thanh toán & Điểm thưởng:** VNPay Sandbox HMAC-SHA512 + Idempotent IPN (`GET /api/v1/payments/vnpay-ipn` bypass envelope/filter) + CLI `vnpay:mock-ipn`, Green Points (`US-14`)
- **Sự kiện & Tác vụ định kỳ:** `@nestjs/event-emitter` (sự kiện `product.restocked` phát sau commit cho Wishlist Back-in-Stock Notifications), `@nestjs/schedule` (cron dọn refresh token hết hạn `0 3 * * *` & tự động hủy đơn VNPay quá hạn `*/5 * * * *`)
- **Upload & Lưu trữ ảnh:** Multer (kiểm tra magic bytes JPEG/PNG/WebP, giới hạn `5MB`, lưu trên Docker Volume, phục vụ qua `/uploads/*`)
- **Tài liệu API:** Swagger / OpenAPI 3.0 tại `/docs` (OpenAPI JSON tại `/docs-json`)
- **Đóng gói, CI & Kiểm thử:** Docker Compose (`postgres`, `mailpit`, `api`), GitHub Actions CI (`format:check`, `lint`, `build`, `test:cov`), Jest + Supertest (Unit Test `>= 70%` & Integration/E2E Test trên PostgreSQL thật)

---

## 2. Phân kỳ triển khai & Danh sách Endpoints

| Giai đoạn                                    | Mục tiêu                                                                                                                                                                                                                                                       | Mốc bàn giao        | Trạng thái                                       |
| :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------ | :----------------------------------------------- |
| **Phase 1 — Core MVP (`M`)**                 | Hạ tầng NestJS + Docker, Auth (JWT + Atomic Refresh Rotation), Categories, Uploads, Products + Search không dấu, Gợi ý cây (`US-10`) & phụ kiện (`US-12`), Orders COD + State Machine, Seed Data, Unit Test `>= 70%` + Integration Test P1 (`IT-01`..`IT-03`). | **M1 (17/12/2026)** | **Hoàn thành (`18/18` tasks: `T-101`..`T-118`)** |
| **Phase 2 — Trải nghiệm & Thanh toán (`S`)** | Reviews (`US-13`, `US-18`), Wishlist & Back-in-Stock Notifications (`US-11`), VNPay Sandbox, IPN idempotent (`IT-04`), Expiry Cron & CLI `vnpay:mock-ipn` (`US-07`).                                                                                           | **M2 (24/12/2026)** | **Hoàn thành (`9/9` tasks: `T-201`..`T-209`)**   |
| **Phase 3 — Mở rộng (`C`)**                  | Green Points (`US-14`), Google OAuth 2.0 (`US-08`), Email Verification + Mailpit (`US-09`), hoàn thiện tài liệu/Swagger & nghiệm thu M3.                                                                                                                       | **M3 (31/12/2026)** | Đang hoàn thiện (`T-301`..`T-305`, còn `T-306`)  |

### Toàn bộ Endpoints V1 (`42` API endpoints trên `/docs` + static `/uploads/*`)

| Nhóm                           |  Số lượng  | Endpoints                                                                                                                                                                                                                                       |
| :----------------------------- | :--------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **System**                     |     1      | `GET /health` _(bypass `/api/v1`)_                                                                                                                                                                                                              |
| **Auth & Users**               |     8      | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/google`, `POST /api/v1/auth/verify-email/request`, `GET /api/v1/auth/verify-email`, `GET /api/v1/users/me` |
| **Categories**                 |     5      | `GET /api/v1/categories`, `GET/POST /api/v1/admin/categories`, `PATCH/DELETE /api/v1/admin/categories/:id`                                                                                                                                      |
| **Uploads**                    | 1 + static | `POST /api/v1/uploads/products`, `GET /uploads/*` _(static, bypass `/api/v1`)_                                                                                                                                                                  |
| **Products & Recommendations** |     8      | `GET /api/v1/products`, `GET /api/v1/products/:id`, `POST /api/v1/products/recommend`, `GET/POST /api/v1/admin/products`, `GET/PATCH /api/v1/admin/products/:id`, `PATCH /api/v1/admin/products/:id/stock`                                      |
| **Orders**                     |     8      | `POST/GET /api/v1/orders`, `GET /api/v1/orders/:id`, `PATCH /api/v1/orders/:id/cancel`, `GET /api/v1/admin/orders`, `GET /api/v1/admin/orders/:id`, `PATCH /api/v1/admin/orders/:id/status`, `PATCH /api/v1/admin/orders/:id/confirm-refund`    |
| **Payments (VNPay)**           |     2      | `GET /api/v1/payments/vnpay-return`, `GET /api/v1/payments/vnpay-ipn` _(bypass envelope & filter, luôn trả HTTP `200` JSON thô)_                                                                                                                |
| **Reviews**                    |     4      | `GET /api/v1/products/:id/reviews`, `POST /api/v1/reviews`, `GET /api/v1/admin/reviews`, `PATCH /api/v1/admin/reviews/:id/status`                                                                                                               |
| **Wishlists & Notifications**  |     5      | `GET /api/v1/wishlists`, `POST/DELETE /api/v1/wishlists/:productId`, `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`                                                                                                        |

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

Sao chép [`.env.example`](./.env.example) thành `.env` và điều chỉnh nếu cần (các giá trị mặc định trong `.env.example` đủ để chạy ngay ở môi trường local/Docker):

```bash
cp .env.example .env
```

Toàn bộ biến môi trường được validate lúc khởi động tại [`src/config/env.validation.ts`](./src/config/env.validation.ts):

| Biến môi trường       | Bắt buộc khi boot | Mặc định / Ví dụ trong `.env.example`                       | Mô tả                                                                                    |
| :-------------------- | :---------------: | :---------------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| `NODE_ENV`            |     Tùy chọn      | `development`                                               | `development` \| `production` \| `test`                                                  |
| `PORT`                |     Tùy chọn      | `3000`                                                      | Cổng HTTP của ứng dụng (`1`..`65535`)                                                    |
| `TZ`                  |     Tùy chọn      | `Asia/Ho_Chi_Minh`                                          | Múi giờ hiển thị và format tham số gửi VNPay (`GMT+7`); DB vẫn lưu `timestamptz` UTC     |
| `DATABASE_URL`        |   **Bắt buộc**    | `postgresql://plantshop:plantshop@localhost:5432/plantshop` | Chuỗi kết nối PostgreSQL (Docker Compose tự override trỏ tới host `postgres`)            |
| `CORS_ORIGINS`        |     Tùy chọn      | `*`                                                         | Danh sách origin phân tách dấu phẩy, hoặc `*`                                            |
| `AUTO_SEED`           |     Tùy chọn      | `false`                                                     | `true` \| `false` — tự động chạy seed idempotent khi boot (Docker Compose đặt `true`)    |
| `JWT_ACCESS_SECRET`   |   **Bắt buộc**    | `change-me-jwt-access-secret`                               | Secret ký Access Token — **phải khác `JWT_REFRESH_SECRET`**                              |
| `JWT_REFRESH_SECRET`  |   **Bắt buộc**    | `change-me-jwt-refresh-secret`                              | Secret ký Refresh Token — **phải khác `JWT_ACCESS_SECRET`**                              |
| `JWT_ACCESS_EXPIRES`  |     Tùy chọn      | `15m`                                                       | Thời hạn Access Token (khớp `^\d+(ms\|s\|m\|h\|d\|w\|y)?$`)                              |
| `JWT_REFRESH_EXPIRES` |     Tùy chọn      | `1d`                                                        | Thời hạn Refresh Token (khớp `^\d+(ms\|s\|m\|h\|d\|w\|y)?$`)                             |
| `PUBLIC_BASE_URL`     |   **Bắt buộc**    | `http://localhost:3000`                                     | URL gốc công khai dùng để sinh link ảnh `/uploads/...` và link xác thực email            |
| `UPLOAD_DIR`          |   **Bắt buộc**    | `./uploads`                                                 | Thư mục lưu ảnh upload trên ổ đĩa (Docker Compose tự override thành `/app/uploads`)      |
| `VNP_TMN_CODE`        |   **Bắt buộc**    | `DEMO_TMN_CODE`                                             | Mã terminal VNPay Sandbox (dùng giá trị demo nếu chỉ test qua CLI `vnpay:mock-ipn`)      |
| `VNP_HASH_SECRET`     |   **Bắt buộc**    | `demo-vnpay-hash-secret-change-me`                          | Secret ký HMAC-SHA512 cho VNPay URL & IPN                                                |
| `VNP_URL`             |   **Bắt buộc**    | `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`        | Endpoint cổng thanh toán VNPay Sandbox                                                   |
| `VNP_RETURN_URL`      |   **Bắt buộc**    | `http://localhost:3000/api/v1/payments/vnpay-return`        | URL VNPay redirect trình duyệt sau thanh toán                                            |
| `SMTP_HOST`           |     Tùy chọn      | `localhost`                                                 | Host SMTP gửi email xác thực (Docker Compose tự override thành `mailpit`)                |
| `SMTP_PORT`           |     Tùy chọn      | `1025`                                                      | Cổng SMTP (`1`..`65535`; Mailpit lắng nghe cổng `1025`)                                  |
| `GOOGLE_CLIENT_ID`    |     Tùy chọn      | _(để trống)_                                                | Google OAuth 2.0 Client ID (chỉ bắt buộc khi gọi `POST /api/v1/auth/google`)             |
| `POSTGRES_USER`       | Tùy chọn (Docker) | `plantshop`                                                 | User cho container `postgres` trong `docker-compose.yml`                                 |
| `POSTGRES_PASSWORD`   | Tùy chọn (Docker) | `plantshop`                                                 | Mật khẩu cho container `postgres` trong `docker-compose.yml`                             |
| `POSTGRES_DB`         | Tùy chọn (Docker) | `plantshop`                                                 | Tên database cho container `postgres` trong `docker-compose.yml`                         |
| `API_BASE_URL`        |  Tùy chọn (CLI)   | `http://localhost:3000`                                     | URL gốc API cho CLI `npm run vnpay:mock-ipn` (mặc định `http://localhost:${PORT:-3000}`) |

### 4.3. Chạy 1 chạm bằng Docker Compose

Đảm bảo đã tạo file `.env` từ `.env.example` (service `api` đọc `env_file: .env`):

```bash
# Khởi động sạch 3 service: postgres (16-alpine), mailpit (SMTP 1025 / UI 8025) và api (tự chạy migration:run + AUTO_SEED=true)
docker compose up --build

# Hoặc xóa toàn bộ volume cũ (DB + uploads) để khởi động mới hoàn toàn từ đầu
docker compose down -v && docker compose up --build
```

> **Lưu ý Docker overrides:** Trong [`docker-compose.yml`](./docker-compose.yml), service `api` tự động ghi đè `DATABASE_URL` (trỏ vào service `postgres`), `UPLOAD_DIR=/app/uploads`, `AUTO_SEED=true`, `SMTP_HOST=mailpit` và `SMTP_PORT=1025` nên bạn không cần sửa `.env` giữa môi trường local và Docker.

Sau khi khởi động thành công:

- **API Base URL:** `http://localhost:3000/api/v1` _(hoặc cổng theo `PORT`)_
- **Swagger UI:** `http://localhost:3000/docs`
- **OpenAPI JSON:** `http://localhost:3000/docs-json`
- **Healthcheck:** `GET http://localhost:3000/health`
- **Mailpit Web UI (xem email xác thực `US-09`):** `http://localhost:8025` _(SMTP tại `localhost:1025`)_
- **Static Uploads:** `http://localhost:3000/uploads/<key>`

### 4.4. Chạy local (Development)

```bash
# 1. Cài dependencies và tạo .env
npm ci
cp .env.example .env

# 2. Khởi động PostgreSQL và Mailpit bằng Docker
docker compose up -d postgres mailpit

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

**Dữ liệu seed mặc định** (idempotent theo cơ chế _insert-if-missing_ — chạy lặp không nhân đôi và **không** ghi đè `stock`/`price`/ảnh sản phẩm đã được Admin chỉnh sửa):

- **3 tài khoản mẫu** (mật khẩu chung: `PlantShop@123`):
  - **Admin:** `admin@plantshop.local` (`role: ADMIN`, `isEmailVerified: true`)
  - **Customer 1:** `customer1@plantshop.local` (`role: CUSTOMER`, `isEmailVerified: true`, `63` `greenPoints`, có sẵn **3 đơn `DELIVERED/PAID` COD** để test Review `US-13` và Green Points `US-14`)
  - **Customer 2:** `customer2@plantshop.local` (`role: CUSTOMER`, `isEmailVerified: false`, `0` `greenPoints` — dùng test luồng Email Verification `US-09` qua Mailpit `http://localhost:8025`)
- **5 danh mục**, **40 sản phẩm** (`30 PLANT` bao gồm cây `Trúc bách hợp` có `stock = 0` để test Wishlist & Back-in-Stock Notification `US-11`, `4 POT`, `3 SOIL_FERTILIZER`, `3 MEDICINE`) và **130 ảnh mẫu** trong `src/database/seeds/assets/` (tự copy vào `${UPLOAD_DIR}/products/`).

### 4.6. Hướng dẫn test thanh toán VNPay bằng CLI `vnpay:mock-ipn`

Vì VNPay Sandbox không thể gọi trực tiếp IPN webhook về `localhost` và dự án **không mở endpoint mock IPN trong API** (`ADR-009`), hãy dùng CLI [`scripts/vnpay-mock-ipn.ts`](./scripts/vnpay-mock-ipn.ts) để đọc đơn hàng từ PostgreSQL, ký **HMAC-SHA512 thật** và gọi `GET /api/v1/payments/vnpay-ipn`:

1. Đảm bảo API và PostgreSQL đang chạy, và file `.env` có đủ `DATABASE_URL`, `VNP_TMN_CODE`, `VNP_HASH_SECRET` (khớp với API đang chạy).
2. Đăng nhập bằng tài khoản khách hàng (ví dụ `customer1@plantshop.local` / `PlantShop@123`) qua `POST /api/v1/auth/login` để lấy `accessToken`.
3. Tạo một đơn hàng VNPay qua `POST /api/v1/orders` với `"paymentMethod": "VNPAY"` → sao chép `data.id` (UUID đơn hàng). Response cũng trả về `paymentUrl` (chỉ trả 1 lần duy nhất).
4. Chạy CLI giả lập VNPay IPN:

```bash
# Giả lập thanh toán thành công (mode mặc định là success)
npm run vnpay:mock-ipn -- <orderId> success

# Hoặc giả lập thanh toán thất bại / khách hủy trên cổng VNPay
npm run vnpay:mock-ipn -- <orderId> fail
```

- **Kết quả mong đợi (lần gọi đầu):** `HTTP 200 {"RspCode":"00","Message":"Confirm Success"}` (đơn chuyển sang `CONFIRMED / PAID` nếu `success`, hoặc `CANCELLED / FAILED` + hoàn kho/điểm nếu `fail`).
- **Kiểm tra idempotency (gọi lặp lại cùng `<orderId>`):** `HTTP 200 {"RspCode":"02","Message":"Order Already Confirmed"}` (không cập nhật lại DB).
- Nếu API chạy ở địa chỉ/cổng khác `http://localhost:${PORT:-3000}`, truyền thêm biến môi trường `API_BASE_URL` (ví dụ `API_BASE_URL=http://localhost:4000 npm run vnpay:mock-ipn -- <orderId> success`).

### 4.7. Kiểm thử & Chất lượng mã nguồn

```bash
# Kiểm tra định dạng, lint và build
npm run format:check
npm run lint
npm run build

# Unit Tests & Coverage (26 suites, 944 tests; ngưỡng >= 70% lines và statements)
npm test
npm run test:cov

# Integration / E2E Tests trên PostgreSQL thật (5 suites, 43 tests: IT-01..IT-04, auth/upload security, P1–P3 acceptance)
# Yêu cầu PostgreSQL đã chạy và đã chạy migration:run
npm run test:e2e
```

_(Trên Windows PowerShell nếu bị chặn execution policy, thay `npm` bằng `npm.cmd`.)_
