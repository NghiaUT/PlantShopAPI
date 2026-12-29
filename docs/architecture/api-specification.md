# API Specification — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md) | [functional-requirements.md](../requirements/functional-requirements.md) | [non-functional-requirements.md](../requirements/non-functional-requirements.md) | [business-rules.md](../requirements/business-rules.md)
> **Tài liệu thiết kế liên quan:** [architecture.md](./architecture.md) | [data-model.md](./data-model.md) | [technical-decisions.md](./technical-decisions.md)
> **Mục đích:** Đặc tả hợp đồng API RESTful (**60 route operations**: 42 V1 + 18 Phase 4), ma trận `@AgentScope`, đặc tả Standalone MCP Server (`mcp-server/`) và các màn hình Frontend Phase 4 (`frontend/`) với chuẩn request/response envelope, phân trang, validation DTO, quyền truy cập, hành vi idempotency và mã lỗi chuẩn.

---

## 1. Quy ước chung (API Conventions)

- **Global Prefix:** `/api/v1` cho toàn bộ API.
- **Routes ngoại lệ bypass `/api/v1`:**
  - `GET /health` (Public, Docker healthcheck)
  - `GET /llms.txt` *(P4, Public, `text/plain`, bypass cả `TransformResponseInterceptor`)*
  - `GET /docs` & `GET /docs-json` (Swagger OpenAPI 3.0 UI & JSON schema dùng cho `openapi-typescript`)
  - `GET /uploads/*` (Static file ảnh từ `UPLOAD_DIR`)
- **Xác thực (Dual Auth — Phase 4):**
  - `Authorization: Bearer <accessToken>` (JWT stateless hạn `15m`, payload `{ sub, email, role }`) cho Web/Client trực tiếp.
  - `Authorization: Bearer ps_pat_<...>` (Scoped Agent PAT, chỉ `CUSTOMER`) cho các endpoint có gắn `@AgentScope(...)`; mọi endpoint không gắn `@AgentScope(...)` mặc định trả `403 AGENT_SCOPE_DENIED`.
  - Header tùy chọn `X-MCP-Tool: <tool_name>` do `mcp-server/` gửi kèm để ghi vào `agent_audit_logs`.
- **Unified Response Envelope:**
  - **Success (`200` hoặc `201`):**
    ```json
    {
      "statusCode": 200,
      "message": "Success",
      "data": {}
    }
    ```

    - Trả `201`: `POST /auth/register`, `POST /orders`, `POST /reviews`, `POST /uploads/products`, `POST /admin/categories`, `POST /admin/products`, **P4:** `POST /agent-tokens`, `POST /shopping-plans`, `POST /care-plans`, `POST /care-plans/:id/logs`.
    - Trả `200`: toàn bộ các endpoint `POST` còn lại (`login`, `refresh`, `logout`, `products/recommend`, `auth/google`, `auth/verify-email/request`, `wishlists/:productId`) và mọi `GET`, `PATCH`, `DELETE`.
  - **Paginated Success (`200`):**
    ```json
    {
      "statusCode": 200,
      "message": "Success",
      "data": [],
      "meta": { "page": 1, "limit": 20, "totalItems": 45, "totalPages": 3 }
    }
    ```

    - Quy ước phân trang: `page` mặc định `1` (`>= 1`), `limit` mặc định `20` (`1 <= limit <= 50`). Áp dụng cho mọi `GET` danh sách, **trừ** `GET /categories` và `GET /admin/categories`.
  - **Error Response:**
    ```json
    {
      "statusCode": 409,
      "errorCode": "INSUFFICIENT_STOCK",
      "message": "...",
      "details": null
    }
    ```

    - Lỗi DTO validation & `ParseUUIDPipe`: `400 VALIDATION_ERROR` với `details: [{ "field": "...", "message": "..." }]`.
    - Lỗi sản phẩm cụ thể (`PRODUCT_NOT_AVAILABLE`, `INSUFFICIENT_STOCK`): `details: { "productId": "<uuid>" }`.
    - Lỗi không mong muốn: `500 INTERNAL_SERVER_ERROR` (ẩn stack trace).
- **Ngoại lệ bắt buộc:** `GET /api/v1/payments/vnpay-ipn` **bypass cả TransformResponseInterceptor và AllExceptionsFilter**, luôn trả HTTP `200` với JSON thô `{ "RspCode": "...", "Message": "..." }`.
- **Query Boolean:** `isPetFriendly`, `isActive` dùng custom `@Transform(({ value }) => value === 'true' ? true : value === 'false' ? false : value)` + `@IsBoolean()` (không dùng `@Type(() => Boolean)`).

---

## 2. Đặc tả Endpoints chi tiết

### 2.1. System (1 endpoint)

| Method & Path                      | Quyền  | Phase | Success | Mô tả                                                      |
| :--------------------------------- | :----: | :---: | :-----: | :--------------------------------------------------------- |
| `GET /health` _(bypass `/api/v1`)_ | Public |  P1   |  `200`  | Kiểm tra trạng thái app & kết nối PostgreSQL (`SELECT 1`). |

---

### 2.2. Auth & Users (8 endpoints)

#### 1. `POST /api/v1/auth/register` _(P1, Public, Rate-limit 10 req/m/IP)_

- **Body:** `{ email: string, password: string (8–72), fullName: string (2–100) }` (`email` chuẩn hóa `trim` + lowercase).
- **Response `201`:** `{ id, email, fullName, role: "CUSTOMER", greenPoints: 0, isEmailVerified: false }` (**không** trả token, **không** lộ `passwordHash`).
- **Errors:** `400 VALIDATION_ERROR`, `409 EMAIL_ALREADY_EXISTS`, `429 TOO_MANY_REQUESTS`.

#### 2. `POST /api/v1/auth/login` _(P1, Public, Rate-limit 10 req/m/IP)_

- **Body:** `{ email: string, password: string }`.
- **Response `200`:** `{ accessToken, refreshToken, user: { id, email, fullName, role } }`.
- **Errors:** `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS` (bao gồm user OAuth có `passwordHash = null`), `429 TOO_MANY_REQUESTS`.

