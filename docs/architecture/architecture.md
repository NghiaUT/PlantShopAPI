# System Architecture — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md) | [functional-requirements.md](../../requirements/functional-requirements.md) | [non-functional-requirements.md](../../requirements/non-functional-requirements.md) | [business-rules.md](../../requirements/business-rules.md)
> **Tài liệu thiết kế liên quan:** [data-model.md](./data-model.md) | [api-specification.md](./api-specification.md) | [technical-decisions.md](./technical-decisions.md)
> **Mục đích:** Định nghĩa kiến trúc tổng thể, cấu trúc module NestJS, luồng xử lý request, ranh giới transaction/concurrency, kiến trúc sự kiện nội bộ, lịch trình cron và mô hình triển khai Docker Compose cho toàn bộ dự án qua 3 giai đoạn (`P1`–`P3`).

---

## 1. Kiến trúc tổng thể (High-Level Architecture)

Hệ thống được thiết kế theo mô hình **Modular Monolith** trên **NestJS (TypeScript)** kết nối trực tiếp tới **PostgreSQL** qua **TypeORM**, lưu trữ tệp ảnh sản phẩm trên **Docker Volume** (phục vụ qua Static Route) và tích hợp bên ngoài với **VNPay Sandbox** (Phase 2), **Google OAuth 2.0** và **Mailpit SMTP** (Phase 3).

```mermaid
flowchart TB
    Client["Client / Swagger UI (/docs)"]
    VNPay["VNPay Sandbox (Redirect & IPN)"]
    Google["Google OAuth 2.0 (Token Verify - P3)"]

    subgraph Docker["Docker Compose Network"]
        subgraph API["PlantShop API (NestJS Modular Monolith)"]
            MW["Security Middleware (helmet, CORS)"]
            Pipe["Global Pipes / Guards / Interceptors / Filters"]

            subgraph DomainModules["Domain Modules"]
                Health["Health Module (P1)"]
                Auth["Auth Module (P1, P3)"]
                Users["Users Module (P1)"]
                Categories["Categories Module (P1)"]
                Uploads["Uploads Module (P1)"]
                Products["Products Module (P1)"]
                Orders["Orders Module (P1-P3)"]
                Payments["Payments Module (P2)"]
                Reviews["Reviews Module (P2)"]
                Wishlists["Wishlists Module (P2)"]
                Notifications["Notifications Module (P2)"]
            end

            subgraph Pure["Pure Domain Services"]
                PureScoring["PlantMatchScoringService"]
                PurePricing["OrderPricingService"]
                PureState["OrderStateTransitionGuard"]
            end

            Events["Event Emitter (@nestjs/event-emitter)"]
            Cron["Scheduled Jobs (@nestjs/schedule)"]
        end

        DB[("PostgreSQL (10 Tables, Migrations)")]
        Vol[("Docker Volume (UPLOAD_DIR -> /uploads/*)")]
        Mailpit["Mailpit SMTP (Local Email - P3)"]
    end

    Client -->|"REST /api/v1/* & /health"| MW
    Client -->|"GET /uploads/*"| Vol
    MW --> Pipe --> DomainModules
    VNPay -->|"GET /api/v1/payments/vnpay-ipn (Bypass Filter/Interceptor)"| Payments

    Products --> PureScoring
    Orders --> PurePricing
    Orders --> PureState

    Orders -->|"P2: create paymentUrl"| Payments
    Payments -->|"P2: IPN status update"| Orders

    Products -->|"post-commit: product.restocked"| Events
    Events -->|"fail-safe listener"| Notifications

    Cron -->|"03:00 token cleanup"| Auth
    Cron -->|"every 5m VNPay expiry"| Orders

    Uploads --> Vol
    Products -.->|"verify imageKeys exist"| Vol
    DomainModules --> DB

    Payments -->|"P2: HMAC-SHA512 Payment URL"| VNPay
    Auth -->|"P3: Verify idToken"| Google
    Auth -->|"P3: Verify Email Link"| Mailpit
```

---

## 2. Cấu trúc thư mục & Phân rã Module (NestJS Project Layout)

