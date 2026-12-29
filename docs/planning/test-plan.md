# Test Plan — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md) | [functional-requirements.md](../requirements/functional-requirements.md) | [non-functional-requirements.md](../requirements/non-functional-requirements.md) | [business-rules.md](../requirements/business-rules.md)
> **Thiết kế kỹ thuật:** [architecture.md](../architecture/architecture.md) | [data-model.md](../architecture/data-model.md) | [api-specification.md](../architecture/api-specification.md)
> **Kế hoạch liên quan:** [implementation-plan.md](./implementation-plan.md) | [task.md](./task.md)
> **Mục đích:** Định nghĩa chiến lược kiểm thử, ma trận test case cho 4 Pure Domain Services, kịch bản Integration Test concurrency trên PostgreSQL thật (`IT-01`..`IT-08`), kiểm thử bảo mật/hợp đồng API + `mcp-server/` và tiêu chí nghiệm thu tại mỗi mốc (`M1`–`M4`).

---

## 1. Mục tiêu chất lượng & Nguyên tắc (Quality Gates — `NFR-014`, `NFR-021`)

- **Ngưỡng bao phủ bắt buộc (`coverageThreshold.global` — áp dụng cho cả `plantshop-api` và `mcp-server/`):**
  - `lines >= 70%`
  - `statements >= 70%`
- **Quy tắc trung thực:** Tuyệt đối **không** loại bỏ file nghiệp vụ khỏi `collectCoverageFrom` để làm đẹp số liệu coverage.
- **Công cụ & Môi trường:**
  - **Unit Tests:** Jest (chạy độc lập cho `plantshop-api` và `mcp-server/`, không cần Postgres/Docker).
  - **Integration Tests:** Jest + Supertest + **PostgreSQL thật** (chạy qua Docker test DB hoặc container `postgres` sạch), thực thi concurrency bằng `Promise.all`; riêng `IT-08` dùng `@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport` kết nối `mcp-server` → `plantshop-api` thật.

---

## 2. Ma trận Table-Driven Unit Tests cho 4 Pure Services

### 2.1. `PlantMatchScoringService` (`US-10`, `BR-010`)

| Nhóm Test Case          | Đầu vào / Điều kiện                                                                              | Kết quả kỳ vọng                                                           |
| :---------------------- | :----------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------ |
| Lọc cứng (`hasPets`)    | `hasPets = true`, cây có `isPetFriendly = false`                                                 | Bị loại trước khi chấm điểm                                               |
| Điểm ánh sáng           | Lệch `0` / `1` / `2` bậc (`LOW_LIGHT=1`, `MEDIUM=2`, `BRIGHT=3`)                                 | Cộng `60` / `30` / `0` điểm                                               |
| Điểm chu kỳ tưới        | `\|plantDays - userDays\|` bằng `0, 1` / `2, 3` / `>= 4`                                         | Cộng `40` / `20` / `0` điểm                                               |
| Loại `matchScore = 0`   | Lệch 2 bậc ánh sáng và lệch > 3 ngày tưới                                                        | Bị loại khỏi kết quả                                                      |
| Tie-break & Giới hạn 10 | 15 cây thỏa mãn có `matchScore`, `avgRating`, `createdAt` khác nhau                              | Sắp xếp `matchScore DESC, avgRating DESC, createdAt DESC`, trả tối đa 10  |
| `warnings` độc tính     | `hasPets = false`, cây `isPetFriendly = false` có `toxicityNote` và có cây `toxicityNote = null` | Có `toxicityNote` → dùng note đó; `null` → `"Không an toàn cho thú cưng"` |

### 2.2. `OrderPricingService` (`US-05`, `US-14`, `BR-002`..`BR-007`)

