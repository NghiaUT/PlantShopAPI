# PlantShop API — Hệ thống E-Commerce Cây Cảnh

Backend RESTful API cho nền tảng thương mại điện tử cây cảnh (**PlantShop API**). Bên cạnh các luồng lõi của một hệ thống thương mại điện tử (xác thực JWT, danh mục/sản phẩm, quản lý đơn hàng & thanh toán), hệ thống tập trung nâng cao trải nghiệm mua sắm thông qua **thuật toán gợi ý cây theo điều kiện không gian sống** (`US-10`) và **gợi ý phụ kiện chậu/đất đi kèm** (`US-12`).

---

## 1. Tech Stack

- **Framework:** NestJS (TypeScript)
- **ORM & Database:** TypeORM (`synchronize: false`, `SnakeNamingStrategy`) + PostgreSQL
- **Upload & Lưu trữ ảnh:** Multer (kiểm tra magic bytes, lưu trên Docker Volume, phục vụ qua `/uploads/*`)
- **Tài liệu API:** Swagger / OpenAPI 3.0 tại `/docs`
- **Thanh toán & Tiện ích:** VNPay Sandbox + IPN (`P2`), `@nestjs/event-emitter` (`P2`), `@nestjs/schedule` (`P1`/`P2`), Google OAuth 2.0 & Mailpit SMTP (`P3`)
- **Đóng gói & Kiểm thử:** Docker Compose, Jest (Unit Test >= 70% & Integration Test trên PostgreSQL thật)

---

## 2. Phân kỳ triển khai (Phases)

| Giai đoạn | Mục tiêu | Mốc bàn giao |
| :--- | :--- | :--- |
| **Phase 1 — Core MVP (`M`)** | Hạ tầng NestJS + Docker, Auth (JWT + Atomic Refresh Rotation), Categories, Uploads, Products + Search không dấu, Gợi ý cây (`US-10`) & phụ kiện (`US-12`), Orders COD + State Machine, Seed Data, Unit Test >= 70% + Integration Test P1. | **M1 (17/12/2026)** |
| **Phase 2 — Trải nghiệm & Thanh toán (`S`)** | Reviews (`US-13`, `US-18`) → Wishlist & Back-in-Stock Notifications (`US-11`) → VNPay Sandbox, IPN idempotent, Expiry Cron & CLI `vnpay:mock-ipn` (`US-07`). | **M2 (24/12/2026)** |
| **Phase 3 — Mở rộng (`C`)** | Green Points (`US-14`), Google OAuth 2.0 (`US-08`), Email Verification + Mailpit (`US-09`), regression & fresh Docker build. | **M3 (31/12/2026)** |

---

## 3. Sơ đồ tài liệu dự án (Documentation Map)

| Tài liệu | Vai trò |
| :--- | :--- |
| [docs/PRD.md](./docs/PRD.md) | Tài liệu yêu cầu sản phẩm gốc (**Source of Truth cao nhất**) |
| [docs/requirements/functional-requirements.md](./docs/requirements/functional-requirements.md) | 28 yêu cầu chức năng (`FR-001`..`FR-028`), ma trận phân quyền & truy vết `US-01`..`US-19` |
| [docs/requirements/non-functional-requirements.md](./docs/requirements/non-functional-requirements.md) | 15 nhóm yêu cầu phi chức năng (`NFR-001`..`NFR-015`): bảo mật, concurrency, testing, vận hành |
| [docs/requirements/business-rules.md](./docs/requirements/business-rules.md) | 28 quy tắc nghiệp vụ (`BR-001`..`BR-028`), State Machine 18 dòng, bảng `RspCode` VNPay & mã lỗi |
| [docs/architecture/architecture.md](./docs/architecture/architecture.md) | Kiến trúc Modular Monolith, cấu trúc `src/`, Pure Services, Transaction & Event boundaries |
| [docs/architecture/data-model.md](./docs/architecture/data-model.md) | ERD 10 bảng, 13 Enum, ràng buộc PostgreSQL, Indexing & Seed specification |
| [docs/architecture/api-specification.md](./docs/architecture/api-specification.md) | Hợp đồng REST API đầy đủ cho toàn bộ endpoints & Unified Response Envelope |
| [docs/architecture/technical-decisions.md](./docs/architecture/technical-decisions.md) | 14 Architecture Decision Records (`ADR-001`..`ADR-014`) |
| [docs/planning/implementation-plan.md](./docs/planning/implementation-plan.md) | Lộ trình 4 tuần & thứ tự triển khai từng Stage |
| [docs/planning/task.md](./docs/planning/task.md) | Danh sách 33 task (`T-101`..`T-306`), dependencies & acceptance criteria |
| [docs/planning/test-plan.md](./docs/planning/test-plan.md) | Chiến lược kiểm thử Unit, Integration concurrency (`IT-01`..`IT-04`) & Exit Criteria |
| [progress.md](./progress.md) | Theo dõi tiến độ & nhật ký xuyên suốt các phiên làm việc |
| [AGENTS.md](./AGENTS.md) | Trung tâm điều phối AI Agent, Coding Conventions & Guardrails |