```text
src/
├── main.ts                                 # Bootstrap: helmet, CORS, /api/v1 prefix (exclude /health), ValidationPipe, Swagger /docs, static /uploads
├── app.module.ts                           # Root module: ConfigModule, TypeOrmModule, EventEmitterModule, ScheduleModule, ThrottlerModule, Domain Modules
├── config/
│   ├── env.validation.ts                   # Validate biến môi trường bắt buộc theo phase
│   ├── typeorm.config.ts                   # DataSource config (SnakeNamingStrategy, synchronize: false)
│   └── vnpay.config.ts                     # Hằng số & config VNPay (P2)
├── common/
│   ├── constants/
│   │   ├── error-codes.ts                  # Toàn bộ errorCode chuẩn (BR Section 8)
│   │   └── pagination.constants.ts         # DEFAULT_PAGE=1, DEFAULT_LIMIT=20, MAX_LIMIT=50
│   ├── decorators/
│   │   ├── roles.decorator.ts              # @Roles(UserRole.ADMIN | UserRole.CUSTOMER)
│   │   ├── current-user.decorator.ts       # @CurrentUser() trích payload JWT { sub, email, role }
│   │   ├── public.decorator.ts             # @Public() bỏ qua JwtAuthGuard
│   │   └── transform-boolean.decorator.ts  # Custom @TransformBoolean() cho query boolean (NFR-003)
│   ├── dto/
│   │   └── pagination-query.dto.ts         # page, limit validation
│   ├── exceptions/
│   │   └── app.exception.ts                # Custom HttpException mang { errorCode, message, details }
│   ├── filters/
│   │   └── all-exceptions.filter.ts        # Global Exception Filter (ẩn stack trace, chuẩn hóa lỗi; bypass vnpay-ipn)
│   ├── guards/
│   │   ├── jwt-auth.guard.ts               # Stateless JWT verify (không query DB mỗi request)
│   │   └── roles.guard.ts                  # Kiểm tra @Roles()
│   ├── interceptors/
│   │   └── transform-response.interceptor.ts # Unified Response Envelope (bypass vnpay-ipn)
│   ├── transformers/
│   │   └── bigint.transformer.ts           # TypeORM bigint <-> number transformer
│   └── utils/
│       ├── vietnamese-text.util.ts         # Bỏ dấu, đ -> d, slugify kebab-case, escape ILIKE (%, _)
│       └── crypto.util.ts                  # SHA-256 hash, HMAC-SHA512 VNPay
├── database/
│   ├── migrations/
│   │   ├── <ts>-InitPhase1Schema.ts        # 7 bảng P1 (kèm cột nullable/default cho P2–P3)
│   │   └── <ts>-AddPhase2Tables.ts         # 3 bảng P2 (reviews, wishlists, notifications)
│   └── seeds/
│       ├── seed.ts                         # CLI idempotent seed (npm run seed / AUTO_SEED=true)
│       └── assets/                         # Ảnh mẫu copy vào UPLOAD_DIR
└── modules/
    ├── health/                             # P1: GET /health (bypass /api/v1)
    ├── auth/                               # P1: register, login, refresh, logout + cron dọn token; P3: google, verify-email
    ├── users/                              # P1: GET /users/me + User entity
    ├── categories/                         # P1: Public GET + Admin CRUD
    ├── uploads/                            # P1: Multer + kiểm tra magic bytes + lưu UUID vào UPLOAD_DIR
    ├── products/                           # P1: Search/filter, detail + accessories, recommend, Admin CRUD & stock delta
    │   └── services/
    │       └── plant-match-scoring.service.ts  # Pure service (US-10)
    ├── orders/                             # P1: COD orders + Admin status; P2: VNPay + confirm-refund + expiry cron; P3: Green Points
    │   └── services/
    │       ├── order-pricing.service.ts        # Pure service (BR-002..BR-007)
    │       └── order-state-transition.guard.ts # Pure service (BR-022)
    ├── payments/                           # P2: VNPay URL builder, GET /payments/vnpay-ipn, GET /payments/vnpay-return
    ├── reviews/                            # P2: GET /products/:id/reviews, POST /reviews, Admin list & toggle status
    ├── wishlists/                          # P2: GET/POST/DELETE /wishlists*
    └── notifications/                      # P2: Listener product.restocked + GET/PATCH /notifications*
scripts/
└── vnpay-mock-ipn.ts                       # P2: CLI npm run vnpay:mock-ipn -- <orderId> [success|fail]
```

---

## 3. Luồng xử lý Request & Cross-Cutting Pipeline

### 3.1. Chuỗi thực thi chuẩn cho API dưới `/api/v1/*`

```mermaid
flowchart LR
    Req["HTTP Request"] --> Helmet["helmet + CORS"]
    Helmet --> Throttler["ThrottlerGuard (chỉ /auth/login & /auth/register)"]
    Throttler --> JwtGuard["JwtAuthGuard (stateless)"]
    JwtGuard --> RolesGuard["RolesGuard (@Roles)"]
    RolesGuard --> Pipes["Global ValidationPipe + ParseUUIDPipe"]
    Pipes --> Controller["Controller -> Service -> TypeORM"]
    Controller -->|"Success"| Transform["TransformResponseInterceptor"]
    Controller -->|"Error"| Filter["AllExceptionsFilter"]
    Transform --> Res["Unified JSON Response"]
    Filter --> Res
```