| Nhóm Test Case             | Đầu vào / Điều kiện                                                 | Kết quả kỳ vọng                                                                            |
| :------------------------- | :------------------------------------------------------------------ | :----------------------------------------------------------------------------------------- |
| Miễn phí vận chuyển        | `subtotal = 500.000` (hoặc `> 500.000`), có `PLANT` cỡ `LARGE`      | `shippingFee = 0`                                                                          |
| Phí ship cơ bản            | `subtotal < 500.000`, chỉ có cây `SMALL`/`MEDIUM`                   | `shippingFee = 30.000`                                                                     |
| Phụ thu cây lớn            | `subtotal < 500.000`, có 2 cây `PLANT` cỡ `LARGE`                   | `shippingFee = 50.000` (phụ thu `20.000` chỉ cộng tối đa 1 lần)                            |
| Chậu `LARGE` không phụ thu | `subtotal < 500.000`, có `POT` cỡ `LARGE`, không có `PLANT` `LARGE` | `shippingFee = 30.000`                                                                     |
| Giới hạn tiêu điểm (P3)    | `usedPoints > Math.floor(subtotal / 10000)`                         | Throw `400 POINTS_EXCEED_LIMIT`                                                            |
| Thiếu số dư điểm (P3)      | `usedPoints > user.greenPoints`                                     | Throw `400 POINTS_NOT_ENOUGH`                                                              |
| Ví dụ chuẩn PRD (P3)       | `subtotal = 520.000`, `usedPoints = 50`, `userPoints >= 50`         | `discountAmount = 50.000`, `shippingFee = 0`, `totalAmount = 470.000`, `earnedPoints = 23` |

### 2.3. `OrderStateTransitionGuard` (`US-06`, `US-07`, `US-17`, `BR-022`)

- **Table-driven 18 chuyển đổi hợp lệ:** Kiểm thử đủ toàn bộ 18 dòng trong bảng State Machine (`BR-022`) cho cả `COD` và `VNPAY` (bao gồm tác nhân `CUSTOMER`, `ADMIN`, `SYSTEM/IPN`, `SYSTEM/CRON`), xác nhận trạng thái đích và cờ tác động kho/điểm.
- **Chuyển đổi bất hợp lệ (`409 INVALID_ORDER_TRANSITION`):**
  - Khách hủy đơn đã `CONFIRMED`, `SHIPPING`, `DELIVERED`, hoặc đơn VNPay đã `PAID`.
  - Admin duyệt đơn VNPay khi `paymentStatus = UNPAID`.
  - Admin nhảy cóc `PENDING -> SHIPPING` hoặc `CONFIRMED -> DELIVERED`.
  - Admin gọi `confirm-refund` khi không phải `CANCELLED & REFUND_PENDING`.

### 2.4. `CareScheduleService` (`US-23`, `BR-035`, `ADR-016`, Phase 4)

| Nhóm Test Case | Đầu vào / Điều kiện | Kết quả kỳ vọng |
| :--- | :--- | :--- |
| Biên ngày `GMT+7` trước/sau nửa đêm | `lastWateredAt = 2026-12-28T16:30:00Z` (`23:30 GMT+7` ngày 28), `interval = 1`, `now = 2026-12-28T17:05:00Z` (`00:05 GMT+7` ngày 29) | `lastWateredDate = 2026-12-28`, `nextWateringDate = 2026-12-29`, `todayGmt7 = 2026-12-29` → `isDue = true`, `overdueDays = 0` |
| Chưa đến hạn | `lastWateredDate = 2026-12-28`, `interval = 3`, `todayGmt7 = 2026-12-29` | `nextWateringDate = 2026-12-31`, `isDue = false`, `overdueDays = 0` |
| Quá hạn nhiều ngày | `lastWateredDate = 2026-12-20`, `interval = 3`, `todayGmt7 = 2026-12-29` | `nextWateringDate = 2026-12-23`, `isDue = true`, `overdueDays = 6` |
| Đổi `wateringIntervalDays` động | Cùng `lastWateredAt`, đổi `interval` từ `7` → `2` | `nextWateringDate` và `isDue` tính lại tức thì mà không cần cột tĩnh |
| `lastWateredAt = null` | Tạo mới với `lastWateredAt = null` tường minh | `isDue = true`, `overdueDays = 0`, `nextWateringDate = todayGmt7` |
| Khung ngày `GMT+7` cho Agent Order Limit | `now = 2026-12-28T17:00:01Z` (`00:00:01 GMT+7` ngày 29) | Trả đúng khoảng `[2026-12-28T17:00:00Z, 2026-12-29T17:00:00Z)` |

