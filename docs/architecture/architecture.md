# System Architecture — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md) | [functional-requirements.md](../requirements/functional-requirements.md) | [non-functional-requirements.md](../requirements/non-functional-requirements.md) | [business-rules.md](../requirements/business-rules.md)
> **Tài liệu thiết kế liên quan:** [data-model.md](./data-model.md) | [api-specification.md](./api-specification.md) | [technical-decisions.md](./technical-decisions.md)
> **Mục đích:** Định nghĩa kiến trúc tổng thể, cấu trúc module NestJS, luồng xử lý request, ranh giới transaction/concurrency, kiến trúc sự kiện nội bộ, lịch trình cron, Standalone MCP Server (`mcp-server/`), giao diện Web (`frontend/`) và mô hình triển khai Docker Compose cho toàn bộ dự án qua 4 giai đoạn (`P1`–`P4`).

---

## 1. Kiến trúc tổng thể (High-Level Architecture)

Hệ thống được thiết kế theo mô hình **Modular Monolith** trên **NestJS (TypeScript)** (`plantshop-api`) kết nối trực tiếp tới **PostgreSQL 16** qua **TypeORM**, lưu trữ tệp ảnh sản phẩm trên **Docker Volume** (phục vụ qua Static Route), tích hợp **VNPay Sandbox** (P2), **Google OAuth 2.0** và **Mailpit SMTP** (P3), đồng thời mở rộng ở **Phase 4** với dịch vụ **Standalone MCP Server (`mcp-server/`)** kết nối `plantshop-api` qua REST API và giao diện **Web Frontend (`frontend/`, React 19 + Vite)** chạy local cổng `5173` đóng vai trò Agent Hub, duyệt Shopping Plan Handoff, thanh toán VNPay và quản lý Care Plan.