#### 3. `POST /api/v1/auth/refresh` _(P1, Public)_

- **Body:** `{ refreshToken: string }`.
- **Hành vi:** Atomic rotation trong 1 transaction (`NFR-005`).
- **Response `200`:** `{ accessToken, refreshToken }` (refresh token mới hạn `1d` từ lúc refresh).
- **Errors:** `400 VALIDATION_ERROR`, `401 INVALID_REFRESH_TOKEN`, `401 TOKEN_REUSE_DETECTED` (đã thu hồi toàn bộ phiên user).

#### 4. `POST /api/v1/auth/logout` _(P1, Public)_

- **Body:** `{ refreshToken: string }`.
- **Hành vi:** Xóa cứng bản ghi `refresh_tokens` (idempotent: không tồn tại vẫn trả `200`).
- **Response `200`:** `{ loggedOut: true }`.

#### 5. `POST /api/v1/auth/google` _(P3, Public)_

- **Body:** `{ idToken: string }`.
- **Hành vi:** Verify Google `idToken`, tìm `google_id` hoặc xử lý theo `email` trong 1 transaction (chống pre-hijacking theo `BR-027`).
- **Response `200`:** `{ accessToken, refreshToken, user: { id, email, fullName, role } }`.
- **Errors:** `400 VALIDATION_ERROR`, `401 GOOGLE_EMAIL_NOT_VERIFIED`, `409 GOOGLE_ACCOUNT_CONFLICT`.

#### 6. `POST /api/v1/auth/verify-email/request` _(P3, `CUSTOMER`)_

- **Body:** Không yêu cầu.
- **Hành vi:** Sinh token hạn 24h (lưu hash trên `users`), gửi mail qua Mailpit (local Docker).
- **Response `200`:** `{ sent: true }`.
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`.

#### 7. `GET /api/v1/auth/verify-email` _(P3, Public)_

- **Query:** `?token=<string>`.
- **Hành vi:** Idempotent — đã xác thực trước đó vẫn trả `200`.
- **Response `200`:** `{ verified: true }`.
- **Errors:** `400 VALIDATION_ERROR`, `400 INVALID_VERIFY_TOKEN`.

#### 8. `GET /api/v1/users/me` _(P1, `CUSTOMER`, `ADMIN`)_

- **Response `200`:** `{ id, email, fullName, role, greenPoints, isEmailVerified, createdAt }`.
- **Errors:** `401 UNAUTHORIZED`.

---

### 2.3. Categories (5 endpoints)

#### 9. `GET /api/v1/categories` _(P1, Public, không phân trang)_

- **Response `200`:** Mảng các danh mục có `isActive = true`: `[{ id, name, slug, isActive }]`.

#### 10. `GET /api/v1/admin/categories` _(P1, `ADMIN`, không phân trang)_

- **Response `200`:** Toàn bộ danh mục (bao gồm `isActive = false`).

#### 11. `POST /api/v1/admin/categories` _(P1, `ADMIN`)_

- **Body:** `{ name: string, isActive?: boolean }`. Tự sinh `slug` (bỏ dấu, kebab-case).
- **Response `201`:** Category vừa tạo.
- **Errors:** `400 VALIDATION_ERROR`, `409 CATEGORY_SLUG_EXISTS`.

#### 12. `PATCH /api/v1/admin/categories/:id` _(P1, `ADMIN`)_

- **Params:** `id` (UUID).
- **Body:** `{ name?: string, isActive?: boolean }`. Đổi `name` tự sinh lại `slug`.
- **Response `200`:** Category sau cập nhật.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `409 CATEGORY_SLUG_EXISTS`.

#### 13. `DELETE /api/v1/admin/categories/:id` _(P1, `ADMIN`)_

- **Params:** `id` (UUID).
- **Response `200`:** `{ deleted: true }`.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `409 CATEGORY_IN_USE` (còn sản phẩm tham chiếu).

---

### 2.4. Uploads (1 endpoint)

#### 14. `POST /api/v1/uploads/products` _(P1, `ADMIN`)_

- **Content-Type:** `multipart/form-data`, field `file` (1 ảnh/request, tối đa 5MB, kiểm tra magic bytes JPEG/PNG/WebP).
- **Response `201`:** `{ key: "products/<uuid>.<ext>", url: "${PUBLIC_BASE_URL}/uploads/products/<uuid>.<ext>" }`.
- **Errors:** `400 INVALID_FILE_TYPE`, `400 FILE_TOO_LARGE`, `401 UNAUTHORIZED`, `403 FORBIDDEN`.

---

### 2.5. Products & Recommendations (8 endpoints)

#### 15. `GET /api/v1/products` _(P1, Public, phân trang)_

- **Query:** `q?`, `categoryId?` (UUID), `productType?`, `minPrice?`, `maxPrice?`, `lightRequirement?`, `careLevel?`, `isPetFriendly?` (`@TransformBoolean`), `sort?` (`newest` mặc định | `price_asc` | `price_desc` | `rating_desc`), `page?`, `limit?`.
- **Hành vi:** Chỉ trả sản phẩm khả dụng (`BR-001`). Nếu có bất kỳ bộ lọc chăm sóc (`lightRequirement`, `careLevel`, `isPetFriendly`) → chỉ trả `PLANT`. `q` tìm trên `search_text` không dấu (`ILIKE`, escape `%` và `_`).
- **Response `200`:** Danh sách phân trang, mỗi item gồm thông tin cơ bản + `thumbnailUrl` (ảnh có `sort_order` nhỏ nhất).
- **Errors:** `400 VALIDATION_ERROR` (bao gồm `minPrice > maxPrice`).

#### 16. `GET /api/v1/products/:id` _(P1, Public)_

- **Params:** `id` (UUID).
- **Response `200`:** Chi tiết sản phẩm khả dụng, danh sách ảnh theo `sort_order`, thông số chăm sóc (nếu `PLANT`), `stock`, `avgRating`, `ratingCount`, và `recommendedAccessories: { pots: [], soils: [] }` (`BR-011`).
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND` (nếu không tồn tại hoặc không khả dụng).

#### 17. `POST /api/v1/products/recommend` _(P1, Public)_

