# Implementation Plan — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md) | [functional-requirements.md](../requirements/functional-requirements.md) | [non-functional-requirements.md](../requirements/non-functional-requirements.md) | [business-rules.md](../requirements/business-rules.md)
> **Thiết kế kỹ thuật:** [architecture.md](../architecture/architecture.md) | [data-model.md](../architecture/data-model.md) | [api-specification.md](../architecture/api-specification.md) | [technical-decisions.md](../architecture/technical-decisions.md)
> **Kế hoạch liên quan:** [task.md](./task.md) | [test-plan.md](./test-plan.md)
> **Mục đích:** Định nghĩa lộ trình triển khai, thứ tự thực hiện theo từng giai đoạn (`P1`–`P4`) và tiêu chí nghiệm thu tại mỗi mốc bàn giao (`M1`–`M4`).

---

## 1. Timeline & Mốc bàn giao (V1: 04/12/2026 – 31/12/2026; Phase 4: Theo thứ tự chặng, chưa ấn định ngày)

| Giai đoạn / Tuần | Thời gian     | Phạm vi thực hiện chính                                                                                                                                                                | Mốc bàn giao                                                  |
| :--------------- | :------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| **Tuần 1**       | 04/12 – 10/12 | Setup NestJS, Docker Compose, Migration P1 (7 bảng), Swagger `/docs`, `/health`, Auth (`US-01`, `US-02` + rate limit + cron dọn token), Categories (`US-19`), Uploads (`US-15`).       | Khung hạ tầng + Auth + Catalog cơ bản                         |
| **Tuần 2**       | 11/12 – 17/12 | Products CRUD/Restock (`US-16`), Tìm kiếm/lọc (`US-03`, `US-04`), Gợi ý (`US-10`, `US-12`), Orders COD (`US-05`, `US-06`, `US-17`), Seed Data, Unit Test >= 70% + Integration Test P1. | **M1 (17/12): Hoàn thành 100% Phase 1 (Core MVP)**            |
| **Tuần 3**       | 18/12 – 24/12 | Migration P2 (3 bảng), Review (`US-13`, `US-18`) → Wishlist & Notification (`US-11`) → VNPay Sandbox + IPN + Cron + CLI `vnpay:mock-ipn` (`US-07`) + Integration Test IPN.             | **M2 (24/12): Hoàn thành Phase 2 (Trải nghiệm & Thanh toán)** |
| **Tuần 4**       | 25/12 – 31/12 | Green Points (`US-14`) → Google OAuth (`US-08`) → Email Verification + Mailpit (`US-09`), regression test, rà coverage >= 70%, `README.md`, fresh Docker build.                        | **M3 (31/12): Hoàn thành Phase 3 & Đóng gói bàn giao V1**     |
| **Phase 4**      | *Chưa ấn định ngày* | Chặng 4.1 (Frontend git, Agent PAT, Default-Deny, Rate Limit, Audit) → 4.2 (Shopping Plan & `shoppingPlanId`) → 4.3 (`mcp-server/` Catalog/Plan/Order Tracking) → 4.4 (Care Plan `GMT+7`) → 4.5 (Agent COD Order & `AGENT_ORDER_PLACED`) → 4.6 (Frontend P4, `GET /llms.txt`, Docker Compose, E2E/MCP Integration & Docs). | **M4: Hoàn thành Phase 4 (Agent-Native Web & Standalone MCP)** |

> **Quy tắc ưu tiên khi thiếu thời gian:** Với V1, ưu tiên tuyệt đối hoàn thiện **100% Phase 1 + Review (`US-13`, `US-18`)** kèm đầy đủ Swagger, Unit Test >= 70% và Docker Compose. Với **Phase 4**, ưu tiên hoàn thiện theo thứ tự: **Token + Shopping Plan + `mcp-server/` (bắt buộc) → Care Plan → Agent đặt đơn COD trực tiếp** (xếp gần cuối vì rủi ro cao nhất và là tính năng opt-in).

