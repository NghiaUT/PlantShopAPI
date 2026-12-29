# Non-Functional Requirements — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md)
> **Tài liệu liên quan:** [functional-requirements.md](./functional-requirements.md) | [business-rules.md](./business-rules.md)
> **Mục đích:** Đặc tả toàn bộ yêu cầu phi chức năng (`NFR-001`..`NFR-021`) về bảo mật, concurrency, tính toàn vẹn dữ liệu, hiệu năng tìm kiếm, độ tin cậy, kiểm thử và vận hành (bao gồm Phase 4 Agent-Native & Standalone MCP Server) để mọi phiên làm việc tuân thủ đúng chuẩn kỹ thuật đã chốt trong PRD.

---

## 1. Bảo mật (Security)

### `NFR-001` — HTTP Hardening, CORS & Ẩn lỗi nội bộ
- **Phase:** `P1` | **Phạm vi:** Toàn hệ thống
- **Yêu cầu bắt buộc:**
  - Bật middleware `helmet` để thiết lập các HTTP security headers.
  - Cấu hình CORS theo biến môi trường `CORS_ORIGINS` (mặc định `*` trên môi trường local).
  - Global Exception Filter chuẩn hóa mọi ngoại lệ chưa bắt thành HTTP `500` với `errorCode: "INTERNAL_SERVER_ERROR"`.
  - **Tuyệt đối ẩn stack trace** và chi tiết lỗi DB/nội bộ khỏi HTTP response; chỉ ghi log ở phía server.
  - **Ngoại lệ:** `GET /api/v1/payments/vnpay-ipn` bypass cả Global Transform Interceptor lẫn Global Exception Filter (trả JSON thô `{ "RspCode", "Message" }` với HTTP `200`). *(Phase 4: `GET /llms.txt` bypass prefix `/api/v1` và `TransformResponseInterceptor` để trả `text/plain`.)*

### `NFR-002` — Rate Limiting có chọn lọc
- **Phase:** `P1` | **Phạm vi:** Auth endpoints
- **Yêu cầu bắt buộc:**
  - Bật `@nestjs/throttler` (in-memory) **chỉ áp dụng cục bộ** cho 2 endpoint:
    - `POST /api/v1/auth/login`
    - `POST /api/v1/auth/register`
  - Ngưỡng: tối đa **`10 request / phút / IP`**; vượt ngưỡng trả HTTP `429` với `errorCode: "TOO_MANY_REQUESTS"`.
  - **Không** áp dụng rate limit cho các endpoint đặt hàng, nhập kho, VNPay IPN nhằm tránh gây nhiễu cho các bài test concurrency.

### `NFR-003` — Input Validation, Chống Mass Assignment & Parse Query Boolean
- **Phase:** `P1` | **Phạm vi:** Toàn bộ DTO & Route Params
- **Yêu cầu bắt buộc:**
  - Bật toàn cục `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` để chặn mass assignment các trường nhạy cảm (`role`, `greenPoints`, `status`, `stock`, `productType` khi PATCH).
  - Mọi route parameter kiểu UUID sử dụng `ParseUUIDPipe`; lỗi validation và lỗi UUID trả chuẩn `400 VALIDATION_ERROR` kèm `details: [{ "field": "...", "message": "..." }]`.
  - Các query parameter kiểu boolean (`isPetFriendly`, `isActive`) **bắt buộc** dùng custom `@Transform(({ value }) => value === 'true' ? true : value === 'false' ? false : value)` kết hợp `@IsBoolean()`. **Cấm** dùng `@Type(() => Boolean)` (vì `'false'` sẽ bị ép thành `true`).