```mermaid
flowchart TB
    WebClient["Web Frontend (frontend/ — Vite :5173) / Swagger (/docs)"]
    Agents["External AI Agents (Cursor, VS Code, Claude Code, Antigravity, MCP Inspector)"]
    VNPay["VNPay Sandbox (Redirect & IPN)"]
    Google["Google OAuth 2.0 (Token Verify - P3)"]

    subgraph Docker["Docker Compose Network"]
        MCP["mcp-server/ (Standalone Node/TS, Streamable HTTP :3001/mcp, Guest IP Rate Limit)"]

        subgraph API["PlantShop API (NestJS Modular Monolith :3000)"]
            MW["Security Middleware (helmet, CORS)"]
            Pipe["Global Pipeline (DualAuth, Default-Deny AgentScope, Per-Token RateLimit, Roles, Validation, Audit)"]

            subgraph DomainModules["Domain Modules"]
                Health["Health & /llms.txt (P1, P4)"]
                Auth["Auth & Users (P1, P3)"]
                Catalog["Categories, Uploads, Products (P1)"]
                Orders["Orders & Payments (P1-P4)"]
                Engagement["Reviews, Wishlists, Notifications (P2, P4)"]
                AgentMods["AgentTokens, AgentAudit, ShoppingPlans, CarePlans (P4)"]
            end

            subgraph Pure["4 Pure Domain Services"]
                PureScoring["PlantMatchScoringService"]
                PurePricing["OrderPricingService"]
                PureState["OrderStateTransitionGuard"]
                PureCare["CareScheduleService (P4)"]
            end

            Events["Event Emitter (@nestjs/event-emitter)"]
            Cron["Scheduled Jobs (@nestjs/schedule)"]
        end

        DB[("PostgreSQL 16 (16 Tables, Migrations)")]
        Vol[("Docker Volume (UPLOAD_DIR -> /uploads/*)")]
        Mailpit["Mailpit SMTP (Local Email - P3)"]
    end

    WebClient -->|"REST /api/v1/* (JWT), /health, /llms.txt"| MW
    WebClient -->|"GET /uploads/*"| Vol
    Agents -->|"Streamable HTTP /mcp (Guest or Bearer ps_pat_...)"| MCP
    MCP -->|"REST /api/v1/* (Bearer ps_pat_... + X-MCP-Tool)"| MW
    MW --> Pipe --> DomainModules
    VNPay -->|"GET /api/v1/payments/vnpay-ipn (Bypass Filter/Interceptor)"| Orders

    Catalog --> PureScoring
    Orders --> PurePricing
    Orders --> PureState
    AgentMods --> PurePricing
    AgentMods --> PureCare

    Catalog -->|"post-commit: product.restocked"| Events
    Orders -->|"P4 post-commit: order.placed_by_agent"| Events
    Events -->|"fail-safe listeners"| Engagement

    Cron -->|"03:00 token cleanup"| Auth
    Cron -->|"every 5m VNPay expiry"| Orders

    Catalog --> Vol
    DomainModules --> DB

    Orders -->|"P2: HMAC-SHA512 Payment URL"| VNPay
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
│   │   ├── agent-scope.decorator.ts        # P4: @AgentScope(AgentScope.READ | PLAN | ORDER)
│   │   ├── current-user.decorator.ts       # @CurrentUser() trích payload user (+ authContext P4)
│   │   ├── public.decorator.ts             # @Public() bỏ qua DualAuthGuard
│   │   └── transform-boolean.decorator.ts  # Custom @TransformBoolean() cho query boolean (NFR-003)
│   ├── dto/
│   │   └── pagination-query.dto.ts         # page, limit validation
│   ├── exceptions/
│   │   └── app.exception.ts                # Custom HttpException mang { errorCode, message, details }
│   ├── filters/
│   │   └── all-exceptions.filter.ts        # Global Exception Filter (ẩn stack trace, chuẩn hóa lỗi; bypass vnpay-ipn)
│   ├── guards/
│   │   ├── jwt-auth.guard.ts               # P1: Stateless JWT verify (P4: nâng cấp/kế thừa thành DualAuthGuard)
│   │   ├── agent-scope.guard.ts            # P4: Default-Deny cho PAT trên mọi route không có @AgentScope
│   │   ├── agent-rate-limit.guard.ts       # P4: Rate limit 60 req/phút theo tokenId
│   │   └── roles.guard.ts                  # Kiểm tra @Roles()
│   ├── interceptors/
│   │   ├── transform-response.interceptor.ts # Unified Response Envelope (bypass vnpay-ipn & /llms.txt)
│   │   └── agent-audit.interceptor.ts      # P4: Fail-safe audit cho mutating & lỗi 401/403/429 của PAT
│   ├── transformers/
│   │   └── bigint.transformer.ts           # TypeORM bigint <-> number transformer
│   └── utils/
│       ├── vietnamese-text.util.ts         # Bỏ dấu, đ -> d, slugify kebab-case, escape ILIKE (%, _)
│       ├── gmt7-date.util.ts               # P4: Pure helper tính ngày lịch Asia/Ho_Chi_Minh (ADR-016)
│       └── crypto.util.ts                  # SHA-256 hash, HMAC-SHA512 VNPay
├── database/
│   ├── migrations/
│   │   ├── <ts>-InitPhase1Schema.ts                   # 7 bảng P1 (kèm cột nullable/default cho P2–P3)
│   │   ├── <ts>-AddPhase2Tables.ts                    # 3 bảng P2 (reviews, wishlists, notifications)
│   │   ├── <ts>-AddEmailVerifyTokenIndex.ts           # Hậu M3: partial index email_verify_token_hash
│   │   ├── <ts>-AddAgentOrderPlacedNotificationEnum.ts # P4a: ALTER TYPE notification_type_enum (transaction=false)
│   │   └── <ts>-AddPhase4AgentNativeTables.ts         # P4b: 6 bảng P4 + orders.created_by_agent_token_id
│   └── seeds/
│       ├── seed.ts                         # CLI idempotent seed (npm run seed / AUTO_SEED=true)
│       └── assets/                         # Ảnh mẫu copy vào UPLOAD_DIR
└── modules/
    ├── health/                             # P1: GET /health (bypass /api/v1)
    ├── llms/                               # P4: GET /llms.txt (bypass /api/v1 & Envelope)
    ├── auth/                               # P1: register, login, refresh, logout + cron dọn token; P3: google, verify-email
    ├── users/                              # P1: GET /users/me + User entity
    ├── categories/                         # P1: Public GET + Admin CRUD
    ├── uploads/                            # P1: Multer + kiểm tra magic bytes + lưu UUID vào UPLOAD_DIR
    ├── products/                           # P1: Search/filter, detail + accessories, recommend, Admin CRUD & stock delta
    │   └── services/
    │       └── plant-match-scoring.service.ts  # Pure service (US-10)
    ├── orders/                             # P1: COD + Admin; P2: VNPay + confirm-refund + cron; P3: Points; P4: shoppingPlanId + Agent COD
    │   └── services/
    │       ├── order-pricing.service.ts        # Pure service (BR-002..BR-007)
    │       └── order-state-transition.guard.ts # Pure service (BR-022)
    ├── payments/                           # P2: VNPay URL builder, GET /payments/vnpay-ipn, GET /payments/vnpay-return
    ├── reviews/                            # P2: GET /products/:id/reviews, POST /reviews, Admin list & toggle status
    ├── wishlists/                          # P2: GET/POST/DELETE /wishlists*
    ├── notifications/                      # P2: product.restocked; P4: order.placed_by_agent -> AGENT_ORDER_PLACED
    ├── agent-tokens/                       # P4: JWT-only CRUD PAT (CUSTOMER) + audit log query
    ├── agent-audit/                        # P4: AgentAuditService & entity
    ├── shopping-plans/                     # P4: Shopping Plans CRUD, archive & live checkout-preview (OrderPricingService)
    └── care-plans/                         # P4: Pull-based Care Plans & Care Logs
        └── services/
            └── care-schedule.service.ts    # Pure service (BR-035, ADR-016)
scripts/
└── vnpay-mock-ipn.ts                       # P2: CLI npm run vnpay:mock-ipn -- <orderId> [success|fail]
mcp-server/                                 # P4: Standalone MCP Service (package/tsconfig/eslint/jest/Dockerfile riêng)
├── Dockerfile
├── package.json
└── src/
    ├── index.ts                            # HTTP Server: POST/GET/DELETE /mcp (Streamable HTTP) + GET /health
    ├── config/env.ts                       # API_BASE_URL, FRONTEND_BASE_URL, MCP_PORT, MCP_GUEST_RATE_LIMIT_PER_MINUTE
    ├── generated/openapi.d.ts              # Sinh từ /docs-json bằng openapi-typescript (commit vào repo)
    ├── client/plantshop-api.client.ts      # Typed REST client (forward Bearer + X-MCP-Tool) & LLM Error Mapper
    ├── middleware/guest-rate-limit.ts      # Rate limit theo IP cho kết nối Guest không mang token
    ├── tools/                              # Catalog, Shopping Plans, Orders/Wishlist, Care Plans, Direct COD Order
    ├── resources/                          # plantshop://categories, me/summary, plans/{planId}, care/due
    └── prompts/                            # plan-green-space, track-orders-and-restock, daily-plant-care-briefing
frontend/                                   # React 19 + Vite (đưa vào git ở T-401, chạy local :5173)
└── src/pages/
    ├── account/AgentHubPage.tsx            # P4: /agent-hub (PAT Manager, Quick Connect JSON, Audit Logs)
    ├── plans/ShoppingPlansPage.tsx         # P4: /plans & /agent/checkout/:planId (xem, lưu trữ, Nạp vào giỏ)
    └── care/CarePlansPage.tsx              # P4: /care-plans (đến hạn hôm nay, check-in, thêm/sửa/xóa cây)
```