### 2.5. Unit Tests bổ trợ

- `vietnamese-text.util`: bỏ dấu tiếng Việt, chuyển `đ`/`Đ -> d`, slugify kebab-case, escape `%` và `_` cho `ILIKE`.
- `@TransformBoolean`: `'true' -> true`, `'false' -> false`, giá trị khác giữ nguyên để `@IsBoolean()` báo `400 VALIDATION_ERROR`.
- `crypto.util`: `SHA-256` hash nhất quán; ký và verify `HMAC-SHA512` VNPay.
- Ma trận trường `productType` (`BR-009`): bỏ qua trường không áp dụng thành `null`, cấm `PATCH` xóa trường bắt buộc bằng `null`, cấm sửa `stock`/`productType`.
- Phase 4 Guards & Validators: `DualAuthGuard`, `AgentScopeGuard` (default-deny trên route thiếu metadata), `AgentRateLimitGuard` (đếm riêng từng `tokenId`), `AgentAuditInterceptor` (bỏ qua `GET 200`, ghi mutating & lỗi `401`/`403`/`429`, fail-safe khi DB lỗi).
- `mcp-server/` Unit Tests (`>= 70%`): validation `zod` cho toàn bộ 21 tools, LLM Error Mapper (dịch mã lỗi `AppException` sang gợi ý Agent Hub / `handoffUrl`), Guest IP rate limiter, chuyển tiếp `Authorization` + `X-MCP-Tool`.

---

## 3. Integration Tests Concurrency bắt buộc trên PostgreSQL thật (`NFR-014`)

> Toàn bộ các kịch bản dưới đây chạy bằng `Promise.all` kết nối **PostgreSQL thật**.