- **Body:** `{ lightRequirement: LightRequirement, hasPets: boolean, wateringIntervalDays: number (1..30) }`.
- **Response `200`:** Tối đa 10 cây (`PLANT`, khả dụng, `stock > 0`, `matchScore > 0`), mỗi item kèm `matchScore`, `reasons: string[]`, `warnings: string[]` (`BR-010`).
- **Errors:** `400 VALIDATION_ERROR`.

#### 18. `GET /api/v1/admin/products` _(P1, `ADMIN`, phân trang)_

- **Query:** `isActive?` (`@TransformBoolean`), `categoryId?`, `productType?`, `q?`, `page?`, `limit?`.
- **Response `200`:** Danh sách mọi sản phẩm (gồm cả ẩn).

#### 19. `GET /api/v1/admin/products/:id` _(P1, `ADMIN`)_

- **Params:** `id` (UUID).
- **Response `200`:** Chi tiết sản phẩm (kể cả không khả dụng).
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`.

#### 20. `POST /api/v1/admin/products` _(P1, `ADMIN`)_

- **Body:** `categoryId`, `name`, `description`, `productType`, `price` (`1000..50000000`), `imageKeys` (1–10 key, không trùng trong sản phẩm, khớp regex + tồn tại trên volume), `isActive?`, cùng các trường thuộc tính theo ma trận `BR-009` (trường không áp dụng bị bỏ qua và lưu `null`). Sản phẩm mới luôn có `stock = 0`.
- **Response `201`:** Sản phẩm vừa tạo.
- **Errors:** `400 VALIDATION_ERROR`, `400 INVALID_IMAGE_KEY`, `404 NOT_FOUND` (categoryId không tồn tại).

#### 21. `PATCH /api/v1/admin/products/:id` _(P1, `ADMIN`)_

- **Body:** Các trường cập nhật; **cấm** gửi `stock`, `productType` (`ValidationPipe` chặn); không được gửi `null` để xóa trường bắt buộc của `productType` hiện tại. Nếu có `imageKeys` thì thay toàn bộ ảnh.
- **Response `200`:** Sản phẩm sau cập nhật.
- **Errors:** `400 VALIDATION_ERROR`, `400 INVALID_IMAGE_KEY`, `404 NOT_FOUND`.

#### 22. `PATCH /api/v1/admin/products/:id/stock` _(P1, `ADMIN`)_

- **Body:** `{ delta: number }` (số nguyên khác `0`).
- **Hành vi:** Cập nhật nguyên tử `stock + delta >= 0`. Ở Phase 2, nếu `oldStock === 0 && newStock > 0` và sản phẩm khả dụng → phát sự kiện `product.restocked` sau commit (`FR-028`).
- **Response `200`:** `{ id, stock }`.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `409 STOCK_WOULD_BE_NEGATIVE`.

---

### 2.6. Orders (8 endpoints)

#### 23. `POST /api/v1/orders` _(P1 COD, P2 VNPay, P3 Points, P4 `shoppingPlanId` & Agent COD — `CUSTOMER`, `@AgentScope('order')`)_

- **Body (Web JWT):**
  ```json
  {
    "items": [{ "productId": "<uuid>", "quantity": 2 }],
    "receiverName": "...",
    "phone": "0912345678",
    "address": "...",
    "paymentMethod": "COD",
    "usedPoints": 0,
    "shoppingPlanId": "<uuid (optional, P4)>"
  }
  ```

  - `items`: 1–20 dòng, `quantity` 1–99, không trùng `productId`.
  - `phone`: `^(0|\+84)(3|5|7|8|9)\d{8}$`.
  - `paymentMethod`: mặc định `'COD'`; `usedPoints`: mặc định `0`.
  - Nếu gửi `shoppingPlanId` (JWT): kiểm tra plan thuộc user (`404`) và đang `DRAFT` (`409 SHOPPING_PLAN_NOT_DRAFT`), chuyển sang `CONVERTED` cùng transaction (không bắt buộc `items` giỏ hàng khớp plan).
- **Body (Agent PAT — scope `order`, P4):**
  ```json
  {
    "shoppingPlanId": "<uuid (required)>",
    "paymentMethod": "COD",
    "usedPoints": 0
  }
  ```

  - Bắt buộc `paymentMethod === 'COD'` (`VNPAY` → `403 AGENT_PAYMENT_METHOD_NOT_ALLOWED`). Cấm gửi `items`, `receiverName`, `phone`, `address` (`400 VALIDATION_ERROR`): server nạp nguyên `items` từ `shopping_plan_items` và thông tin nhận hàng cố định từ `agent_tokens`.
  - Kiểm tra `usedPoints > 0` với `allowUsePoints` (`403 AGENT_POINTS_NOT_ALLOWED`), `subtotal <= maxOrderSubtotal` (`403 AGENT_ORDER_AMOUNT_EXCEEDED`), và số đơn/ngày `GMT+7` (`429 AGENT_DAILY_ORDER_LIMIT_EXCEEDED`) sau khi khóa `agent_tokens FOR UPDATE`.
  - Lưu `createdByAgentTokenId = token.id`; sau khi commit phát sự kiện `order.placed_by_agent` tạo thông báo `AGENT_ORDER_PLACED`.
- **Response `201`:** Thông tin đơn hàng (`id`, `orderStatus`, `paymentStatus`, `subtotal`, `shippingFee`, `usedPoints`, `discountAmount`, `earnedPoints`, `totalAmount`, `items`, `paymentExpiresAt`, `createdByAgentTokenId`, và **`paymentUrl` nếu `VNPAY` — trả 1 lần duy nhất**).
- **Errors:** `400 VALIDATION_ERROR`, `400 DUPLICATE_ORDER_ITEM`, `400 PRODUCT_NOT_AVAILABLE` (`details: { productId }`), `400 POINTS_EXCEED_LIMIT`, `400 POINTS_NOT_ENOUGH`, `403 AGENT_PAYMENT_METHOD_NOT_ALLOWED`, `403 AGENT_POINTS_NOT_ALLOWED`, `403 AGENT_ORDER_AMOUNT_EXCEEDED`, `404 NOT_FOUND` (plan của người khác), `409 INSUFFICIENT_STOCK` (`details: { productId }`), `409 TOO_MANY_PENDING_PAYMENTS` (P2), `409 SHOPPING_PLAN_NOT_DRAFT` (P4), `429 AGENT_DAILY_ORDER_LIMIT_EXCEEDED` (P4).

#### 24. `GET /api/v1/orders` _(P1, `CUSTOMER`, phân trang)_

- **Query:** `orderStatus?`, `page?`, `limit?`. Sắp xếp `createdAt DESC`.
- **Response `200`:** Danh sách đơn hàng của chính user hiện tại.

#### 25. `GET /api/v1/orders/:id` _(P1, `CUSTOMER`)_

- **Params:** `id` (UUID).
- **Response `200`:** Chi tiết đơn của user hiện tại (kèm `items`; ở Phase 2 mỗi item có thêm `isReviewed: boolean`).
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND` (kể cả đơn thuộc user khác).