### `NFR-004` — Bảo vệ dữ liệu nhạy cảm & Cô lập tài nguyên
- **Phase:** `P1` (mở rộng `P2`/`P3`) | **Phạm vi:** Auth, Users, Orders, Reviews, Notifications
- **Yêu cầu bắt buộc:**
  - Mật khẩu hash bằng `bcrypt`; cột `password_hash` trên entity `User` đặt `select: false`, tuyệt đối không trả trong bất kỳ response nào.
  - Access token là JWT stateless (hạn `15m`, payload `{ sub, email, role }`); `JwtAuthGuard` **không** query DB mỗi request.
  - Truy cập đơn hàng (`GET /orders/:id`, `PATCH /orders/:id/cancel`), order item khi review (`POST /reviews`), hoặc thông báo (`PATCH /notifications/:id/read`) của user khác **trả `404`** thay vì `403` để tránh lộ sự tồn tại của ID.
  - Endpoint `GET /api/v1/products/:id/reviews` chỉ trả `fullName` người đánh giá, không lộ `email`.

### `NFR-005` — Bảo mật Refresh Token (SHA-256, Atomic Rotation & Reuse Detection)
- **Phase:** `P1` | **Phạm vi:** Auth (`FR-003`, `FR-004`, `FR-005`)
- **Yêu cầu bắt buộc:**
  - Refresh token không lưu plaintext; chỉ lưu dạng băm **`SHA-256`** (`token_hash`, `UNIQUE`) trong bảng `refresh_tokens`.
  - Luồng `POST /api/v1/auth/refresh` gói trọn trong **1 database transaction**:
    1. Chạy atomic SQL:
       ```sql
       UPDATE refresh_tokens
       SET revoked_at = NOW()
       WHERE token_hash = :tokenHash AND revoked_at IS NULL AND expires_at > NOW()
       RETURNING id, user_id
       ```
    2. Nếu `affected === 1`: insert bản ghi refresh token mới (hạn `1d` tính từ lúc refresh), commit và trả `200`.
    3. Nếu `affected === 0`: truy vấn `SELECT user_id, revoked_at FROM refresh_tokens WHERE token_hash = :tokenHash`:
       - Nếu tồn tại và `revoked_at IS NOT NULL` (phát hiện reuse hoặc request thua race song song) → chạy `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = :userId AND revoked_at IS NULL`, commit việc thu hồi toàn bộ phiên của user và trả `401 TOKEN_REUSE_DETECTED`.
       - Ngược lại (không tồn tại hoặc đã hết hạn) → rollback và trả `401 INVALID_REFRESH_TOKEN`.
  - Luồng `POST /api/v1/auth/logout` **xóa bản ghi** (`DELETE`), không đặt `revoked_at`, để việc gửi lại token đã logout chỉ trả `401 INVALID_REFRESH_TOKEN` mà không kích hoạt thu hồi toàn bộ phiên.

### `NFR-006` — Dọn dẹp Refresh Token hết hạn tự động
- **Phase:** `P1` | **Phạm vi:** Scheduler (`@nestjs/schedule`)
- **Yêu cầu bắt buộc:**
  - Cron job chạy **1 lần/ngày lúc `03:00`**, thực thi:
    ```sql
    DELETE FROM refresh_tokens WHERE expires_at < NOW() - INTERVAL '7 days'
    ```

### `NFR-007` — Bảo mật Upload File & Xác thực Image Key
- **Phase:** `P1` | **Phạm vi:** Uploads & Admin Products (`FR-011`, `FR-015`)
- **Yêu cầu bắt buộc:**
  - Giới hạn kích thước tối đa **`5MB`/ảnh** (vượt → `400 FILE_TOO_LARGE`).
  - Kiểm tra **magic bytes** (không chỉ tin phần mở rộng hay MIME header) cho phép duy nhất `JPEG`, `PNG`, `WebP` (sai → `400 INVALID_FILE_TYPE`).
  - Đổi tên file bằng UUID, lưu vào Docker Volume tại `${UPLOAD_DIR}/products/<uuid>.<ext>`.
  - Chỉ lưu `key` tương đối (`products/<uuid>.<ext>`) trong DB; build full URL động từ `${PUBLIC_BASE_URL}/uploads/${key}`.
  - `POST/PATCH /api/v1/admin/products` chỉ chấp nhận mỗi phần tử trong `imageKeys` khớp regex `^products/<uuid>\.(jpg|png|webp)$` **VÀ** file tồn tại thực tế trên volume (sai → `400 INVALID_IMAGE_KEY`).