| Mã          |    Phase    | Kịch bản kiểm thử                             | Điều kiện ban đầu                                                                                            | Kỳ vọng bắt buộc                                                                                                                                                                 |
| :---------- | :---------: | :-------------------------------------------- | :----------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`IT-01`** |    `P1`     | 2 đơn đặt tranh chấp món tồn kho cuối cùng    | Sản phẩm A có `stock = 1`; 2 request `POST /orders` đặt 1 món A chạy đồng thời                               | Đúng **1** request `201 Created`, **1** request `409 INSUFFICIENT_STOCK` (`details: { productId }`), DB `stock = 0`.                                                             |
| **`IT-02`** |    `P1`     | Item thứ 2 thiếu hàng -> Rollback toàn bộ đơn | Sản phẩm A `stock = 5`, sản phẩm B `stock = 1`; đơn đặt `[A: 2, B: 2]`                                       | Request trả `409 INSUFFICIENT_STOCK` (`details: { productId: B }`), **cả A (`5`) và B (`1`) giữ nguyên tồn kho**.                                                                |
| **`IT-03`** | `P1` + `P3` | Admin bấm `DELIVERED` 2 lần song song         | Đơn `COD` đang `SHIPPING`; 2 request `PATCH /admin/orders/:id/status { status: "DELIVERED" }` chạy đồng thời | Chỉ **1** request thành công (`affected === 1`), request còn lại `409 INVALID_ORDER_TRANSITION`; ở P3 `users.green_points` chỉ cộng đúng **1 lần** (`is_points_awarded = true`). |
| **`IT-04`** |    `P2`     | VNPay IPN gọi lặp                             | Đơn `VNPAY` đang `PENDING/UNPAID`; gọi `GET /payments/vnpay-ipn` hợp lệ lặp lại (song song & tuần tự)        | Lần đầu trả `{ RspCode: "00" }`, các lần sau trả `{ RspCode: "02" }`, đơn giữ `PENDING/PAID`, kho không bị tác động lặp.                                                         |
| **`IT-05`** |    `P4`     | Default-Deny, Scope, Chặn `ADMIN` & Per-Token Rate Limit | PAT chỉ có `["read"]` gọi `POST /reviews`, `POST /agent-tokens`, `PATCH /orders/:id/cancel`, `POST /shopping-plans`; `ADMIN` gọi `POST /agent-tokens`; PAT hợp lệ gọi vượt `60 req/phút` | Mọi route thiếu `@AgentScope` hoặc thiếu scope → `403 AGENT_SCOPE_DENIED`; `ADMIN` → `403 FORBIDDEN`; vượt ngưỡng token → `429 TOO_MANY_REQUESTS`; các lỗi `403`/`429` được ghi vào `agent_audit_logs` trong khi `GET 200` không ghi. |
| **`IT-06`** |    `P4`     | Concurrency Hạn mức đơn/ngày & `shoppingPlanId` Convert | (a) 2 request `POST /orders` song song (`Promise.all`) trên cùng 1 `DRAFT` plan; (b) PAT có `maxOrdersPerDay = 1` đặt song song 2 `DRAFT` plan khác nhau; (c) đặt đơn song song với hủy đơn cùng user | (a) Đúng **1** đơn `201` (`CONVERTED`), 1 đơn `409 SHOPPING_PLAN_NOT_DRAFT`; (b) Đúng **1** đơn `201`, 1 đơn `429 AGENT_DAILY_ORDER_LIMIT_EXCEEDED`; (c) Không deadlock (`agent_tokens -> users -> shopping_plans -> products`). |
| **`IT-07`** |    `P4`     | Agent Order Guards, Quyền hủy theo Token & `AGENT_ORDER_PLACED` | PAT A đặt đơn COD từ plan `DRAFT`; thử đặt `VNPAY`, vượt `maxOrderSubtotal`, tiêu điểm khi `allowUsePoints=false`; PAT B (cùng user) & PAT C (user khác) hủy đơn của PAT A | `VNPAY` → `403 AGENT_PAYMENT_METHOD_NOT_ALLOWED`; vượt `subtotal` → `403 AGENT_ORDER_AMOUNT_EXCEEDED`; `usedPoints > 0` → `403 AGENT_POINTS_NOT_ALLOWED`; tạo thành công phát thông báo `AGENT_ORDER_PLACED`; PAT B hủy → `403 AGENT_ORDER_CANCEL_FORBIDDEN`; PAT C hủy → `404 NOT_FOUND`; PAT A hủy → `200` hoàn kho/điểm. |
| **`IT-08`** |    `P4`     | End-to-End MCP SDK Client → `mcp-server` → `plantshop-api` | Chạy `plantshop-api` + PostgreSQL + `mcp-server` Streamable HTTP; dùng `@modelcontextprotocol/sdk` `Client` | Guest gọi `search_products`/`recommend_plants` thành công (gọi tool cần auth trả hướng dẫn Agent Hub); Customer PAT chạy trọn chuỗi `create_shopping_plan` → `preview_plan_checkout` (có `handoffUrl`) → `create_care_plan` → `get_due_care_tasks` → `log_care_action` → `place_cod_order_from_plan`; `agent_audit_logs` ghi đúng tên `mcp_tool`. |

---

## 4. Integration, Security & Contract Tests trọng yếu khác

### 4.1. Bảo mật & Xác thực (`P1`, `P3`)