#### 26. `PATCH /api/v1/orders/:id/cancel` _(P1, P4 Agent PAT — `CUSTOMER`, `@AgentScope('order')`)_

- **Body:** `{ cancelReason?: string }`.
- **Hành vi:** Chỉ hủy được khi `PENDING` & `UNPAID`. Hoàn kho + hoàn `usedPoints` (P3). Khi gọi bằng **Agent PAT (P4)**: chỉ cho phép hủy đơn có `created_by_agent_token_id === currentToken.id` (đơn khác của cùng user → `403 AGENT_ORDER_CANCEL_FORBIDDEN`; đơn của user khác → `404 NOT_FOUND`).
- **Response `200`:** Đơn hàng sau khi hủy (`orderStatus: "CANCELLED"`, `cancelledBy: "CUSTOMER"`).
- **Errors:** `400 VALIDATION_ERROR`, `403 AGENT_ORDER_CANCEL_FORBIDDEN` (P4), `404 NOT_FOUND`, `409 INVALID_ORDER_TRANSITION`.

#### 27. `GET /api/v1/admin/orders` _(P1, `ADMIN`, phân trang)_

- **Query:** `orderStatus?`, `paymentStatus?`, `paymentMethod?`, `page?`, `limit?`. Sắp xếp `createdAt DESC`.
- **Response `200`:** Danh sách toàn bộ đơn hàng.

#### 28. `GET /api/v1/admin/orders/:id` _(P1, `ADMIN`)_

- **Params:** `id` (UUID).
- **Response `200`:** Chi tiết đơn hàng bất kỳ.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`.

#### 29. `PATCH /api/v1/admin/orders/:id/status` _(P1, `ADMIN`)_

- **Body:** `{ status: OrderStatus, cancelReason?: string }` (`cancelReason` bắt buộc khi `status === 'CANCELLED'`).
- **Hành vi:** Kiểm tra State Machine `BR-022`, cập nhật nguyên tử (`affected === 1`). Khi `SHIPPING -> DELIVERED`: COD chuyển `PAID`; đặt `isPointsAwarded = true` & cộng `earnedPoints` (P3). Khi hủy: hoàn kho + hoàn `usedPoints`; VNPay `PAID` chuyển `REFUND_PENDING`.
- **Response `200`:** Đơn hàng sau cập nhật.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `409 INVALID_ORDER_TRANSITION`.

#### 30. `PATCH /api/v1/admin/orders/:id/confirm-refund` _(P2, `ADMIN`)_

- **Params:** `id` (UUID).
- **Hành vi:** Chỉ hợp lệ khi `orderStatus === 'CANCELLED' && paymentStatus === 'REFUND_PENDING'`. Chuyển `paymentStatus = 'REFUNDED'`.
- **Response `200`:** Đơn hàng sau cập nhật.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `409 INVALID_ORDER_TRANSITION`.

---

### 2.7. Payments — VNPay (2 endpoints, Phase 2)

#### 31. `GET /api/v1/payments/vnpay-return` _(P2, Public)_

- **Query:** Toàn bộ tham số `vnp_*` từ VNPay redirect.
- **Hành vi:** Chỉ verify chữ ký HMAC-SHA512; **không cập nhật DB**.
- **Response `200`:** `{ orderId, vnpResponseCode, orderStatus, paymentStatus }`.
- **Errors:** `400 VALIDATION_ERROR` (sai chữ ký), `404 NOT_FOUND`.

#### 32. `GET /api/v1/payments/vnpay-ipn` _(P2, Public, **Bypass Interceptor & Exception Filter**)_

- **Query:** Toàn bộ tham số `vnp_*` từ VNPay server.
- **Hành vi:** Luôn trả HTTP `200` với JSON thô `{ "RspCode": "...", "Message": "..." }`. Thành công chỉ khi `vnp_ResponseCode === '00' && vnp_TransactionStatus === '00'`.
- **Thứ tự kiểm tra:**
  1. Sai chữ ký → `{ "RspCode": "97", "Message": "Invalid Checksum" }`
  2. Không tìm thấy đơn theo `vnp_TxnRef` → `{ "RspCode": "01", "Message": "Order Not Found" }`
  3. `vnp_Amount !== totalAmount * 100` → `{ "RspCode": "04", "Message": "Invalid Amount" }`
  4. Khớp dòng IPN trong `BR-022` (#8, #9, #16) → cập nhật nguyên tử & trả `{ "RspCode": "00", "Message": "Confirm Success" }`
  5. Đã xử lý trước đó / không khớp trạng thái → `{ "RspCode": "02", "Message": "Order Already Confirmed" }`
  6. Lỗi không mong muốn → `{ "RspCode": "99", "Message": "Unknown Error" }`

---

### 2.8. Reviews (4 endpoints, Phase 2)

#### 33. `GET /api/v1/products/:id/reviews` _(P2, Public, phân trang)_

- **Params:** `id` (UUID). **Query:** `page?`, `limit?`.
- **Response `200`:** Chỉ review `VISIBLE` của sản phẩm khả dụng, sắp xếp `createdAt DESC`, kèm `fullName` người đánh giá (không lộ `email`).
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND` (sản phẩm không khả dụng).