---

## 3. Luồng xử lý Request & Cross-Cutting Pipeline

### 3.1. Chuỗi thực thi chuẩn cho API dưới `/api/v1/*`

```mermaid
flowchart LR
    Req["HTTP Request"] --> Helmet["helmet + CORS"]
    Helmet --> Throttler["ThrottlerGuard (chỉ /auth/login, /register, /verify-email/request)"]
    Throttler --> AuthGuard["DualAuthGuard (JWT stateless | PAT SHA-256)"]
    AuthGuard --> ScopeGuard["AgentScopeGuard (Default-Deny PAT) + AgentRateLimitGuard (60/m/token)"]
    ScopeGuard --> RolesGuard["RolesGuard (@Roles)"]
    RolesGuard --> Pipes["Global ValidationPipe + ParseUUIDPipe"]
    Pipes --> Audit["AgentAuditInterceptor (P4: mutating & 401/403/429)"]
    Audit --> Controller["Controller -> Service -> TypeORM"]
    Controller -->|"Success"| Transform["TransformResponseInterceptor"]
    Controller -->|"Error"| Filter["AllExceptionsFilter"]
    Transform --> Res["Unified JSON Response"]
    Filter --> Res
```

### 3.2. Các Route ngoại lệ bắt buộc

| Route | Global Prefix `/api/v1` | `DualAuthGuard` | `TransformResponseInterceptor` | `AllExceptionsFilter` | Ghi chú |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `GET /health` | **Bypass** | Public | Áp dụng | Áp dụng | Docker healthcheck kiểm tra app + DB |
| `GET /llms.txt` *(P4)* | **Bypass** | Public | **Bypass** | Áp dụng | Plain-text `text/plain` khám phá MCP & năng lực hệ thống |
| `GET /docs` | **Bypass** | Public | N/A (Swagger) | N/A | OpenAPI 3.0 UI (`/docs-json` dùng sinh types cho `mcp-server/`) |
| `GET /uploads/*` | **Bypass** | Public | N/A (Static) | N/A | Phục vụ file ảnh từ `UPLOAD_DIR` |
| `GET /api/v1/payments/vnpay-ipn` | Có | Public | **Bypass** | **Bypass** | Bắt buộc trả HTTP `200` + JSON thô `{ "RspCode", "Message" }` |