---

## 2. Sơ đồ thứ tự thực thi (Execution Dependency Flow)

```mermaid
flowchart TD
    S11["Stage 1.1: Scaffold, Docker, Global Pipeline & /health"]
    S12["Stage 1.2: TypeORM Config & Migration P1 (7 Tables)"]
    S13["Stage 1.3: Users & Auth (JWT, Atomic Refresh, Cron)"]
    S14["Stage 1.4: Categories & Uploads (Magic Bytes)"]
    S15["Stage 1.5: Products, Search, US-10 & US-12"]
    S16["Stage 1.6: Orders COD & Admin State Machine"]
    S17["Stage 1.7: M1 Gate (Seed, Swagger, Unit >=70%, IT P1)"]

    S21["Stage 2.1: Migration P2 (reviews, wishlists, notifications)"]
    S22["Stage 2.2: Reviews (US-13, US-18) & Order isReviewed"]
    S23["Stage 2.3: Wishlists & Back-in-Stock Events (US-11)"]
    S24["Stage 2.4: VNPay, IPN, Return, Expiry Cron & CLI (US-07)"]

    S31["Stage 3.1: Green Points (US-14)"]
    S32["Stage 3.2: Google OAuth 2.0 (US-08)"]
    S33["Stage 3.3: Email Verification & Mailpit (US-09)"]
    S34["Stage 3.4: M3 Gate (Regression, README, Fresh Docker)"]

    S41["Stage 4.1: Frontend Git, Migrations P4, Agent PAT, Default-Deny & Audit"]
    S42["Stage 4.2: Shopping Plans, Checkout Preview & Order shoppingPlanId"]
    S43["Stage 4.3: Standalone mcp-server/ (Catalog, Plan & Tracking)"]
    S44["Stage 4.4: Care Plan (Pull-based GMT+7) & MCP Care Tools"]
    S45["Stage 4.5: Agent Direct COD Order, Cancel & AGENT_ORDER_PLACED"]
    S46["Stage 4.6: Frontend P4, /llms.txt, Docker Compose, E2E/MCP & M4 Gate"]

    S11 --> S12 --> S13 --> S14 --> S15 --> S16 --> S17
    S17 --> S21 --> S22 --> S23 --> S24
    S24 --> S31 --> S32 --> S33 --> S34
    S34 --> S41 --> S42 --> S43 --> S44 --> S45 --> S46
```

---

## 3. Chi tiết lộ trình triển khai theo Phase

### 3.1. Phase 1 — Core MVP (Nhóm `M`, Mốc M1: 17/12)