---

## 4. Hướng dẫn Cài đặt & Chạy dự án

> **[TODO — Đang trong giai đoạn hoàn thiện mã nguồn]:** Các lệnh và thông tin chi tiết bên dưới sẽ được kiểm chứng và bổ sung đầy đủ khi hoàn thành `T-101`, `T-102`, `T-116` và `T-305`.

### 4.1. Yêu cầu môi trường
- Node.js >= 20 LTS & npm
- Docker & Docker Compose v2

### 4.2. Biến môi trường
Sao chép `.env.example` thành `.env` và cấu hình theo từng giai đoạn (`[TODO: bổ sung sau T-101]`):
- **Phase 1:** `PORT`, `TZ=Asia/Ho_Chi_Minh`, `DATABASE_URL`, `CORS_ORIGINS`, `AUTO_SEED=false`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES=15m`, `JWT_REFRESH_EXPIRES=1d`, `PUBLIC_BASE_URL`, `UPLOAD_DIR`.
- **Phase 2 (VNPay):** `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `VNP_URL`, `VNP_RETURN_URL`.
- **Phase 3 (OAuth & Mailpit):** `SMTP_HOST`, `SMTP_PORT`, `GOOGLE_CLIENT_ID`.

### 4.3. Chạy bằng Docker Compose (1 chạm)
```bash
# Khởi động PostgreSQL, API (tự chạy migration:run và AUTO_SEED=true) và Mailpit (P3)
docker compose up --build
```
- **API Base URL:** `http://localhost:<PORT>/api/v1`
- **Swagger UI:** `http://localhost:<PORT>/docs`
- **Healthcheck:** `GET http://localhost:<PORT>/health`
- **Static Uploads:** `http://localhost:<PORT>/uploads/<key>`

### 4.4. Chạy Migration & Seed Data thủ công
```bash
# Build dự án trước khi chạy migration/seed (do các script chạy trên dist/)
npm run build

# Chạy database migrations (synchronize luôn đặt false)
npm run migration:run

# Chạy seed data idempotent (hoặc đặt AUTO_SEED=true khi chạy Docker)
npm run seed

# Xóa sạch dữ liệu cũ rồi seed lại từ đầu
npm run seed -- --reset
```

### 4.5. Tài khoản mẫu sau khi Seed
- **Admin:** `admin@plantshop.local` / `PlantShop@123`
- **Customer 1 (có sẵn đơn `DELIVERED` để test Review `US-13`):** `customer1@plantshop.local` / `PlantShop@123`
- **Customer 2:** `customer2@plantshop.local` / `PlantShop@123`

### 4.6. Chạy Kiểm thử & Mock VNPay IPN
```bash
# Unit Tests & Coverage (>= 70% lines và statements)
npm test
npm run test:cov

# Integration Tests trên PostgreSQL thật (IT-01..IT-04)
npm run test:e2e

# Giả lập VNPay IPN local bằng chữ ký HMAC-SHA512 thật (Phase 2)
npm run vnpay:mock-ipn -- <orderId> success
npm run vnpay:mock-ipn -- <orderId> fail
```