---

## 4. Tách biệt Pure Domain Services (Testability Design)

Để đạt coverage Unit Test >= 70% (`lines` và `statements`, `NFR-014`, `NFR-021`) và đảm bảo logic lõi không bị phụ thuộc DB, **4 thành phần nghiệp vụ trọng yếu** bắt buộc được tách thành **Pure Services** (không inject Repository hay DataSource):

1. **`PlantMatchScoringService`** (`products/services/`):
   - Nhận thông tin cây (`lightRequirement`, `wateringIntervalDays`, `isPetFriendly`, `toxicityNote`, `avgRating`, `createdAt`) và yêu cầu người dùng (`lightRequirement`, `hasPets`, `wateringIntervalDays`).
   - Trả `{ matchScore, reasons, warnings }` và cung cấp hàm so sánh tie-break (`BR-010`).
2. **`OrderPricingService`** (`orders/services/`):
   - Nhận danh sách item snapshot (`unitPrice`, `quantity`, `productType`, `size`), `usedPoints`, `userGreenPoints`.
   - Tính `subtotal`, `shippingFee`, `maxUsedPoints`, `discountAmount`, `totalAmount`, `earnedPoints` và validate hạn mức điểm (`BR-002`..`BR-007`). Dùng chung cho cả `OrdersService` và `ShoppingPlansService.checkoutPreview()`.
3. **`OrderStateTransitionGuard`** (`orders/services/`):
   - Nhận `(paymentMethod, currentOrderStatus, currentPaymentStatus, actor, targetAction)`.
   - Xác thực chuyển đổi hợp lệ theo bảng 18 dòng State Machine (`BR-022`), trả trạng thái đích và cờ tác động phụ (hoàn kho, hoàn điểm, cộng điểm, lưu mã giao dịch VNPay).
4. **`CareScheduleService`** *(Phase 4, `care-plans/services/`)*:
   - Nhận `lastWateredAt` (UTC hoặc `null`), `wateringIntervalDays` (`1–30`), và thời điểm tham chiếu `now` (UTC).
   - Tính `nextWateringDate` (`YYYY-MM-DD` theo `Asia/Ho_Chi_Minh`), `isDue`, `overdueDays` và khung `[startUtc, endUtc]` của ngày lịch `GMT+7` (dùng chung cho đếm số đơn/ngày của Agent PAT — `ADR-016`).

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
| **Đặt đơn COD qua Agent / Liên kết `shoppingPlanId`** (`POST /orders`, P4) | 1 Transaction theo thứ tự khóa **`agent_tokens` (`FOR UPDATE`) → `users` (`FOR UPDATE`) → `shopping_plans` (`FOR UPDATE`) → `products` (`productId ASC`)** | Chống vượt `maxOrdersPerDay` song song, chống 2 request cùng convert 1 plan `DRAFT`, và không tạo AB-BA deadlock với luồng hủy đơn (`NFR-017`, `ADR-019`). |
| **Ghi nhận tưới nước Care Plan** (`POST /care-plans/:id/logs`, P4) | 1 Transaction: insert `care_logs` + cập nhật `care_plans.last_watered_at` khi `actionType === 'WATER'` | Bảo đảm nhật ký và mốc tính hạn tưới luôn nhất quán (`BR-035`). |