1. **Stage 1.1 — Khởi tạo hạ tầng & Global Pipeline (`T-101`..`T-103`):**
   - Khởi tạo NestJS (TypeScript), ESLint/Prettier, `.env.example` và `env.validation.ts`.
   - Cấu hình `docker-compose.yml` (`postgres`, `api`, volume `uploads_data`, entrypoint tự chạy `migration:run` và `AUTO_SEED=true`, healthcheck trỏ `/health`).
   - Thiết lập `main.ts`: `helmet`, `CORS_ORIGINS`, global prefix `/api/v1` (exclude `/health`), Swagger UI `/docs`, static route `/uploads/*`.
   - Xây dựng `common/`: `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, `ParseUUIDPipe`, custom `@TransformBoolean`, `BigintTransformer`, `TransformResponseInterceptor`, `AllExceptionsFilter` (ẩn stack trace, chuẩn hóa `errorCode`), `GET /health`.
2. **Stage 1.2 — Database Schema P1 (`T-104`):**
   - Cấu hình `TypeOrmModule` với `SnakeNamingStrategy` và `synchronize: false`.
   - Tạo và chạy Migration `InitPhase1Schema` cho toàn bộ 7 bảng P1 (`users`, `refresh_tokens`, `categories`, `products`, `product_images`, `orders`, `order_items`), bao gồm sẵn các cột nullable/default phục vụ P2–P3 (`ADR-001`).
3. **Stage 1.3 — Users & Auth (`T-105`..`T-107`):**
   - `UsersModule`: `User` entity (`passwordHash` đặt `select: false`), `GET /api/v1/users/me`.
   - `AuthModule`: `POST /auth/register` (`201`, không trả token), `POST /auth/login` (`200`, cặp token), stateless `JwtAuthGuard`, `RolesGuard`, gắn `@nestjs/throttler` **chỉ cục bộ** cho `login` & `register` (10 req/phút/IP).
   - Triển khai `POST /auth/refresh` (SHA-256 + atomic `UPDATE ... RETURNING` + reuse detection thu hồi toàn bộ phiên), `POST /auth/logout` (hard-delete idempotent) và `RefreshTokenCleanupJob` (`0 3 * * *`).
4. **Stage 1.4 — Categories & Uploads (`T-108`..`T-109`):**
   - `CategoriesModule`: `GET /categories`, `GET/POST/PATCH/DELETE /admin/categories*`, tự sinh `slug` tiếng Việt kebab-case, `CATEGORY_SLUG_EXISTS`, `CATEGORY_IN_USE` (`ON DELETE RESTRICT`).
   - `UploadsModule`: `POST /uploads/products` (Admin, Multer max 5MB, kiểm tra magic bytes JPEG/PNG/WebP, đổi tên UUID, lưu `${UPLOAD_DIR}/products/<uuid>.<ext>`).
5. **Stage 1.5 — Products, Search & Recommendations (`T-110`..`T-112`):**
   - Admin Products (`GET/POST/PATCH /admin/products*`, `PATCH /admin/products/:id/stock` atomic delta): validate ma trận trường theo `productType` (`BR-009`), verify `imageKeys` khớp regex và tồn tại trên volume, tự sinh `search_text` (`đ -> d`, bỏ dấu).
   - Public Products (`GET /products`, `GET /products/:id`): chỉ trả sản phẩm khả dụng (`BR-001`), escape `%` và `_` khi `ILIKE`, parse `@TransformBoolean`, gợi ý phụ kiện `recommendedAccessories` (`US-12`).
   - Pure service `PlantMatchScoringService` & `POST /products/recommend` (`US-10`).
6. **Stage 1.6 — Orders COD & Admin State Machine (`T-113`..`T-115`):**
   - Tách 2 pure services: `OrderPricingService` (`BR-002`..`BR-007`) và `OrderStateTransitionGuard` (`BR-022`).
   - Customer COD (`POST /orders`, `GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/cancel`): khóa `users` (`FOR UPDATE`), sort `items` theo `productId ASC`, trừ kho nguyên tử `UPDATE ... RETURNING`, snapshot `order_items`, cô lập đơn người khác bằng `404`.
   - Admin Orders (`GET /admin/orders`, `GET /admin/orders/:id`, `PATCH /admin/orders/:id/status`): kiểm tra State Machine, hủy bắt buộc có `cancelReason`, hoàn kho khi `affected === 1`.
7. **Stage 1.7 — Cổng chất lượng M1 (`T-116`..`T-118`):**
   - Seed Data idempotent (`npm run seed`, copy `seed/assets/`, upsert theo email/slug).
   - Rà soát Swagger `/docs` toàn bộ endpoint P1.
   - Chạy Unit Tests đạt `lines >= 70%` & `statements >= 70%` và 3 Integration Tests P1 trên PostgreSQL thật.
   - Kiểm chứng chạy 1 chạm `docker compose up --build`.

---

### 3.2. Phase 2 — Trải nghiệm & Thanh toán (Nhóm `S`, Mốc M2: 24/12)

> Thực hiện tuần tự theo đúng thứ tự ưu tiên trong PRD: **Review (`US-13`, `US-18`) → Wishlist & Notification (`US-11`) → VNPay (`US-07`)**.

1. **Stage 2.1 — Migration P2 (`T-201`):**
   - Tạo và chạy Migration `AddPhase2Tables` tạo 3 bảng: `reviews`, `wishlists`, `notifications`.
2. **Stage 2.2 — Reviews (`T-202`..`T-203`):**
   - Implement `ReviewsModule`: `GET /products/:id/reviews` (chỉ `VISIBLE`, chỉ lộ `fullName`), `POST /reviews` (kiểm tra sở hữu `404`, `DELIVERED` `409`, `UNIQUE(order_item_id)` `409`, `SELECT ... FOR UPDATE` dòng `products` để tính lại `avgRating`/`ratingCount`), `GET /admin/reviews`, `PATCH /admin/reviews/:id/status` (idempotent).
   - Bổ sung cờ `isReviewed` trên từng item trong `GET /orders/:id`.
3. **Stage 2.3 — Wishlists & Notifications (`T-204`..`T-205`):**
   - `WishlistsModule`: `GET /wishlists` (kèm `isAvailable`), `POST/DELETE /wishlists/:productId` (idempotent).
   - `NotificationsModule`: lắng nghe `product.restocked` (`@nestjs/event-emitter`, chỉ phát từ Admin restock **sau commit** khi `oldStock === 0 && newStock > 0` và sản phẩm khả dụng; listener fail-safe); `GET /notifications`, `PATCH /notifications/:id/read` (cô lập `404`).
4. **Stage 2.4 — VNPay Sandbox, IPN, Return, Cron & CLI (`T-206`..`T-209`):**
   - Mở rộng `OrdersModule`: hỗ trợ `paymentMethod = 'VNPAY'`, giới hạn tối đa 2 đơn chờ (`SELECT ... FOR UPDATE` dòng `users`), `vnp_TxnRef` 32 hex, `paymentExpiresAt = createdAt + 15m`, trả `paymentUrl` ký HMAC-SHA512 **1 lần duy nhất**, thêm `PATCH /admin/orders/:id/confirm-refund`.
   - `PaymentsModule`: `GET /payments/vnpay-ipn` (bypass Interceptor & Exception Filter, xử lý 6 bước `RspCode`, xử lý IPN đến muộn `REFUND_PENDING`), `GET /payments/vnpay-return` (chỉ đọc).
   - `VnpayOrderExpiryJob` (`*/5 * * * *`) & CLI `scripts/vnpay-mock-ipn.ts` (`npm run vnpay:mock-ipn -- <orderId> [success|fail]`).
   - Integration Test #4 (IPN gọi lặp idempotent) & nghiệm thu M2.

---

### 3.3. Phase 3 — Mở rộng (Nhóm `C`, Mốc M3: 31/12)

1. **Stage 3.1 — Green Points (`T-301`):**
   - Kích hoạt tính `maxUsedPoints`, `discountAmount`, trừ `green_points` khi tạo đơn, hoàn 100% `usedPoints` khi hủy đơn, cộng `earnedPoints` đúng 1 lần khi `SHIPPING -> DELIVERED` (`is_points_awarded = true`). Mở rộng Integration Test #3.
2. **Stage 3.2 — Google OAuth 2.0 (`T-302`):**
   - `POST /auth/google`: verify `idToken` (`GOOGLE_CLIENT_ID`), kiểm tra `email_verified`, thực thi 3 nhánh xử lý theo email trong 1 transaction chống pre-hijacking (`BR-027`).
3. **Stage 3.3 — Email Verification & Mailpit (`T-303`):**
   - Bổ sung service `mailpit` vào `docker-compose.yml`; implement `POST /auth/verify-email/request` và `GET /auth/verify-email` (token 24h hash, idempotent).
4. **Stage 3.4 — Cổng nghiệm thu cuối M3 (`T-304`..`T-306`):**
   - Hoàn thiện test P3, chạy full regression suite, kiểm tra `coverageThreshold >= 70%`, hoàn thiện `README.md` & `.env.example`, kiểm chứng fresh `docker compose up --build`.

---

### 3.4. Phase 4 — Agent-Native Web & Standalone MCP Server (Mốc M4 — 6 chặng tuần tự, chưa ấn định ngày)

1. **Stage 4.1 — Nền tảng Git Frontend, Migrations P4, Agent PAT, Default-Deny, Rate Limit & Audit (`T-401`..`T-404`):**
   - Đưa `frontend/` vào git (`T-401`), cập nhật `.env.example` & `env.validation.ts` cho biến Phase 4 (`FRONTEND_BASE_URL`, `MCP_PUBLIC_URL`, `AGENT_*`).
   - Tạo và chạy 2 migrations theo đúng thứ tự: `AddAgentOrderPlacedNotificationEnum` (`transaction = false`) → `AddPhase4AgentNativeTables` (6 bảng P4 + `orders.created_by_agent_token_id` + indexes).
   - Implement `AgentTokensModule` (JWT-only, `CUSTOMER`-only, SHA-256, max 5 active, hạn `7`/`30`/`90` ngày, bất biến, check `isEmailVerified` + địa chỉ cố định + hạn mức khi bật `order`), `DualAuthGuard`, `AgentScopeGuard` (mặc định chặn route không có `@AgentScope`), `AgentRateLimitGuard` (`60 req/phút/token`).
   - Implement `AgentAuditModule` + `AgentAuditInterceptor` (fail-safe, chỉ ghi `POST`/`PATCH`/`DELETE` và lỗi `401`/`403`/`429`, đọc `X-MCP-Tool`), gắn `@AgentScope(...)` cho toàn bộ endpoint V1 hợp lệ.
2. **Stage 4.2 — Shopping Plans, Xem trước báo giá & Liên kết `shoppingPlanId` (`T-405`..`T-406`):**
   - Implement `ShoppingPlansModule` (`POST/GET/PATCH /shopping-plans`, `PATCH .../archive`, `GET .../checkout-preview` tái sử dụng `OrderPricingService` không khóa kho, trả `handoffUrl`).
   - Mở rộng `POST /api/v1/orders` hỗ trợ trường tùy chọn `shoppingPlanId` (chuyển `DRAFT -> CONVERTED` nguyên tử trong cùng transaction cho luồng Web JWT, user được sửa giỏ hàng tự do).
3. **Stage 4.3 — Standalone `mcp-server/` (Catalog, Kế hoạch & Theo dõi đơn) (`T-407`..`T-409`):**
   - Khởi tạo `mcp-server/` độc lập (`package.json`, `tsconfig.json`, ESLint, Jest, `Dockerfile`, job CI riêng trong `.github/workflows/ci.yml`), pipeline `openapi-typescript` sinh types từ `/docs-json`, Streamable HTTP `/mcp`, `GET /health`, Guest IP rate limit (`30 req/phút/IP`), REST client chuyển tiếp `Authorization` + `X-MCP-Tool` và LLM Error Mapper.
   - Implement nhóm MCP Tools cho Catalog (Guest), Profile/Orders/Wishlist/Notifications và Shopping Plans + Resources (`categories`, `me/summary`, `plans/{planId}`) + Prompts (`plan-green-space`, `track-orders-and-restock`) + Unit Tests `mcp-server/` (`>= 70%`).
4. **Stage 4.4 — Care Plan Pull-based (`GMT+7`) & MCP Care Tools (`T-410`..`T-411`):**
   - Tách pure service thứ 4 `CareScheduleService` (tính `nextWateringDate`, `isDue`, `overdueDays` từ `last_watered_at` theo ngày lịch `Asia/Ho_Chi_Minh`) + implement `CarePlansModule` (`POST/GET/PATCH/DELETE /care-plans`, `GET /care-plans/due`, `POST /care-plans/:id/logs`).
   - Bổ sung 5 MCP Care Tools (`list_care_plans`, `get_due_care_tasks`, `create_care_plan`, `update_care_plan`, `log_care_action`), Resource `plantshop://care/due` và Prompt `daily-plant-care-briefing` trong `mcp-server/`, regen OpenAPI types + Unit Tests.