#### 34. `POST /api/v1/reviews` _(P2, `CUSTOMER`)_

- **Body:** `{ orderItemId: string (UUID), rating: number (1..5), tags?: ReviewTag[] (0–4, unique), comment?: string (max 1000) }`.
- **Response `201`:** Review vừa tạo (`status: "VISIBLE"`), đồng thời khóa dòng sản phẩm (`SELECT ... FOR UPDATE`) và tính lại `avgRating`, `ratingCount`.
- **Errors:** `400 VALIDATION_ERROR`, `404 ORDER_ITEM_NOT_FOUND`, `409 ORDER_NOT_DELIVERED`, `409 REVIEW_ALREADY_EXISTS`.

#### 35. `GET /api/v1/admin/reviews` _(P2, `ADMIN`, phân trang)_

- **Query:** `status?` (`VISIBLE` | `HIDDEN`), `productId?` (UUID), `page?`, `limit?`.
- **Response `200`:** Danh sách toàn bộ review.

#### 36. `PATCH /api/v1/admin/reviews/:id/status` _(P2, `ADMIN`)_

- **Body:** `{ status: "VISIBLE" | "HIDDEN" }`.
- **Hành vi:** Idempotent (cùng trạng thái vẫn trả `200`, không tính lại rating). Nếu đổi trạng thái → khóa dòng sản phẩm và tính lại `avgRating`, `ratingCount`.
- **Response `200`:** Review sau cập nhật.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`.

---

### 2.9. Wishlists & Notifications (5 endpoints, Phase 2)

#### 37. `GET /api/v1/wishlists` _(P2, `CUSTOMER`, phân trang)_

- **Response `200`:** Danh sách sản phẩm trong wishlist (bao gồm sản phẩm đã ẩn/hết khả dụng), mỗi item kèm `isAvailable: boolean`.

#### 38. `POST /api/v1/wishlists/:productId` _(P2, `CUSTOMER`)_

- **Hành vi:** Idempotent (đã tồn tại vẫn trả `200`).
- **Response `200`:** `{ added: true, productId }`.
- **Errors:** `400 VALIDATION_ERROR`, `400 PRODUCT_NOT_AVAILABLE` (`details: { productId }`).

#### 39. `DELETE /api/v1/wishlists/:productId` _(P2, `CUSTOMER`)_

- **Hành vi:** Idempotent (không tồn tại vẫn trả `200`).
- **Response `200`:** `{ removed: true, productId }`.

#### 40. `GET /api/v1/notifications` _(P2, `CUSTOMER`, phân trang)_

- **Response `200`:** Danh sách thông báo của user hiện tại, sắp xếp `createdAt DESC`.

#### 41. `PATCH /api/v1/notifications/:id/read` _(P2, `CUSTOMER`, `@AgentScope('plan')`)_

- **Response `200`:** Thông báo sau cập nhật (`isRead: true`).
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND` (bao gồm thông báo của user khác).

---

### 2.10. Discovery (1 endpoint, Phase 4)

| Method & Path | Quyền | Phase | Success | Mô tả |
| :--- | :---: | :---: | :---: | :--- |
| `GET /llms.txt` *(bypass `/api/v1` & Envelope)* | Public | P4 | `200` (`text/plain`) | Công bố mô tả PlantShop, `MCP_PUBLIC_URL`, đường dẫn tạo PAT (`${FRONTEND_BASE_URL}/agent-hub`), 3 scopes, quy tắc an toàn và link `/docs`, `/docs-json`. |

---

### 2.11. Agent Tokens & Audit Logs (4 endpoints, Phase 4 — JWT-only, `CUSTOMER`)

> Các endpoint này **không** gắn `@AgentScope` (cấm PAT tự gọi → `403 AGENT_SCOPE_DENIED`), và chặn `ADMIN` (`403 FORBIDDEN`).

#### 42. `POST /api/v1/agent-tokens` _(P4, `CUSTOMER` JWT-only)_
- **Body:**
  ```json
  {
    "name": "Cursor Shopping Assistant",
    "scopes": ["read", "plan"],
    "expiresInDays": 30,
    "allowUsePoints": false,
    "maxOrdersPerDay": 3,
    "maxOrderSubtotal": 2000000,
    "shippingReceiverName": "Nguyen Van A",
    "shippingPhone": "0912345678",
    "shippingAddress": "123 Duong Lang, Ha Noi"
  }
  ```
  - `expiresInDays`: bắt buộc thuộc `{ 7, 30, 90 }`.
  - Khi `scopes` chứa `"order"`: yêu cầu `isEmailVerified === true` (`403 EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER`), bắt buộc `shippingReceiverName`, `shippingPhone` (regex VN), `shippingAddress`; `maxOrdersPerDay` trong `[1..AGENT_HARD_MAX_ORDERS_PER_DAY]` (mặc định `3`); `maxOrderSubtotal` trong `[1000..AGENT_HARD_MAX_ORDER_SUBTOTAL]` (mặc định `2000000`); `allowUsePoints` mặc định `false`. Khi không chứa `"order"`, cấm gửi các trường hạn mức/địa chỉ/`allowUsePoints=true` (`400 VALIDATION_ERROR`).
- **Response `201`:** `{ id, name, token: "ps_pat_...", tokenPrefix, scopes, allowUsePoints, maxOrdersPerDay, maxOrderSubtotal, shippingReceiverName, shippingPhone, shippingAddress, expiresAt, createdAt }` (**`token` nguyên bản chỉ trả 1 lần duy nhất**).
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `403 EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER`, `409 AGENT_TOKEN_LIMIT_REACHED` (tối đa 5 token active).

#### 43. `GET /api/v1/agent-tokens` _(P4, `CUSTOMER` JWT-only, không phân trang)_
- **Response `200`:** Danh sách token của user (sắp xếp `createdAt DESC`), gồm `id`, `name`, `tokenPrefix`, `scopes`, hạn mức, địa chỉ, `expiresAt`, `lastUsedAt`, `revokedAt`, `isActive`, `createdAt` (không lộ `tokenHash`).