---

## 2. Concurrency & Tính toàn vẹn dữ liệu (Concurrency & Data Integrity)

### `NFR-008` — Đặt hàng nguyên tử & Chống Deadlock
- **Phase:** `P1` (mở rộng `P2`/`P3`) | **Phạm vi:** `POST /api/v1/orders` (`FR-016`)
- **Yêu cầu bắt buộc:**
  - Toàn bộ thao tác tạo đơn gói trong **1 transaction**.
  - Khóa dòng `users` bằng `SELECT ... FOR UPDATE` trước khi đếm số đơn VNPay `PENDING/UNPAID` (chặn vượt quá 2 đơn chờ song song) và trước khi kiểm tra/trừ `green_points`.
  - Sắp xếp danh sách `items` theo `productId` tăng dần trước khi trừ kho để **chống deadlock** khi 2 đơn đặt cùng tập sản phẩm.
  - Trừ kho từng sản phẩm bằng câu lệnh nguyên tử:
    ```sql
    UPDATE products
    SET stock = stock - :qty
    WHERE id = :id
      AND stock >= :qty
      AND is_active = true
      AND EXISTS (SELECT 1 FROM categories c WHERE c.id = category_id AND c.is_active)
    RETURNING id, name, price, product_type, size
    ```
  - Nếu không cập nhật được dòng nào: `SELECT` lại sản phẩm để phân biệt đúng lỗi (`400 PRODUCT_NOT_AVAILABLE` hoặc `409 INSUFFICIENT_STOCK`, kèm `details: { "productId": ... }`) rồi **rollback toàn bộ transaction**.

### `NFR-009` — Điều chỉnh tồn kho nguyên tử theo Delta
- **Phase:** `P1` | **Phạm vi:** `PATCH /api/v1/admin/products/:id/stock` (`FR-015`)
- **Yêu cầu bắt buộc:**
  - Thực thi cập nhật nguyên tử:
    ```sql
    UPDATE products
    SET stock = stock + :delta
    WHERE id = :id AND stock + :delta >= 0
    RETURNING stock
    ```
  - Nếu không có dòng nào được cập nhật: kiểm tra sự tồn tại của sản phẩm để trả chính xác `404 NOT_FOUND` (không tồn tại) hoặc `409 STOCK_WOULD_BE_NEGATIVE` (tồn kho sẽ âm).

### `NFR-010` — Tính toán Rating an toàn Concurrency
- **Phase:** `P2` | **Phạm vi:** `POST /api/v1/reviews`, `PATCH /api/v1/admin/reviews/:id/status` (`FR-025`, `FR-026`)
- **Yêu cầu bắt buộc:**
  - Khi tạo review hoặc thay đổi trạng thái review (`VISIBLE` ↔ `HIDDEN`), **bắt buộc** khóa dòng sản phẩm bằng `SELECT ... FOR UPDATE` trong cùng transaction trước khi aggregate lại `avg_rating` (làm tròn 2 chữ số thập phân) và `rating_count` từ các review `VISIBLE`.

---

## 3. Hiệu năng & Tìm kiếm (Performance & Search)

### `NFR-011` — Tìm kiếm tiếng Việt không dấu an toàn SQL
- **Phase:** `P1` | **Phạm vi:** `GET /api/v1/products`, `GET /api/v1/admin/products` (`FR-012`, `FR-015`)
- **Yêu cầu bắt buộc:**
  - Ở tầng service, khi tạo hoặc cập nhật sản phẩm, tính và lưu cột `products.search_text` = chuẩn hóa `name + ' ' + scientific_name` sang chữ thường, bỏ dấu tiếng Việt và chuyển `đ → d`.
  - Từ khóa `q` từ client được chuẩn hóa theo đúng quy trình trên, **escape ký tự wildcard `%` và `_`**, và truy vấn bằng toán tử `ILIKE`.