### 3.2. Các Route ngoại lệ bắt buộc

| Route | Global Prefix `/api/v1` | `JwtAuthGuard` | `TransformResponseInterceptor` | `AllExceptionsFilter` | Ghi chú |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `GET /health` | **Bypass** | Public | Áp dụng | Áp dụng | Docker healthcheck kiểm tra app + DB |
| `GET /docs` | **Bypass** | Public | N/A (Swagger) | N/A | OpenAPI 3.0 UI |
| `GET /uploads/*` | **Bypass** | Public | N/A (Static) | N/A | Phục vụ file ảnh từ `UPLOAD_DIR` |
| `GET /api/v1/payments/vnpay-ipn` | Có | Public | **Bypass** | **Bypass** | Bắt buộc trả HTTP `200` + JSON thô `{ "RspCode", "Message" }` |

---

## 4. Tách biệt Pure Domain Services (Testability Design)

Để đạt coverage Unit Test >= 70% (`lines` và `statements`, `NFR-014`) và đảm bảo logic lõi không bị phụ thuộc DB, 3 thành phần nghiệp vụ trọng yếu bắt buộc được tách thành **Pure Services** (không inject Repository hay DataSource):

1. **`PlantMatchScoringService`** (`products/services/`):
   - Nhận thông tin cây (`lightRequirement`, `wateringIntervalDays`, `isPetFriendly`, `toxicityNote`, `avgRating`, `createdAt`) và yêu cầu người dùng (`lightRequirement`, `hasPets`, `wateringIntervalDays`).
   - Trả `{ matchScore, reasons, warnings }` và cung cấp hàm so sánh tie-break (`BR-010`).
2. **`OrderPricingService`** (`orders/services/`):
   - Nhận danh sách item snapshot (`unitPrice`, `quantity`, `productType`, `size`), `usedPoints`, `userGreenPoints`.
   - Tính `subtotal`, `shippingFee`, `maxUsedPoints`, `discountAmount`, `totalAmount`, `earnedPoints` và validate hạn mức điểm (`BR-002`..`BR-007`).
3. **`OrderStateTransitionGuard`** (`orders/services/`):
   - Nhận `(paymentMethod, currentOrderStatus, currentPaymentStatus, actor, targetAction)`.
   - Xác thực chuyển đổi hợp lệ theo bảng 18 dòng State Machine (`BR-022`), trả trạng thái đích và cờ tác động phụ (hoàn kho, hoàn điểm, cộng điểm, lưu mã giao dịch VNPay).

---

## 5. Kiến trúc Transaction, Concurrency & Event-Driven

### 5.1. Ma trận ranh giới Transaction & Khóa dữ liệu

| Luồng nghiệp vụ | Cơ chế khóa / nguyên tử | Lý do kỹ thuật |
| :--- | :--- | :--- |
| **Refresh Token Rotation** (`POST /auth/refresh`) | 1 Transaction + `UPDATE ... WHERE revoked_at IS NULL AND expires_at > NOW() RETURNING` | Đảm bảo chỉ 1 trong 2 request song song thắng; request thua kích hoạt reuse detection thu hồi toàn bộ phiên user (`NFR-005`). |
| **Tạo đơn hàng** (`POST /orders`) | 1 Transaction + `SELECT ... FOR UPDATE` trên `users` + sort `items` theo `productId ASC` + atomic `UPDATE products SET stock = stock - :qty ... RETURNING` | Chặn vượt quá 2 đơn VNPay chờ song song, chặn tiêu điểm âm, chống deadlock khi 2 đơn đặt cùng tập sản phẩm (`NFR-008`). |
| **Chuyển trạng thái đơn / IPN / Cron** | 1 Transaction + conditional `UPDATE orders ... WHERE <guard> RETURNING` (chỉ chạy hoàn kho/điểm hoặc cộng điểm khi `affected === 1`) | Chống cộng điểm 2 lần khi Admin bấm `DELIVERED` song song, chống hoàn kho lặp khi IPN/Cron/Cancel đua nhau (`NFR-013`). |
| **Nhập / điều chỉnh kho** (`PATCH /admin/products/:id/stock`) | Atomic `UPDATE products SET stock = stock + :delta WHERE id = :id AND stock + :delta >= 0 RETURNING stock` | Chống tồn kho âm khi điều chỉnh đồng thời (`NFR-009`). |
| **Tạo / Ẩn-Hiện Review** (`POST /reviews`, `PATCH /admin/reviews/:id/status`) | 1 Transaction + `SELECT ... FOR UPDATE` trên dòng `products` trước khi tính lại `avg_rating`, `rating_count` | Tránh lost update khi 2 review được tạo/ẩn đồng thời trên cùng sản phẩm (`NFR-010`). |
| **Liên kết Google OAuth** (`POST /auth/google`, P3) | 1 Transaction theo `email` | Đảm bảo thao tác xóa `password_hash`, thu hồi `refresh_tokens` và gán `google_id` chống pre-hijacking diễn ra nguyên tử (`BR-027`). |