### 5.2. Kiến trúc sự kiện nội bộ (`@nestjs/event-emitter` — Phase 2 & Phase 4)
- **Sự kiện 1 (`P2`): `product.restocked`** với payload `{ productId: string, productName: string }`:
  - **Điểm phát:** Chỉ phát từ `ProductsService.adjustStock()` **sau khi transaction cập nhật tồn kho đã commit**, khi `oldStock === 0 && newStock > 0` và sản phẩm đang khả dụng (`BR-016`).
  - **Listener (`NotificationsService`):** Truy vấn toàn bộ `user_id` trong `wishlists` theo `productId` và bulk-insert vào bảng `notifications` (`type = 'BACK_IN_STOCK'`, `metadata = { productId }`).
- **Sự kiện 2 (`P4`): `order.placed_by_agent`** với payload `{ orderId: string, userId: string, tokenId: string, tokenName: string, totalAmount: number }`:
  - **Điểm phát:** Chỉ phát từ `OrdersService.createCustomerOrder()` **sau khi transaction đặt đơn bởi Agent PAT commit** (`BR-034`).
  - **Listener (`NotificationsService`):** Insert bản ghi vào `notifications` (`type = 'AGENT_ORDER_PLACED'`, `metadata = { orderId, tokenId, tokenName, totalAmount }`).
- **Nguyên tắc Fail-Safe chung:** Mọi listener đều bọc `try/catch`, lỗi chỉ log mức `ERROR`, tuyệt đối không ném lỗi ngược về response gốc (`NFR-013`).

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
  - `mcp-server` *(Phase 4)*: Build từ `./mcp-server`, phụ thuộc `api` (`condition: service_healthy`), port `${MCP_PORT:-3001}:3001`, nhận `API_BASE_URL=http://api:3000/api/v1`, `FRONTEND_BASE_URL=${FRONTEND_BASE_URL:-http://localhost:5173}`, `MCP_GUEST_RATE_LIMIT_PER_MINUTE`, healthcheck trỏ `GET http://localhost:3001/health`.
- **Web Frontend (`frontend/`):** Quản lý trong cùng repository (đưa vào git từ `T-401`), chạy local qua `npm run dev` (cổng `5173`), chưa đóng gói thành service trong `docker-compose.yml` ở Phase 4.
- **Biến môi trường:** Khai báo đầy đủ trong `.env.example` (`NFR-015`, `NFR-021`), tách rõ nhóm P1, P2 (`VNP_*`), P3 (`SMTP_*`, `GOOGLE_CLIENT_ID`), P4 (`FRONTEND_BASE_URL`, `MCP_PUBLIC_URL`, `AGENT_*`, `MCP_*`).

---

## 7. Ranh giới triển khai theo Phase

| Phase | Modules & Thành phần kích hoạt | Migration |
| :---: | :--- | :--- |
| **Phase 1** | `health`, `auth` (email/password + refresh + cron), `users`, `categories`, `uploads`, `products` (CRUD, search, `US-10`, `US-12`, stock delta), `orders` (COD + Admin status), Seed Data, Swagger, Docker Compose, Unit Test >= 70% + Integration Test P1 | `InitPhase1Schema` (7 bảng P1, bao gồm cột nullable/default của P2–P3) |
| **Phase 2** | `reviews` (`US-13`, `US-18`) → `wishlists` + `notifications` (`US-11`, `product.restocked`) → `payments` (`US-07`, VNPay URL, IPN, Return, Expiry Cron, CLI `vnpay:mock-ipn`), `confirm-refund`, `isReviewed` trên `GET /orders/:id` | `AddPhase2Tables` (3 bảng: `reviews`, `wishlists`, `notifications`) |
| **Phase 3** | Green Points (`US-14`, kích hoạt tính/trừ/cộng/hoàn điểm trong `orders`), `auth` Google OAuth (`US-08`), `auth` Email Verification + Mailpit (`US-09`) | Không cần migration mới (hậu M3 bổ sung `AddEmailVerifyTokenIndex`) |
| **Phase 4** | Đưa `frontend/` vào git, `DualAuthGuard` + `AgentScopeGuard` (Default-Deny) + `AgentRateLimitGuard`, `agent-tokens`, `agent-audit`, `shopping-plans`, `care-plans` (`CareScheduleService`), `orders` (`shoppingPlanId` + Agent COD + `order.placed_by_agent`), `GET /llms.txt`, standalone `mcp-server/` (Streamable HTTP + OpenAPI typegen + CI job + Docker), giao diện `frontend/` Phase 4 | `AddAgentOrderPlacedNotificationEnum` (`transaction=false`) + `AddPhase4AgentNativeTables` (6 bảng P4 + `orders.created_by_agent_token_id`) |