### `NFR-012` — Thiết kế Database, Độ chính xác số học, Timezone & Indexing
- **Phase:** `P1` (7 bảng), `P2` (3 bảng) | **Phạm vi:** PostgreSQL & TypeORM
- **Yêu cầu bắt buộc:**
  - Sử dụng `SnakeNamingStrategy` trong TypeORM; **luôn đặt `synchronize: false`** (100% thay đổi schema qua TypeORM Migrations).
  - Migration P1 tạo toàn bộ cột của 7 bảng P1 (`users`, `refresh_tokens`, `categories`, `products`, `product_images`, `orders`, `order_items`), bao gồm các cột phục vụ P2–P3 với giá trị nullable hoặc default. Migration P2 tạo riêng 3 bảng (`reviews`, `wishlists`, `notifications`).
  - Mọi bảng có khóa chính `id` (`uuid`) và 2 cột `created_at`, `updated_at` (`timestamptz`, lưu UTC).
  - **Tiền tệ (VND — số nguyên, không dùng float):**
    - Đơn giá (`products.price`, `order_items.unit_price`): `integer` (`CHECK > 0`, trần `50.000.000đ`).
    - Tổng tiền đơn hàng (`orders.subtotal`, `shipping_fee`, `discount_amount`, `total_amount`): `bigint` kèm TypeORM column transformer sang `number` để tránh tràn `int4` (đơn tối đa 20 dòng × 99 × 50M ≈ 99 tỷ VND).
  - **Ràng buộc khóa ngoại & CHECK:**
    - `products.category_id` → `ON DELETE RESTRICT`.
    - `product_images.product_id` → `ON DELETE CASCADE`, `UNIQUE(product_id, key)`.
    - `order_items.product_id` → `ON DELETE RESTRICT`, `quantity CHECK > 0`.
    - `products.stock CHECK >= 0`, `users.green_points CHECK >= 0`, `reviews.rating CHECK 1..5`, `reviews.order_item_id UNIQUE`, `wishlists UNIQUE(user_id, product_id)`.
  - **Index bắt buộc cho Cron VNPay:** Composite index `(payment_method, order_status, payment_status, payment_expires_at)` trên bảng `orders`.

---

## 4. Độ tin cậy, Idempotency & Khả năng chịu lỗi (Reliability)

### `NFR-013` — Idempotency & Cô lập lỗi sự kiện nội bộ
- **Phase:** `P1`–`P3` | **Phạm vi:** API & Event Emitter
- **Yêu cầu bắt buộc:**
  - Các thao tác bắt buộc **idempotent**:
    - `POST /api/v1/auth/logout` (token không tồn tại vẫn trả `200`).
    - `POST /api/v1/wishlists/:productId` và `DELETE /api/v1/wishlists/:productId` (trùng / không tồn tại vẫn trả `200`).
    - `GET /api/v1/auth/verify-email` (đã xác thực vẫn trả `200`).
    - `PATCH /api/v1/admin/reviews/:id/status` (đổi sang trạng thái hiện tại trả `200`, không tính lại rating).
    - `GET /api/v1/payments/vnpay-ipn` (gọi lặp trả `RspCode = '02'`, không thay đổi trạng thái hay hoàn/trừ kho lặp).
    - `npm run seed` (upsert theo email/slug, chạy lặp không nhân đôi dữ liệu).
  - Mọi chuyển đổi trạng thái đơn hàng phải dùng điều kiện `WHERE` nguyên tử và chỉ thực thi tác động phụ (cộng/hoàn kho, cộng/hoàn điểm) khi `affected === 1`.
  - Sự kiện nội bộ `product.restocked` (`@nestjs/event-emitter`) chỉ được phát **sau khi transaction nhập kho commit**; listener phải **fail-safe** (nếu gặp lỗi chỉ ghi log `ERROR`, tuyệt đối không làm fail response nhập kho của Admin).

---

## 5. Kiểm thử & Cổng chất lượng (Testing & Quality Gates)