#### 44. `DELETE /api/v1/agent-tokens/:id` _(P4, `CUSTOMER` JWT-only)_
- **Params:** `id` (UUID).
- **Hành vi:** Đặt `revoked_at = NOW()` (idempotent nếu đã thu hồi). Token của user khác → `404 NOT_FOUND`.
- **Response `200`:** `{ id, revokedAt }`.

#### 45. `GET /api/v1/agent-tokens/audit-logs` _(P4, `CUSTOMER` JWT-only, phân trang)_
- **Query:** `tokenId?` (UUID), `page?`, `limit?`. Sắp xếp `createdAt DESC`.
- **Response `200`:** Danh sách nhật ký thao tác đột biến & lỗi `401`/`403`/`429` của PAT: `[{ id, tokenId, tokenPrefix, mcpTool, method, path, statusCode, errorCode, resourceType, resourceId, summary, createdAt }]`.

---

### 2.12. Shopping Plans (6 endpoints, Phase 4 — `CUSTOMER`)

#### 46. `POST /api/v1/shopping-plans` _(P4, `CUSTOMER`, `@AgentScope('plan')`)_
- **Body:** `{ title, spaceProfile?: { lightRequirement?, hasPets?, wateringIntervalDays?, roomNote? }, budgetVnd?, notes?, items: [{ productId, quantity (1..99), rationale?, warnings? }] }` (`items` 1–20 dòng, không trùng `productId`, mọi sản phẩm phải khả dụng).
- **Response `201`:** Plan vừa tạo (`status: "DRAFT"`) kèm `items`.
- **Errors:** `400 VALIDATION_ERROR`, `400 DUPLICATE_PLAN_ITEM`, `400 PRODUCT_NOT_AVAILABLE` (`details: { productId }`).

#### 47. `GET /api/v1/shopping-plans` _(P4, `CUSTOMER`, `@AgentScope('read')`, phân trang)_
- **Query:** `status?` (`DRAFT` | `CONVERTED` | `ARCHIVED`), `page?`, `limit?`. Sắp xếp `updatedAt DESC`.
- **Response `200`:** Danh sách Shopping Plans của user (kèm số lượng món và `convertedOrderId`).

#### 48. `GET /api/v1/shopping-plans/:id` _(P4, `CUSTOMER`, `@AgentScope('read')`)_
- **Params:** `id` (UUID).
- **Response `200`:** Chi tiết plan kèm `items` (thông tin sản phẩm hiện tại, `isAvailable`, `stock`, `price`, `rationale`, `warnings`).
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND` (bao gồm plan của user khác).

#### 49. `PATCH /api/v1/shopping-plans/:id` _(P4, `CUSTOMER`, `@AgentScope('plan')`)_
- **Params:** `id` (UUID). **Body:** `{ title?, spaceProfile?, budgetVnd?, notes?, items? }` (có `items` thì thay thế toàn bộ danh sách món).
- **Hành vi:** Chỉ sửa được khi `status === 'DRAFT'`.
- **Response `200`:** Plan sau cập nhật.
- **Errors:** `400 VALIDATION_ERROR`, `400 DUPLICATE_PLAN_ITEM`, `400 PRODUCT_NOT_AVAILABLE`, `404 NOT_FOUND`, `409 SHOPPING_PLAN_NOT_DRAFT`.

#### 50. `PATCH /api/v1/shopping-plans/:id/archive` _(P4, `CUSTOMER`, `@AgentScope('plan')`)_
- **Params:** `id` (UUID).
- **Hành vi:** Chuyển `DRAFT -> ARCHIVED` (idempotent: đã `ARCHIVED` vẫn trả `200`; đang `CONVERTED` → `409 SHOPPING_PLAN_NOT_DRAFT`).
- **Response `200`:** Plan sau cập nhật (`status: "ARCHIVED"`).

#### 51. `GET /api/v1/shopping-plans/:id/checkout-preview` _(P4, `CUSTOMER`, `@AgentScope('read')`)_
- **Params:** `id` (UUID). **Query:** `usedPoints?` (mặc định `0`).
- **Hành vi:** Không khóa kho; tính báo giá live bằng `OrderPricingService`, kiểm tra tồn kho/khả dụng từng dòng và trả `handoffUrl`.
- **Response `200`:**
  ```json
  {
    "planId": "<uuid>",
    "status": "DRAFT",
    "canCheckout": true,
    "handoffUrl": "http://localhost:5173/agent/checkout/<uuid>",
    "pricing": { "subtotal": 650000, "shippingFee": 0, "maxUsedPoints": 65, "usedPoints": 0, "discountAmount": 0, "totalAmount": 650000, "earnedPoints": 32 },
    "budgetVnd": 1000000,
    "isWithinBudget": true,
    "items": [{ "productId": "<uuid>", "productName": "...", "unitPrice": 650000, "quantity": 1, "availableStock": 8, "availabilityStatus": "OK", "rationale": "...", "warnings": [] }]
  }
  ```

---

### 2.13. Care Plans (7 endpoints, Phase 4 — `CUSTOMER`, Pull-based `GMT+7`)

#### 52. `POST /api/v1/care-plans` _(P4, `CUSTOMER`, `@AgentScope('plan')`)_
- **Body:** `{ orderItemId?: UUID, productId?: UUID, nickname?, lightNote?, wateringIntervalDays? (1..30), careTips?, lastWateredAt? }` (bắt buộc truyền **đúng 1 trong 2** `orderItemId` hoặc `productId`).
- **Hành vi:** Validate nguồn (`orderItemId` phải thuộc đơn `DELIVERED` của user; `productId` tồn tại kể cả `is_active = false`); sản phẩm gốc bắt buộc là `PLANT` (`400 CARE_PLAN_PLANT_ONLY`). Snapshot `wateringIntervalDays`/`careTips`/`lightNote`/`nickname`; `lastWateredAt` mặc định `NOW()`.
- **Response `201`:** Care Plan vừa tạo kèm `nextWateringDate`, `isDue`, `overdueDays` (`GMT+7`).
- **Errors:** `400 VALIDATION_ERROR`, `400 CARE_PLAN_PLANT_ONLY`, `404 NOT_FOUND`, `404 ORDER_ITEM_NOT_FOUND`, `409 ORDER_NOT_DELIVERED`.

#### 53. `GET /api/v1/care-plans` _(P4, `CUSTOMER`, `@AgentScope('read')`, phân trang)_
- **Query:** `isActive?` (`@TransformBoolean()`, mặc định `true`), `page?`, `limit?`.
- **Response `200`:** Danh sách Care Plans của user kèm `nextWateringDate` (`YYYY-MM-DD` `GMT+7`), `isDue`, `overdueDays`.

#### 54. `GET /api/v1/care-plans/due` _(P4, `CUSTOMER`, `@AgentScope('read')`, phân trang)_
- **Query:** `page?`, `limit?`.
- **Hành vi:** Lọc các Care Plan `isActive = true` có `isDue === true` theo ngày hôm nay `Asia/Ho_Chi_Minh` (`GMT+7`), sắp xếp `overdueDays DESC, createdAt ASC`.
- **Response `200`:** Danh sách cây đến hạn / quá hạn tưới kèm `todayGmt7`.

#### 55. `GET /api/v1/care-plans/:id` _(P4, `CUSTOMER`, `@AgentScope('read')`)_
- **Params:** `id` (UUID).
- **Response `200`:** Chi tiết Care Plan kèm `nextWateringDate`, `isDue`, `overdueDays`, `careTips`, và danh sách `logs` gần nhất (`performedAt DESC`).
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`.