5. **Stage 4.5 — Agent Đặt & Hủy đơn COD trực tiếp + Thông báo `AGENT_ORDER_PLACED` (`T-412`..`T-413`):**
   - Mở rộng `OrdersModule` cho PAT scope `order`: khóa `agent_tokens -> users -> shopping_plans -> products`, chỉ COD từ `DRAFT` plan (items từ plan, địa chỉ từ token), kiểm tra `subtotal <= maxOrderSubtotal`, đếm số đơn/ngày `GMT+7`, check `allowUsePoints`, hủy chỉ đơn do chính token đó tạo; phát sự kiện `order.placed_by_agent` (post-commit, fail-safe) tạo thông báo `AGENT_ORDER_PLACED`.
   - Bổ sung 2 MCP Direct Order Tools (`place_cod_order_from_plan`, `cancel_agent_order`), regen OpenAPI types + Unit Tests.
6. **Stage 4.6 — Giao diện Frontend Phase 4, `GET /llms.txt`, Docker Compose, E2E/MCP & Nghiệm thu M4 (`T-414`..`T-417`):**
   - Implement `GET /llms.txt` trên `plantshop-api`, thêm service `mcp-server` vào `docker-compose.yml`, rà soát Swagger `/docs` & regen OpenAPI types cuối.
   - Implement các trang Phase 4 trên `frontend/`: Agent Hub (`/agent-hub`), Shopping Plans & Handoff (`/plans`, `/agent/checkout/:planId` nạp vào `CartContext` chuyển sang `CheckoutPage`), Care Plans (`/care-plans` đầy đủ CRUD + check-in) và hiển thị thông báo `AGENT_ORDER_PLACED`.
   - Viết E2E Tests `IT-05`..`IT-07` trên PostgreSQL thật + Integration Test `IT-08` (`@modelcontextprotocol/sdk` Client → `mcp-server` → `plantshop-api`).
   - Cập nhật `README.md` (ghi rõ hướng dẫn kết nối MCP & hạn chế PAT với OAuth connectors), xác nhận coverage `>= 70%` ở cả 2 service và fresh `docker compose down -v && docker compose up --build` (4 services healthy).