### `NFR-014` — Chiến lược Unit Test & Integration Test bắt buộc
- **Phase:** `P1` (nền tảng), mở rộng `P2`–`P3` | **Phạm vi:** Jest (Unit + Integration)
- **Tiêu chí nghiệm thu:**
  - **Unit Test Coverage:** `coverageThreshold.global` bắt buộc đạt **`lines >= 70%`** và **`statements >= 70%`**. **Cấm** loại bỏ file khỏi `collectCoverageFrom` để làm đẹp số liệu.
  - **Pure Services bắt buộc tách riêng & viết table-driven tests:**
    - `PlantMatchScoringService` (`US-10`)
    - `OrderPricingService` (`US-05`, `US-14`)
    - `OrderStateTransitionGuard` (`US-06`, `US-07`, `US-17`)
  - **4 Kịch bản Integration Test bắt buộc trên PostgreSQL thật** (chạy đồng thời bằng `Promise.all`):
    1. **(P1)** 2 đơn đặt tranh chấp sản phẩm tồn kho cuối cùng → đúng **1** đơn thành công, đơn còn lại `409 INSUFFICIENT_STOCK`.
    2. **(P1)** Đơn có item thứ 2 thiếu hàng → rollback toàn bộ đơn (item thứ 1 không bị trừ kho).
    3. **(P1, mở rộng P3)** Admin bấm chuyển `DELIVERED` 2 lần song song → chỉ **1** request có `affected === 1`; ở P3 điểm `earnedPoints` chỉ được cộng đúng **1 lần**.
    4. **(P2)** VNPay IPN gọi lặp nhiều lần → lần đầu `RspCode = '00'`, các lần sau `RspCode = '02'`, trạng thái đơn và kho không bị thay đổi lặp.

---

## 6. Triển khai, Vận hành & Quy chuẩn dự án (Deployment & Operations)

### `NFR-015` — Đóng gói Docker, Seed Data, Biến môi trường & Tài liệu
- **Phase:** `P1` (mở rộng `P2`–`P3`) | **Phạm vi:** DevOps & Documentation
- **Yêu cầu bắt buộc:**
  - **Docker Compose chạy một chạm (`docker-compose.yml`):**
    - Entrypoint container backend tự chạy `migration:run` trước khi khởi động app.
    - Cấu hình healthcheck trỏ về `GET /health`.
    - Mount Docker Volume cho `UPLOAD_DIR` để giữ ảnh bền vững qua các lần restart.
    - Tích hợp service Mailpit ở Phase 3 cho luồng xác thực email local.
  - **Seed Data idempotent (`npm run seed` / `AUTO_SEED=true`):**
    - Chạy qua 1 lệnh duy nhất, upsert theo `email`/`slug` để chạy lại không nhân đôi dữ liệu.
    - Dữ liệu mẫu tối thiểu: `1` Admin, `2` Customer (tài khoản & mật khẩu mẫu ghi rõ trong `README.md`), `4–5` danh mục, `20–30` cây cảnh đủ tổ hợp ánh sáng/tưới/độc tính (test `US-10`), `6–10` chậu & đất (test `US-12`), ảnh mẫu copy từ `seed/assets/` vào volume, và vài đơn `DELIVERED` của Customer thứ nhất (test `US-13`).
  - **Biến môi trường (`.env.example` đầy đủ):**
    - P1: `PORT`, `TZ=Asia/Ho_Chi_Minh`, `DATABASE_URL`, `CORS_ORIGINS`, `AUTO_SEED=false`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES=15m`, `JWT_REFRESH_EXPIRES=1d`, `PUBLIC_BASE_URL`, `UPLOAD_DIR`.
    - P2: `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `VNP_URL`, `VNP_RETURN_URL` (trỏ tới `/api/v1/payments/vnpay-return`).
    - P3: `SMTP_HOST`, `SMTP_PORT`, `GOOGLE_CLIENT_ID`.
  - **Công cụ test VNPay local:** Cung cấp CLI script `npm run vnpay:mock-ipn -- <orderId> [success|fail]` ký HMAC-SHA512 thật và gọi vào `/api/v1/payments/vnpay-ipn` (không tạo endpoint mock trong API).
  - **Tài liệu & Git:** Swagger UI đầy đủ tại `/docs` cho toàn bộ endpoint; `README.md` đầy đủ hướng dẫn chạy & tài khoản mẫu; mọi commit tuân thủ **Conventional Commits**.