- **Concurrent Refresh Token (`P1`):** 2 request `POST /auth/refresh` cùng mang `rt_A` chạy `Promise.all` → đúng **1** request `200`, request còn lại `401 TOKEN_REUSE_DETECTED` và thu hồi toàn bộ phiên của user đó.
- **Logout vs Reuse (`P1`):** `POST /auth/logout` xóa bản ghi; gọi lặp `logout` vẫn `200` (idempotent); gửi lại token đã logout tới `/auth/refresh` chỉ trả `401 INVALID_REFRESH_TOKEN` (không thu hồi các phiên khác).
- **Rate Limit có chọn lọc (`P1`):** Gọi > 10 lần/phút tới `POST /auth/login` hoặc `POST /auth/register` từ cùng IP → `429 TOO_MANY_REQUESTS`; gọi > 10 lần/phút tới `POST /orders` vẫn bình thường.
- **Mass Assignment & Boolean Query (`P1`):** Gửi `role: "ADMIN"` khi register hoặc `stock: 999` khi `PATCH /admin/products/:id` → `400 VALIDATION_ERROR`; `?isPetFriendly=false` lọc đúng cây `false`.
- **Resource Isolation (`P1`–`P2`):** Customer B truy cập `GET /orders/:id`, `PATCH /orders/:id/cancel`, `POST /reviews` (orderItem của A), `PATCH /notifications/:id/read` (của A) → đều trả **`404`**.
- **Upload Security (`P1`):** File đổi đuôi `.png` nhưng magic bytes không phải PNG → `400 INVALID_FILE_TYPE`; file > 5MB → `400 FILE_TOO_LARGE`; `imageKeys` không tồn tại trên volume → `400 INVALID_IMAGE_KEY`.
- **Google OAuth Pre-Hijacking (`P3`):** Email chưa verify đã có `passwordHash` và `refresh_tokens`, sau đó login Google cùng email → xóa `passwordHash`, thu hồi toàn bộ `refresh_tokens` cũ, gán `googleId` và `isEmailVerified = true`; đăng nhập lại bằng mật khẩu cũ thất bại (`401`).

### 4.2. Nghiệp vụ & Contract (`P1`–`P3`)

- **VNPay Concurrency & Edge Cases (`P2`):**
  - 3 request tạo đơn `VNPAY` chạy song song → tối đa 2 đơn thành công, đơn thứ 3 `409 TOO_MANY_PENDING_PAYMENTS`.
  - Thứ tự `RspCode` IPN (`97` → `01` → `04` → `00` → `02`), HTTP status luôn là `200` với JSON thô (không bọc `statusCode`/`data`).
  - IPN thành công đến muộn trên đơn `CANCELLED & (UNPAID | EXPIRED)` → chuyển `REFUND_PENDING`, lưu `vnpTransactionNo`/`vnpPayDate`, trả `RspCode: "00"`.
  - `GET /payments/vnpay-return` sai chữ ký → `400 VALIDATION_ERROR`; đúng chữ ký → chỉ đọc, không thay đổi DB.
- **Reviews & Rating Concurrency (`P2`):** 2 request `POST /reviews` cho 2 đơn `DELIVERED` khác nhau của cùng 1 sản phẩm chạy song song → `avgRating` (2 chữ số thập phân) và `ratingCount` tính chính xác.
- **Restock Notification (`P2`):** Admin nhập kho `0 -> 5` phát thông báo `BACK_IN_STOCK` cho user trong wishlist; hủy đơn làm kho `0 -> 2` **không** phát thông báo.
- **Seed Idempotency (`P1`):** Chạy `npm run seed` 2 lần liên tiếp → số lượng bản ghi không tăng gấp đôi.

### 4.3. Bảo mật, Hợp đồng & Nghiệp vụ Phase 4 (`P4`)