---

## 4. Ranh giới Out-of-Scope V1 & Phase 4 (Guardrails cho mọi phiên làm việc)

Tuyệt đối **không** thiết kế hoặc code thêm các tính năng sau:

- **V1:**
  - Chat trực tiếp trong hệ thống; Admin dashboard / báo cáo thống kê.
  - Khách tự hủy đơn sau khi Admin xác nhận; đổi/trả hàng sau `DELIVERED`.
  - Hoàn tiền tự động qua API VNPay; lấy lại `paymentUrl` / thanh toán lại đơn VNPay.
  - Danh mục đa cấp; sửa/xóa review của khách; job dọn file ảnh mồ côi trên volume.
  - Quên mật khẩu / đổi mật khẩu; chỉnh sửa thông tin `PATCH /users/me`; endpoint mock IPN trong API.
- **Phase 4:**
  - WebMCP (`navigator.modelContext`) và `/.well-known/mcp.json`.
  - OAuth 2.1 / Dynamic Client Registration cho MCP (chỉ dùng Scoped PAT Bearer).
  - Agent đặt trực tiếp đơn `VNPAY` (đơn VNPay luôn phải qua web).
  - Khung chat AI / LLM nhúng trên web; bộ MCP Tools cho `ADMIN`.
  - Cron tự nhắc chăm sóc cây, tự tạo Care Plan khi `DELIVERED` hoặc email nhắc tưới.
  - API sửa Agent Token (`PATCH /agent-tokens/:id`), ghi audit cho lệnh `GET` thành công, endpoint `POST /shopping-plans/:id/convert-order` và trang checkout riêng.