#### 56. `PATCH /api/v1/care-plans/:id` _(P4, `CUSTOMER`, `@AgentScope('plan')`)_
- **Params:** `id` (UUID). **Body:** `{ nickname?, wateringIntervalDays? (1..30), lightNote?, careTips?, isActive? }`.
- **Response `200`:** Care Plan sau cập nhật (tính lại ngay `nextWateringDate`, `isDue`, `overdueDays`).

#### 57. `DELETE /api/v1/care-plans/:id` _(P4, `CUSTOMER`, `@AgentScope('plan')`)_
- **Params:** `id` (UUID).
- **Response `200`:** `{ deleted: true }`.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`.

#### 58. `POST /api/v1/care-plans/:id/logs` _(P4, `CUSTOMER`, `@AgentScope('plan')`)_
- **Params:** `id` (UUID). **Body:** `{ actionType: "WATER"|"FERTILIZE"|"PRUNE"|"MIST"|"NOTE", note?, performedAt? (ISO timestamptz, mặc định NOW(), không vượt quá hiện tại +5 phút) }`.
- **Hành vi:** Ghi `care_logs`; riêng `WATER` cập nhật `care_plans.last_watered_at = performedAt` nếu mới hơn giá trị cũ trong cùng transaction.
- **Response `201`:** `{ log, carePlan }` (kèm `nextWateringDate`, `isDue`, `overdueDays` mới nhất).

---

## 3. Ma trận `@AgentScope` cho toàn bộ API (Default-Deny)

| Scope | Các Endpoint được phép gọi qua Agent PAT |
| :--- | :--- |
| **Public (không cần token)** | `GET /health`, `GET /llms.txt`, `GET /categories`, `GET /products`, `GET /products/:id`, `POST /products/recommend`, `GET /products/:id/reviews` |
| **`read`** | `GET /users/me`, `GET /orders`, `GET /orders/:id`, `GET /wishlists`, `GET /notifications`, `GET /shopping-plans`, `GET /shopping-plans/:id`, `GET /shopping-plans/:id/checkout-preview`, `GET /care-plans`, `GET /care-plans/due`, `GET /care-plans/:id` |
| **`plan`** | `POST /shopping-plans`, `PATCH /shopping-plans/:id`, `PATCH /shopping-plans/:id/archive`, `POST /wishlists/:productId`, `DELETE /wishlists/:productId`, `PATCH /notifications/:id/read`, `POST /care-plans`, `PATCH /care-plans/:id`, `DELETE /care-plans/:id`, `POST /care-plans/:id/logs` |
| **`order`** | `POST /orders` *(chỉ COD từ `DRAFT` plan)*, `PATCH /orders/:id/cancel` *(chỉ đơn do chính token đó tạo)* |
| **Bị chặn mặc định (`403 AGENT_SCOPE_DENIED`)** | Toàn bộ `/auth/*`, `/agent-tokens*`, `POST /reviews`, `/admin/*`, `/uploads/*`, `/payments/*` |

---

## 4. Đặc tả Standalone MCP Server (`mcp-server/`, Phase 4)

- **Transport & Health:** `POST /mcp`, `GET /mcp`, `DELETE /mcp` (Streamable HTTP, `@modelcontextprotocol/sdk`), `GET /health` (`200 OK`).
- **Auth & Rate Limit:** Không bắt buộc `Authorization` khi dùng nhóm Guest Catalog (áp IP rate limit `30 req/phút/IP` tại `mcp-server/`); khi có `Authorization: Bearer ps_pat_...`, chuyển tiếp nguyên header kèm `X-MCP-Tool: <tool_name>` sang `plantshop-api`.
- **LLM Error Mapping:** Dịch mã lỗi REST thành thông điệp có hướng dẫn hành động (vd thiếu token → dẫn tới `${FRONTEND_BASE_URL}/agent-hub`; `AGENT_SCOPE_DENIED` / `AGENT_PAYMENT_METHOD_NOT_ALLOWED` → gợi ý dùng `preview_plan_checkout` và gửi `handoffUrl` cho người dùng).

### 4.1. Danh sách MCP Tools (21 tools)

| Nhóm | MCP Tool (`X-MCP-Tool`) | Scope / Auth | REST Endpoint ánh xạ | Annotations |
| :--- | :--- | :---: | :--- | :--- |
| **Catalog** | `list_categories` | Guest | `GET /categories` | `readOnlyHint: true` |
| **Catalog** | `search_products` | Guest | `GET /products` | `readOnlyHint: true` |
| **Catalog** | `get_product_detail` | Guest | `GET /products/:id` | `readOnlyHint: true` |
| **Catalog** | `recommend_plants` | Guest | `POST /products/recommend` | `readOnlyHint: true` |
| **Profile & Orders** | `get_my_profile` | `read` | `GET /users/me` | `readOnlyHint: true` |
| **Profile & Orders** | `list_my_orders` | `read` | `GET /orders` | `readOnlyHint: true` |
| **Profile & Orders** | `get_order_detail` | `read` | `GET /orders/:id` | `readOnlyHint: true` |
| **Wishlist & Notify** | `list_wishlist` | `read` | `GET /wishlists` | `readOnlyHint: true` |
| **Wishlist & Notify** | `manage_wishlist` (`add`\|`remove`) | `plan` | `POST\|DELETE /wishlists/:productId` | `idempotentHint: true` |
| **Wishlist & Notify** | `list_notifications` | `read` | `GET /notifications` | `readOnlyHint: true` |
| **Shopping Plans** | `list_shopping_plans` | `read` | `GET /shopping-plans` | `readOnlyHint: true` |
| **Shopping Plans** | `create_shopping_plan` | `plan` | `POST /shopping-plans` | `readOnlyHint: false` |
| **Shopping Plans** | `update_shopping_plan` | `plan` | `PATCH /shopping-plans/:id` | `readOnlyHint: false` |
| **Shopping Plans** | `preview_plan_checkout` | `read` | `GET /shopping-plans/:id/checkout-preview` | `readOnlyHint: true` |
| **Care Plans** | `list_care_plans` | `read` | `GET /care-plans` | `readOnlyHint: true` |
| **Care Plans** | `get_due_care_tasks` | `read` | `GET /care-plans/due` | `readOnlyHint: true` |
| **Care Plans** | `create_care_plan` | `plan` | `POST /care-plans` | `readOnlyHint: false` |
| **Care Plans** | `update_care_plan` | `plan` | `PATCH /care-plans/:id` | `readOnlyHint: false` |
| **Care Plans** | `log_care_action` | `plan` | `POST /care-plans/:id/logs` | `readOnlyHint: false` |
| **Direct Order** | `place_cod_order_from_plan` | `order` | `POST /orders` *(COD, `shoppingPlanId`)* | `destructiveHint: true` |
| **Direct Order** | `cancel_agent_order` | `order` | `PATCH /orders/:id/cancel` | `destructiveHint: true` |

### 4.2. MCP Resources (4) & MCP Prompts (3)

- **Resources:** `plantshop://categories` (Guest), `plantshop://me/summary` (`read`), `plantshop://plans/{planId}` (`read`), `plantshop://care/due` (`read`).
- **Prompts:**
  - `plan-green-space`: hỏi ánh sáng, thú cưng, tần suất tưới, ngân sách → gọi `recommend_plants` + `get_product_detail` (chậu/đất) → gọi `create_shopping_plan` + `preview_plan_checkout` → gửi `handoffUrl` cho người dùng.
  - `track-orders-and-restock`: tổng hợp `list_my_orders` + `list_wishlist` + `list_notifications`.
  - `daily-plant-care-briefing`: gọi `get_due_care_tasks`, giải thích `careTips` và đề xuất `log_care_action` khi người dùng xác nhận đã chăm sóc.

---

## 5. Đặc tả các màn hình Frontend Phase 4 (`frontend/`)

- **Agent Hub (`/agent-hub`, `CUSTOMER`):**
  - Form tạo PAT (tên, hạn `7`/`30`/`90` ngày, chọn scopes `read`/`plan`/`order`; khi tích `order` yêu cầu tài khoản đã xác thực email và mở thêm phần nhập địa chỉ cố định, `maxOrdersPerDay`, `maxOrderSubtotal`, cờ `allowUsePoints`), modal hiện raw token **1 lần duy nhất** + nút Copy.
  - Bảng danh sách token đang có + nút **Thu hồi ngay** (`DELETE /agent-tokens/:id`).
  - Khối **Quick Connect JSON** cho Cursor / VS Code / Antigravity / MCP Inspector (ghi chú rõ hạn chế PAT với remote connectors chỉ hỗ trợ OAuth).
  - Bảng **Nhật ký Agent** (`GET /agent-tokens/audit-logs`, hiển thị `mcpTool`, hành động, mã trạng thái, thời gian).
- **Shopping Plans (`/plans` & `/agent/checkout/:planId`, `CUSTOMER`):**
  - Xem danh sách & chi tiết kế hoạch Agent đã lập (lý do `rationale`, cảnh báo `warnings`, báo giá live & tình trạng tồn kho từ `checkout-preview`).
  - Nút **Lưu trữ** (`PATCH .../archive`) và nút **"Nạp vào giỏ"**: nạp các món khả dụng vào `CartContext` (`localStorage: plantshop_cart_v1`) kèm `shoppingPlanId` rồi điều hướng sang `CheckoutPage` hiện có để người dùng chỉnh giỏ tự do và đặt đơn COD/VNPay (không tạo trang checkout riêng; tạo/sửa nội dung plan do Agent đảm nhận).
- **Care Plans (`/care-plans`, `CUSTOMER`):**
  - Đầy đủ CRUD: tab **"Cần tưới hôm nay"** (`GET /care-plans/due`) và **"Vườn cây của tôi"** (`GET /care-plans`), nút check-in 1 chạm (`WATER` / `FERTILIZE` / `PRUNE` / `MIST` / `NOTE`), modal thêm cây từ đơn `DELIVERED` hoặc từ catalog `PLANT`, sửa biệt danh/chu kỳ/ghi chú, xóa cây và xem lịch sử chăm sóc.
- **Notifications (`NotificationsPage`):** Hỗ trợ hiển thị loại thông báo `AGENT_ORDER_PLACED` kèm tên token, tổng tiền và liên kết tới `/orders/:orderId` để người dùng hủy nhanh nếu cần.

---

## 6. Tham chiếu nhanh Mã lỗi

Toàn bộ **41** mã lỗi (29 mã V1 + 12 mã Phase 4) kèm HTTP status, điều kiện kích hoạt và cấu trúc `details` được định nghĩa chuẩn tại [business-rules.md — Mục 8](../requirements/business-rules.md#8-danh-mục-mã-lỗi-chuẩn-error-code-registry).