---

## 7. Yêu cầu phi chức năng mở rộng cho Phase 4 (Agent-Native & Standalone MCP)

### `NFR-016` — Bảo mật Agent Token (PAT), Default-Deny & Rate Limiting theo Token / IP
- **Phase:** `P4` | **Phạm vi:** Core API (`DualAuthGuard`, `AgentScopeGuard`, `AgentRateLimitGuard`) & `mcp-server/`
- **Yêu cầu bắt buộc:**
  - Agent PAT sinh ngẫu nhiên tối thiểu 32 bytes entropy với tiền tố cố định `ps_pat_`, chỉ trả raw token **1 lần duy nhất** lúc tạo. DB chỉ lưu `token_prefix` (tối đa 16 ký tự) và `token_hash = SHA-256(rawToken)` (`UNIQUE`, `select: false`).
  - **Mặc định chặn (Default-Deny):** Mọi route không khai báo `@AgentScope(...)` tự động trả `403 AGENT_SCOPE_DENIED` khi gọi bằng PAT. Cấm tuyệt đối `ADMIN` tạo hoặc dùng PAT; cấm PAT gọi `/agent-tokens*` và `/auth/*`.
  - **Giới hạn tần suất theo Token tại Core API:** `AGENT_TOKEN_RATE_LIMIT_PER_MINUTE` (env, mặc định **`60 request / phút / tokenId`**, vượt trả `429 TOO_MANY_REQUESTS`) — áp dụng cho mọi request mang PAT kể cả gọi REST trực tiếp, nhằm chống vòng lặp retry của LLM khi mọi kết nối từ container `mcp-server` chia sẻ chung IP nguồn.
  - **Giới hạn tần suất Guest tại `mcp-server/`:** `MCP_GUEST_RATE_LIMIT_PER_MINUTE` (env, mặc định **`30 request / phút / IP`**) áp riêng cho kết nối `/mcp` không mang `Authorization` header.

### `NFR-017` — Concurrency Hạn mức Đơn hàng Agent & Trật tự Khóa chống Deadlock
- **Phase:** `P4` | **Phạm vi:** `POST /api/v1/orders` (`FR-032`)
- **Yêu cầu bắt buộc:**
  - Khi đặt đơn COD bằng Agent PAT, transaction bắt buộc khóa hàng theo đúng thứ tự cố định:
    1. `SELECT ... FOR UPDATE` trên dòng `agent_tokens` (xác nhận token chưa thu hồi/hết hạn và đếm số đơn của token trong ngày `GMT+7`),
    2. `SELECT ... FOR UPDATE` trên dòng `users` (kiểm tra/trừ `green_points`),
    3. `SELECT ... FOR UPDATE` trên dòng `shopping_plans` (xác nhận `status = 'DRAFT'` và chỉ cho 1 request chuyển sang `CONVERTED`),
    4. Sắp xếp `items` theo `productId` tăng dần → atomic `UPDATE products ... RETURNING`.
  - Thứ tự `agent_tokens -> users -> shopping_plans -> products` bảo đảm tuyệt đối không xảy ra AB-BA deadlock với luồng hủy đơn (`users -> products`) hay 2 request song song đặt cùng 1 plan / chạm ngưỡng `maxOrdersPerDay`.