### 5.2. Kiến trúc sự kiện nội bộ (`@nestjs/event-emitter` — Phase 2)
- **Sự kiện duy nhất:** `product.restocked` với payload `{ productId: string, productName: string }`.
- **Điểm phát:** Chỉ phát từ `ProductsService.adjustStock()` **sau khi transaction cập nhật tồn kho đã commit**, khi `oldStock === 0 && newStock > 0` và sản phẩm đang khả dụng (`BR-016`).
- **Listener (`NotificationsService`):**
  - Chạy bất đồng bộ in-process, truy vấn toàn bộ `user_id` trong `wishlists` theo `productId` và bulk-insert vào bảng `notifications` (`type = 'BACK_IN_STOCK'`, `metadata = { productId }`).
  - Bọc `try/catch` toàn bộ: nếu lỗi chỉ ghi log mức `ERROR`, tuyệt đối không ném lỗi ngược về response nhập kho của Admin (`NFR-013`).

### 5.3. Kiến trúc Scheduled Jobs (`@nestjs/schedule`)

| Cron Job | Phase | Lịch chạy | Hành động |
| :--- | :---: | :--- | :--- |
| `RefreshTokenCleanupJob` | `P1` | `0 3 * * *` (03:00 mỗi ngày) | `DELETE FROM refresh_tokens WHERE expires_at < NOW() - INTERVAL '7 days'` (`NFR-006`) |
| `VnpayOrderExpiryJob` | `P2` | `*/5 * * * *` (mỗi 5 phút) | Tìm đơn `VNPAY` có `order_status = 'PENDING' AND payment_status = 'UNPAID' AND payment_expires_at < NOW() - INTERVAL '5 minutes'`; cập nhật nguyên tử từng đơn sang `CANCELLED` / `EXPIRED`, `cancelled_by = 'SYSTEM'`, `cancel_reason = 'PAYMENT_EXPIRED'`, hoàn kho & hoàn `usedPoints` (`BR-018`, `BR-022`) |

---

## 6. Kiến trúc Triển khai (Docker Compose Topology)

- **Services trong `docker-compose.yml`:**
  - `postgres`: PostgreSQL 16 (hoặc tương đương ổn định), volume `pg_data`, healthcheck `pg_isready`.
  - `api`: NestJS container phụ thuộc `postgres` (`condition: service_healthy`), mount volume `uploads_data` vào `${UPLOAD_DIR}`, entrypoint chạy `npm run migration:run` (và `npm run seed` nếu `AUTO_SEED=true`) trước khi khởi chạy `node dist/main.js`, cấu hình Docker healthcheck gọi `GET http://localhost:${PORT}/health`.
  - `mailpit` *(Phase 3)*: SMTP server local (`1025`) + Web UI (`8025`) nhận email xác thực tài khoản (`US-09`).
- **Biến môi trường:** Khai báo đầy đủ trong `.env.example` (`NFR-015`), tách rõ nhóm P1, P2 (`VNP_*`), P3 (`SMTP_*`, `GOOGLE_CLIENT_ID`).

---

## 7. Ranh giới triển khai theo Phase

| Phase | Modules & Thành phần kích hoạt | Migration |
| :---: | :--- | :--- |
| **Phase 1** | `health`, `auth` (email/password + refresh + cron), `users`, `categories`, `uploads`, `products` (CRUD, search, `US-10`, `US-12`, stock delta), `orders` (COD + Admin status), Seed Data, Swagger, Docker Compose, Unit Test >= 70% + Integration Test P1 | `InitPhase1Schema` (7 bảng P1, bao gồm cột nullable/default của P2–P3) |
| **Phase 2** | `reviews` (`US-13`, `US-18`) → `wishlists` + `notifications` (`US-11`, `product.restocked`) → `payments` (`US-07`, VNPay URL, IPN, Return, Expiry Cron, CLI `vnpay:mock-ipn`), `confirm-refund`, `isReviewed` trên `GET /orders/:id` | `AddPhase2Tables` (3 bảng: `reviews`, `wishlists`, `notifications`) |
| **Phase 3** | Green Points (`US-14`, kích hoạt tính/trừ/cộng/hoàn điểm trong `orders`), `auth` Google OAuth (`US-08`), `auth` Email Verification + Mailpit (`US-09`) | Không cần migration mới (các cột đã có sẵn từ P1) |