- **Vòng đời PAT:** Tạo tối đa 5 token active, token thứ 6 → `409 AGENT_TOKEN_LIMIT_REACHED`; thu hồi 1 token rồi tạo lại thành công; bật scope `order` khi `isEmailVerified = false` → `403 EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER`; token thu hồi/hết hạn → `401 INVALID_AGENT_TOKEN`; raw token không bao giờ xuất hiện lại ở `GET /agent-tokens`.
- **Web Handoff qua `shoppingPlanId`:** User (JWT) chỉnh sửa items giỏ hàng khác với `shopping_plan_items` rồi gọi `POST /orders` (COD hoặc VNPay) kèm `shoppingPlanId` → đơn tạo theo `items` giỏ hàng và plan chuyển sang `CONVERTED` (`convertedOrderId = order.id`).
- **Care Plan Sources:** Tạo từ `orderItemId` chưa `DELIVERED` → `409 ORDER_NOT_DELIVERED`; tạo từ `POT`/`SOIL_FERTILIZER`/`MEDICINE` → `400 CARE_PLAN_PLANT_ONLY`; tạo từ `PLANT` đã ẩn (`isActive = false`) → `201`; ghi log `FERTILIZE` không đổi `lastWateredAt`; ghi log `WATER` cập nhật `lastWateredAt` và làm `isDue = false`.
- **Discovery & OpenAPI Drift:** `GET /llms.txt` trả HTTP `200`, `Content-Type: text/plain`, không bọc JSON envelope; `mcp-server/` Guest vượt `30 req/phút/IP` trả `429`; chạy `openapi-typescript` từ `/docs-json` khớp `mcp-server/src/generated/openapi.d.ts`.

---

## 5. Lệnh chạy kiểm thử & Tiêu chí thoát (Exit Criteria)

| Lệnh kiểm thử                                         | Mục đích                                                                       |
| :---------------------------------------------------- | :----------------------------------------------------------------------------- |
| `npm test`                                            | Chạy toàn bộ Unit Tests                                                        |
| `npm run test:cov`                                    | Chạy Unit Tests + kiểm tra `coverageThreshold >= 70%` (`lines` & `statements`) |
| `npm run test:e2e` / `npm run test:int`               | Chạy Integration Tests trên PostgreSQL thật (bao gồm `IT-01`..`IT-07`)         |
| `npm run vnpay:mock-ipn -- <orderId> [success\|fail]` | Smoke test luồng VNPay IPN local bằng chữ ký HMAC-SHA512 thật                  |
| `npm --prefix mcp-server run test:cov` *(P4)*         | Chạy Unit Tests `mcp-server/` + cổng coverage `>= 70%` (`lines` & `statements`) |
| `npm --prefix mcp-server run test:int` *(P4)*         | Chạy MCP Integration Test `IT-08` (`@modelcontextprotocol/sdk` Client → API thật) |
| `npm --prefix frontend run lint && npm --prefix frontend run build` *(P4)* | Kiểm tra lint và build giao diện Web Phase 4 (`frontend/`) |

### Tiêu chí thoát theo mốc (Exit Criteria)

- **M1 (Phase 1):** Toàn bộ Unit Test P1 pass, `lines & statements >= 70%`, `IT-01`..`IT-03` pass trên Postgres thật, `npm run seed` idempotent, Swagger `/docs` đủ P1, `docker compose up --build` pass `/health`.
- **M2 (Phase 2):** Toàn bộ test P1 + P2 pass, `IT-04` pass, `vnpay:mock-ipn` hoạt động đúng với cả `success` và `fail`, coverage duy trì `>= 70%`.
- **M3 (Phase 3):** Full regression suite P1–P3 pass, coverage `>= 70%`, fresh `docker compose down -v && docker compose up --build` hoạt động trơn tru, `README.md` đầy đủ.
- **M4 (Phase 4):** Full regression P1–P4 pass trên `plantshop-api` (`>= 70%`, gồm `IT-01`..`IT-07`), `mcp-server/` pass unit (`>= 70%`) + `IT-08`, `frontend/` pass lint & build, CI workflow pass cả job API và job `mcp-server`, fresh `docker compose down -v && docker compose up -d --build` chạy sạch 4 services healthy (`postgres`, `mailpit`, `api`, `mcp-server`), `GET /llms.txt` & Swagger `/docs` đồng bộ 60 endpoints, `README.md` cập nhật đầy đủ.
