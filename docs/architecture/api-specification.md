# API Specification — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md) | [functional-requirements.md](../../requirements/functional-requirements.md) | [non-functional-requirements.md](../../requirements/non-functional-requirements.md) | [business-rules.md](../../requirements/business-rules.md)
> **Tài liệu thiết kế liên quan:** [architecture.md](./architecture.md) | [data-model.md](./data-model.md) | [technical-decisions.md](./technical-decisions.md)
> **Mục đích:** Đặc tả hợp đồng API RESTful (42 route operations) với chuẩn request/response envelope, phân trang, validation DTO, quyền truy cập, hành vi idempotency và mã lỗi chuẩn.

---

## 1. Quy ước chung (API Conventions)

- **Global Prefix:** `/api/v1` cho toàn bộ API.
- **Routes ngoại lệ bypass `/api/v1`:**
  - `GET /health` (Public, Docker healthcheck)
  - `GET /docs` (Swagger OpenAPI 3.0 UI)
  - `GET /uploads/*` (Static file ảnh từ `UPLOAD_DIR`)
- **Xác thực:** `Authorization: Bearer <accessToken>` (JWT stateless hạn `15m`, payload `{ sub, email, role }`).
- **Unified Response Envelope:**
  - **Success (`200` hoặc `201`):**
    ```json
    {
      "statusCode": 200,
      "message": "Success",
      "data": {}
    }
    ```

    - Trả `201`: `POST /auth/register`, `POST /orders`, `POST /reviews`, `POST /uploads/products`, `POST /admin/categories`, `POST /admin/products`.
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

#### 23. `POST /api/v1/orders` _(P1 COD, P2 VNPay, P3 Points — `CUSTOMER`)_

- **Body:**
  ```json
  {
    "items": [{ "productId": "<uuid>", "quantity": 2 }],
    "receiverName": "...",
    "phone": "0912345678",
    "address": "...",
    "paymentMethod": "COD",
    "usedPoints": 0
  }
  ```

  - `items`: 1–20 dòng, `quantity` 1–99, không trùng `productId`.
  - `phone`: `^(0|\+84)(3|5|7|8|9)\d{8}$`.
  - `paymentMethod`: mặc định `'COD'`; `usedPoints`: mặc định `0`.
- **Response `201`:** Thông tin đơn hàng (`id`, `orderStatus`, `paymentStatus`, `subtotal`, `shippingFee`, `usedPoints`, `discountAmount`, `earnedPoints`, `totalAmount`, `items`, `paymentExpiresAt`, và **`paymentUrl` nếu `VNPAY` — trả 1 lần duy nhất**).
- **Errors:** `400 VALIDATION_ERROR`, `400 DUPLICATE_ORDER_ITEM`, `400 PRODUCT_NOT_AVAILABLE` (`details: { productId }`), `400 POINTS_EXCEED_LIMIT`, `400 POINTS_NOT_ENOUGH`, `409 INSUFFICIENT_STOCK` (`details: { productId }`), `409 TOO_MANY_PENDING_PAYMENTS` (P2).

#### 24. `GET /api/v1/orders` _(P1, `CUSTOMER`, phân trang)_

- **Query:** `orderStatus?`, `page?`, `limit?`. Sắp xếp `createdAt DESC`.
- **Response `200`:** Danh sách đơn hàng của chính user hiện tại.

#### 25. `GET /api/v1/orders/:id` _(P1, `CUSTOMER`)_

- **Params:** `id` (UUID).
- **Response `200`:** Chi tiết đơn của user hiện tại (kèm `items`; ở Phase 2 mỗi item có thêm `isReviewed: boolean`).
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND` (kể cả đơn thuộc user khác).

#### 26. `PATCH /api/v1/orders/:id/cancel` _(P1, `CUSTOMER`)_

- **Body:** `{ cancelReason?: string }`.
- **Hành vi:** Chỉ hủy được khi `PENDING` & `UNPAID`. Hoàn kho + hoàn `usedPoints` (P3).
- **Response `200`:** Đơn hàng sau khi hủy (`orderStatus: "CANCELLED"`, `cancelledBy: "CUSTOMER"`).
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `409 INVALID_ORDER_TRANSITION`.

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

#### 41. `PATCH /api/v1/notifications/:id/read` _(P2, `CUSTOMER`)_

- **Response `200`:** Thông báo sau cập nhật (`isRead: true`).
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND` (bao gồm thông báo của user khác).

---

## 3. Tham chiếu nhanh Mã lỗi

Toàn bộ 29 mã lỗi (`VALIDATION_ERROR`..`REVIEW_ALREADY_EXISTS`) kèm HTTP status, điều kiện kích hoạt và cấu trúc `details` được định nghĩa chuẩn tại [business-rules.md — Mục 8](../../requirements/business-rules.md#8-danh-mục-mã-lỗi-chuẩn-error-code-registry).