### `NFR-018` — Audit Trail tinh gọn & Fail-Safe cho Agent
- **Phase:** `P4` | **Phạm vi:** `AgentAuditInterceptor` (`FR-030`)
- **Yêu cầu bắt buộc:**
  - Chỉ ghi bản ghi vào `agent_audit_logs` cho: (a) các request mang PAT có HTTP method thay đổi dữ liệu (`POST`, `PATCH`, `DELETE`), và (b) các lỗi xác thực/phân quyền/hạn mức (`401`, `403`, `429`) xác định được chủ sở hữu token (`user_id`). **Không** ghi log cho các lệnh `GET` thành công để tránh phình DB và nhiễu nhật ký.
  - Đọc header tùy chọn `X-MCP-Tool` do `mcp-server/` truyền sang (làm sạch & cắt tối đa 100 ký tự) để lưu cột `mcp_tool`.
  - Quá trình ghi audit phải bọc `try/catch` **fail-safe**: lỗi ghi audit chỉ log mức `ERROR` phía server, không làm fail request nghiệp vụ chính.

### `NFR-019` — Nhất quán Ngày lịch `Asia/Ho_Chi_Minh` (`GMT+7`) cho Nghiệp vụ Phase 4
- **Phase:** `P4` | **Phạm vi:** `CareScheduleService`, `OrdersService` (`ADR-016`)
- **Yêu cầu bắt buộc:**
  - Toàn bộ cột thời gian trong DB giữ nguyên kiểu `timestamptz` (UTC).
  - Mọi phép tính theo "ngày lịch" ở Phase 4 — gồm xác định cây đến hạn tưới (`nextWateringDate <= today`) và xác định khung `[00:00:00, 23:59:59.999]` của "hôm nay" để đếm `maxOrdersPerDay` của Agent PAT — bắt buộc thực hiện tại server theo múi giờ **`Asia/Ho_Chi_Minh` (`GMT+7`)** thông qua pure helper dùng chung.

### `NFR-020` — Độc lập `mcp-server/`, Sinh Type từ OpenAPI & CI riêng
- **Phase:** `P4` | **Phạm vi:** `mcp-server/`, `.github/workflows/ci.yml`
- **Yêu cầu bắt buộc:**
  - `mcp-server/` nằm trong cùng repository nhưng có `package.json`, `tsconfig.json`, ESLint, Jest và `Dockerfile` độc lập (không chuyển root sang npm workspaces), tránh ảnh hưởng pipeline của `plantshop-api`.
  - Bổ sung job CI riêng cho `mcp-server/` (`format:check`, `lint`, `build`, `test:cov`) trong `.github/workflows/ci.yml`.
  - Kiểu dữ liệu REST của `mcp-server/` sinh tự động từ OpenAPI spec (`/docs-json`) bằng `openapi-typescript` và commit vào `mcp-server/src/generated/` để tránh lệch DTO giữa hai service.

### `NFR-021` — Cổng Kiểm thử & Đóng gói Phase 4
- **Phase:** `P4` | **Phạm vi:** Core API, `mcp-server/`, `frontend/`, Docker Compose
- **Tiêu chí nghiệm thu:**
  - **Core API (`plantshop-api`):** Duy trì `lines >= 70%` và `statements >= 70%` (không loại trừ file nghiệp vụ); tách thêm pure service `CareScheduleService` viết table-driven unit tests; bổ sung E2E Tests trên PostgreSQL (`IT-05`..`IT-07`) kiểm chứng Default-Deny, Scope, Concurrency hạn mức đơn/ngày + `shoppingPlanId` convert, quyền hủy đơn theo token và `AGENT_ORDER_PLACED`.
  - **Standalone MCP (`mcp-server/`):** Đạt `lines >= 70%` và `statements >= 70%` unit tests + bộ Integration Test `IT-08` sử dụng `@modelcontextprotocol/sdk` Client kết nối Streamable HTTP tới `mcp-server` gọi `plantshop-api` thật.
  - **Docker Compose & Frontend:** `docker-compose.yml` chạy sạch 4 services (`postgres`, `mailpit`, `api`, `mcp-server`) kèm healthcheck; `frontend/` được theo dõi trong git từ đầu Phase 4 (`T-401`) và chạy local cổng `5173` (`npm run dev`), kết nối với `api` qua `FRONTEND_BASE_URL` / `CORS_ORIGINS`.
