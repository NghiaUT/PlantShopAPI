# Functional Requirements — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md)
> **Tài liệu liên quan:** [business-rules.md](./business-rules.md) | [non-functional-requirements.md](./non-functional-requirements.md)
> **Mục đích:** Đặc tả chi tiết toàn bộ yêu cầu chức năng (Functional Requirements) với mã định danh ổn định (`FR-xxx`), ánh xạ 1-1 với `US-01`..`US-24`, phân kỳ triển khai (`P1`/`P2`/`P3`/`P4`), endpoint API, mã lỗi và ràng buộc nghiệp vụ nhằm duy trì ngữ cảnh nhất quán xuyên suốt các phiên phát triển.

---

## 1. Ngữ cảnh hệ thống & Quy ước chung (Cross-Session Context)

### 1.1. Tổng quan & Tech Stack
- **Hệ thống:** Backend RESTful API cho nền tảng thương mại điện tử cây cảnh (**PlantShop API**).
- **Stack cố định:** NestJS (TypeScript), TypeORM + PostgreSQL (`SnakeNamingStrategy`, `synchronize: false`, quản lý schema 100% bằng Migrations), Multer (lưu ảnh trên Docker Volume, phục vụ qua Static Route `/uploads/*`), Swagger OpenAPI 3.0 (`/docs`), Docker Compose; **Phase 4:** Standalone MCP Server (`mcp-server/` — Node/TS, `@modelcontextprotocol/sdk` Streamable HTTP, `openapi-typescript`), Web Frontend (`frontend/` — React 19 + Vite, chạy local cổng `5173`).
- **Timezone:** Mọi cột thời gian trong DB lưu kiểu `timestamptz` (UTC). Múi giờ `Asia/Ho_Chi_Minh` (`GMT+7`) dùng khi format tham số gửi VNPay, khi hiển thị, và cho ngày lịch nghiệp vụ ở Phase 4 (Care Plan đến hạn & hạn mức số đơn/ngày của Agent Token — xem `ADR-016`).

### 1.2. Định nghĩa nền tảng bắt buộc tuân thủ
- **Sản phẩm khả dụng (`Available Product`):** `product.is_active = true` **VÀ** `category.is_active = true`. Mọi luồng phía khách hàng (danh sách, chi tiết, gợi ý cây, gợi ý phụ kiện, wishlist khi thêm mới, đặt hàng, xem review) **chỉ** thao tác với sản phẩm khả dụng.
- **Vai trò (Roles):** Hệ thống có đúng **2 Role** lưu trong DB là `CUSTOMER` và `ADMIN` (`@Roles()` + `RolesGuard`). `Guest` là trạng thái chưa đăng nhập (không phải role). Tài khoản `ADMIN` chỉ được tạo qua seed, không có API tạo Admin. Admin muốn mua hàng phải dùng tài khoản `CUSTOMER` riêng.
- **Global Prefix & Route ngoại lệ:**
  - Mọi API endpoint dưới đây đều nằm dưới global prefix `/api/v1`.
  - **Ngoại lệ bypass `/api/v1`:** `GET /health`, `GET /llms.txt` (P4, `text/plain`, bypass `TransformResponseInterceptor`), Swagger UI `/docs`, Static files `/uploads/*`.
- **Unified Response Envelope:**
  - Thành công đơn: `{ "statusCode": 200|201, "message": "Success", "data": { ... } }`.
    - Trả `201`: các endpoint `POST` tạo mới tài nguyên (`register`, `orders`, `reviews`, `uploads/products`, `admin/categories`, `admin/products`, **P4:** `agent-tokens`, `shopping-plans`, `care-plans`, `care-plans/:id/logs`).
    - Trả `200`: các endpoint `POST` còn lại (`login`, `refresh`, `logout`, `products/recommend`, `auth/google`, `auth/verify-email/request`, `wishlists/:productId`) và toàn bộ `GET`, `PATCH`, `DELETE`.
  - Thành công phân trang: `{ "statusCode": 200, "message": "Success", "data": [ ... ], "meta": { "page", "limit", "totalItems", "totalPages" } }`.
    - Mặc định `page = 1`, `limit = 20`, giới hạn `1 <= limit <= 50`. Áp dụng cho mọi `GET` danh sách, **trừ** `GET /categories` và `GET /admin/categories`.
  - Lỗi chuẩn: `{ "statusCode": <HTTP>, "errorCode": "<CODE>", "message": "...", "details": null | [...] | { ... } }`.
  - **Ngoại lệ bắt buộc:** `GET /api/v1/payments/vnpay-ipn` **bypass cả Global Transform Interceptor và Exception Filter**, luôn trả HTTP `200` với JSON thô `{ "RspCode": "...", "Message": "..." }`.

### 1.3. Phân kỳ triển khai (Phases) & Quy tắc ưu tiên
- **Phase 1 (`P1` — Core MVP, nhóm `M`):** `US-01` → `US-06`, `US-10`, `US-12`, `US-15` → `US-17`, `US-19`. Luồng thanh toán **COD** (chưa áp điểm). Migration P1 tạo **đầy đủ tất cả cột** của 7 bảng P1, kể cả cột dùng cho P2–P3 (nullable hoặc default như `payment_method = 'COD'`, `used_points = 0`, `discount_amount = 0`).
- **Phase 2 (`P2` — Trải nghiệm & Thanh toán, nhóm `S`):** Theo thứ tự `US-13`, `US-18` (Review) → `US-11` (Wishlist & Notification) → `US-07` (VNPay Sandbox + Cron). Tạo 3 bảng P2 (`reviews`, `wishlists`, `notifications`) bằng migration riêng.
- **Phase 3 (`P3` — Mở rộng, nhóm `C`):** `US-14` (Green Points) → `US-08` (Google OAuth 2.0) → `US-09` (Email Verification + Mailpit).
- **Phase 4 (`P4` — Agent-Native Web & Standalone MCP Server):** `US-20` (Agent PAT, Default-Deny & Audit) → `US-21` (Shopping Plan & Checkout Handoff) → `US-22` (`mcp-server/` & `GET /llms.txt`) → `US-23` (Care Plan Pull-based) → `US-24` (Agent COD Order & `AGENT_ORDER_PLACED`). Không ấn định ngày mốc; triển khai theo 6 chặng tuần tự (xem [implementation-plan.md](../planning/implementation-plan.md)).
- **Quy tắc ưu tiên khi thiếu thời gian:** Hoàn thiện 100% Phase 1 + Review (`US-13`, `US-18`) kèm Swagger, Unit Test >= 70% và Docker Compose trước; VNPay (`US-07`), Wishlist (`US-11`) và Phase 3 là phần mở rộng. Trong Phase 4, ưu tiên hoàn thiện Token + Shopping Plan + `mcp-server/` + Care Plan trước khi mở đặt đơn COD trực tiếp qua Agent.

### 1.4. Ngoài phạm vi V1 & Phase 4 (Out-of-Scope Guardrails)
Các tính năng sau **tuyệt đối không** triển khai trong V1:
1. Chat hỗ trợ trực tiếp trong hệ thống.
2. Khách tự hủy đơn sau khi Admin đã xác nhận; đổi/trả hàng sau khi đơn `DELIVERED`.
3. Hoàn tiền tự động qua API VNPay (Admin hoàn tiền thủ công ngoài hệ thống rồi xác nhận trên API).
4. Danh mục đa cấp (category cha–con).
5. Thanh toán lại hoặc lấy lại `paymentUrl` cho đơn VNPay (`paymentUrl` chỉ trả 1 lần ở `POST /api/v1/orders`).
6. Khách tự sửa/xóa review; job dọn file ảnh mồ côi trên volume.
7. Quên mật khẩu / đổi mật khẩu; cập nhật hồ sơ cá nhân (`PATCH /users/me`); dashboard / báo cáo thống kê cho Admin.
8. Endpoint mock IPN trong API (chỉ dùng script CLI `npm run vnpay:mock-ipn`).

Các tính năng sau **ngoài phạm vi Phase 4**:
9. WebMCP (`navigator.modelContext`) và `/.well-known/mcp.json`.
10. OAuth 2.1 / Dynamic Client Registration cho MCP (chỉ dùng Scoped PAT Bearer).
11. Agent đặt trực tiếp đơn `VNPAY` (VNPay luôn phải qua giao diện web).
12. Khung chat AI / LLM nhúng trong web PlantShop; bộ MCP Tools cho `ADMIN`.
13. Cron tự nhắc tưới cây, auto-tạo Care Plan khi `DELIVERED`, hoặc email nhắc chăm sóc.
14. Sửa Agent Token sau khi tạo (`PATCH /agent-tokens/:id`), ghi audit log cho `GET` thành công, endpoint `POST /shopping-plans/:id/convert-order` và trang checkout riêng.

---

## 2. Ma trận phân quyền tổng quát (RBAC)

| Nhóm chức năng | Guest | CUSTOMER | ADMIN |
| :--- | :---: | :---: | :---: |
| `GET /health` | Có | Có | Có |
| Đăng ký, Đăng nhập, Refresh Token, Đăng xuất, Google OAuth, Xác thực link email | Có | Có | Có |
| Xem hồ sơ cá nhân (`GET /users/me`) | Không (`401`) | Có | Có |
| Gửi lại email xác thực (`POST /auth/verify-email/request`) | Không (`401`) | Có | Không (`403`) |
| Xem Danh mục active, Sản phẩm khả dụng, Gợi ý cây (`US-10`), Gợi ý phụ kiện (`US-12`), Review `VISIBLE` | Có | Có | Có |
| Tạo/Xem/Hủy đơn cá nhân, Wishlist, Thông báo, Tạo Review | Không (`401`) | Có | Không (`403`) |
| Upload ảnh, CRUD Danh mục/Sản phẩm, Nhập kho, Quản lý mọi đơn, Xác nhận hoàn tiền, Quản lý Review | Không (`401`) | Không (`403`) | Có |
| VNPay Return URL & IPN Webhook | Có (Public) | Có (Public) | Có (Public) |
| `GET /llms.txt` & MCP Catalog Tools (Guest, P4) | Có (Public) | Có | Có |
| Quản lý Agent PAT & Audit Logs (`JWT-only`, P4) | Không (`401`) | Có | Không (`403`) |
| Shopping Plan, Care Plan & MCP Tools có xác thực (P4) | Không (`401`) | Có (JWT hoặc PAT đúng scope) | Không (`403`) |

---

## 3. Đặc tả Yêu cầu Chức năng chi tiết

### 3.1. Hạ tầng hệ thống (System)

#### `FR-001` — Kiểm tra sức khỏe hệ thống (Healthcheck)
- **Phase:** `P1` | **Priority:** `M` | **Actor:** Public (Docker Healthcheck)
- **Endpoint:** `GET /health` *(bypass prefix `/api/v1`)*
- **Mô tả:** Trả về trạng thái hoạt động của ứng dụng NestJS và tình trạng kết nối cơ sở dữ liệu PostgreSQL để phục vụ Docker Compose healthcheck.
- **Tiêu chí chấp nhận:**
  - Trả HTTP `200` khi app chạy và kết nối DB thành công.
  - Không yêu cầu xác thực JWT.

---

### 3.2. Xác thực & Người dùng (Auth & Users)

#### `FR-002` — Đăng ký tài khoản bằng Email & Mật khẩu
- **User Story:** `US-01` | **Phase:** `P1` | **Priority:** `M` | **Actor:** Guest
- **Endpoint:** `POST /api/v1/auth/register` (`201 Created`)
- **Input:** `email` (chuẩn hóa `trim` + lowercase), `password` (8–72 ký tự), `fullName` (bắt buộc, 2–100 ký tự).
- **Hành vi:**
  - Kiểm tra trùng `email` sau khi chuẩn hóa; trùng trả `409 EMAIL_ALREADY_EXISTS`.
  - Băm mật khẩu bằng `bcrypt`; gán role mặc định `CUSTOMER`, `green_points = 0`, `is_email_verified = false`.
  - Trả thông tin user cơ bản, **không** trả `accessToken`/`refreshToken`, tuyệt đối không lộ `passwordHash`.
  - Áp dụng rate limit theo IP (xem `NFR-002`).
- **Quy tắc liên quan:** `BR-025`, `NFR-002`, `NFR-003`.

#### `FR-003` — Đăng nhập bằng Email & Mật khẩu
- **User Story:** `US-02` | **Phase:** `P1` | **Priority:** `M` | **Actor:** Guest / Customer / Admin
- **Endpoint:** `POST /api/v1/auth/login` (`200 OK`)
- **Input:** `email` (chuẩn hóa `trim` + lowercase), `password`.
- **Hành vi:**
  - Kiểm tra email tồn tại và `passwordHash` khớp bằng `bcrypt`. Nếu user đăng ký qua Google OAuth (`passwordHash = null`) hoặc sai thông tin → trả `401 INVALID_CREDENTIALS`.
  - Cấp cặp token trong response JSON:
    - `accessToken`: JWT stateless hạn `15m`, payload `{ sub, email, role }`. `JwtAuthGuard` verify chữ ký & hạn, không query DB mỗi request.
    - `refreshToken`: hạn `1d`, lưu dạng hash `SHA-256` trong bảng `refresh_tokens`.
  - Áp dụng rate limit theo IP (xem `NFR-002`).
- **Quy tắc liên quan:** `BR-025`, `NFR-002`, `NFR-004`.

#### `FR-004` — Làm mới phiên (Atomic Refresh Token Rotation & Reuse Detection)
- **User Story:** `US-02` | **Phase:** `P1` | **Priority:** `M` | **Actor:** Public (mang `refreshToken` trong body)
- **Endpoint:** `POST /api/v1/auth/refresh` (`200 OK`)
- **Input:** `{ refreshToken }` qua body JSON.
- **Hành vi:**
  - Thực hiện xoay vòng nguyên tử trong **1 transaction** (chống 2 request song song cùng mang 1 token):
    1. Chạy atomic `UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = :tokenHash AND revoked_at IS NULL AND expires_at > NOW() RETURNING id, user_id`.
    2. Nếu `affected === 1`: tạo bản ghi refresh token mới (hạn 1 ngày tính từ thời điểm refresh), commit và trả cặp `accessToken` + `refreshToken` mới.
    3. Nếu `affected === 0`: kiểm tra token trong DB:
       - Tồn tại và `revoked_at IS NOT NULL` → thu hồi toàn bộ refresh token đang hoạt động của user đó, commit và trả `401 TOKEN_REUSE_DETECTED`.
       - Không tồn tại hoặc đã hết hạn → rollback và trả `401 INVALID_REFRESH_TOKEN`.
- **Quy tắc liên quan:** `BR-026`, `NFR-005`.

#### `FR-005` — Đăng xuất (Logout)
- **User Story:** `US-02` | **Phase:** `P1` | **Priority:** `M` | **Actor:** Public (mang `refreshToken` trong body)
- **Endpoint:** `POST /api/v1/auth/logout` (`200 OK`)
- **Input:** `{ refreshToken }` qua body JSON.
- **Hành vi:**
  - **Xóa cứng** bản ghi `refresh_tokens` khớp `SHA-256(refreshToken)` (không đặt `revoked_at`, để nếu client gửi lại token đã logout chỉ nhận `401 INVALID_REFRESH_TOKEN`, không kích hoạt reuse detection).
  - **Idempotent:** token không tồn tại vẫn trả `200`.
  - Access token cũ tiếp tục có hiệu lực tới khi hết hạn (tối đa 15 phút) — chấp nhận được với JWT stateless.
- **Quy tắc liên quan:** `BR-026`, `NFR-005`.

#### `FR-006` — Xem hồ sơ cá nhân
- **User Story:** `US-02`, `US-14`, `US-09` | **Phase:** `P1` | **Priority:** `M` | **Actor:** `CUSTOMER`, `ADMIN`
- **Endpoint:** `GET /api/v1/users/me` (`200 OK`)
- **Hành vi:** Trả thông tin hồ sơ của user đang đăng nhập, bao gồm `id`, `email`, `fullName`, `role`, `greenPoints`, `isEmailVerified`. Tuyệt đối không trả `passwordHash`, `emailVerifyTokenHash`.

#### `FR-007` — Đăng nhập bằng Google OAuth 2.0
- **User Story:** `US-08` | **Phase:** `P3` | **Priority:** `C` | **Actor:** Guest
- **Endpoint:** `POST /api/v1/auth/google` (`200 OK`)
- **Input:** `{ idToken }`.
- **Hành vi:**
  - Verify `idToken` với `GOOGLE_CLIENT_ID`. Nếu `email_verified = false` → trả `401 GOOGLE_EMAIL_NOT_VERIFIED`.
  - Tìm user theo `google_id = sub` trước; nếu khớp → đăng nhập và trả cặp token như `FR-003`.
  - Nếu chưa có `google_id = sub`, xử lý theo email trong **1 transaction**:
    1. Email chưa tồn tại → tạo user mới (`passwordHash = null`, `googleId = sub`, `isEmailVerified = true`, role `CUSTOMER`).
    2. Email đã tồn tại & `isEmailVerified = false` → chống pre-hijacking: đặt `passwordHash = null`, xóa `emailVerifyTokenHash` & `emailVerifyExpiresAt`, thu hồi toàn bộ `refresh_tokens` cũ của user, gán `googleId = sub`, `isEmailVerified = true`.
    3. Email đã tồn tại & `isEmailVerified = true`:
       - Nếu đã gắn `googleId` khác → `409 GOOGLE_ACCOUNT_CONFLICT`.
       - Ngược lại → giữ nguyên `passwordHash`, liên kết `googleId = sub`.
  - Cấp cặp `accessToken` + `refreshToken` như `FR-003`.
- **Quy tắc liên quan:** `BR-027`.

#### `FR-008` — Xác thực Email tài khoản
- **User Story:** `US-09` | **Phase:** `P3` | **Priority:** `C` | **Actor:** `CUSTOMER` (yêu cầu gửi), Public (xác nhận link)
- **Endpoints:**
  - `POST /api/v1/auth/verify-email/request` (`200 OK`, quyền `CUSTOMER`): sinh token xác thực hạn 24 giờ, lưu dạng hash (`email_verify_token_hash`, `email_verify_expires_at`) trên bảng `users` và gửi email chứa link (qua Mailpit trên local Docker).
  - `GET /api/v1/auth/verify-email?token=` (`200 OK`, Public): đối chiếu token hash và thời hạn; nếu hợp lệ đặt `is_email_verified = true` và xóa token. Đã xác thực trước đó vẫn trả `200` (idempotent). Token sai hoặc hết hạn → `400 INVALID_VERIFY_TOKEN`.
- **Lưu ý:** Tài khoản chưa xác thực email **không** bị chặn đặt hàng.
- **Quy tắc liên quan:** `BR-028`.

---

### 3.3. Danh mục & Upload ảnh (Categories & Uploads)

#### `FR-009` — Xem danh sách danh mục đang hoạt động (Khách)
- **User Story:** `US-03`, `US-19` | **Phase:** `P1` | **Priority:** `M` | **Actor:** Public
- **Endpoint:** `GET /api/v1/categories` (`200 OK`)
- **Hành vi:** Trả toàn bộ danh mục có `is_active = true` (không phân trang).

#### `FR-010` — Quản lý danh mục (Admin CRUD)
- **User Story:** `US-19` | **Phase:** `P1` | **Priority:** `M` | **Actor:** `ADMIN`
- **Endpoints:**
  - `GET /api/v1/admin/categories` (`200 OK`): trả toàn bộ danh mục kể cả đang ẩn (`is_active = false`), không phân trang.
  - `POST /api/v1/admin/categories` (`201 Created`): tạo danh mục mới; tự sinh `slug` từ `name` (bỏ dấu tiếng Việt, kebab-case); trùng slug → `409 CATEGORY_SLUG_EXISTS`.
  - `PATCH /api/v1/admin/categories/:id` (`200 OK`): cập nhật `name` (tự sinh lại `slug`, trùng → `409 CATEGORY_SLUG_EXISTS`) hoặc `isActive`. Ẩn danh mục (`isActive = false`) khiến toàn bộ sản phẩm thuộc danh mục đó trở thành không khả dụng.
  - `DELETE /api/v1/admin/categories/:id` (`200 OK`): xóa cứng danh mục; cấm xóa nếu còn sản phẩm tham chiếu (FK `ON DELETE RESTRICT` → `409 CATEGORY_IN_USE`).
- **Quy tắc liên quan:** `BR-001`, `BR-008`.

#### `FR-011` — Upload hình ảnh sản phẩm
- **User Story:** `US-15` | **Phase:** `P1` | **Priority:** `M` | **Actor:** `ADMIN`
- **Endpoint:** `POST /api/v1/uploads/products` (`201 Created`)
- **Input:** `multipart/form-data`, 1 ảnh/request qua field `file`.
- **Hành vi:**
  - Kiểm tra dung lượng tối đa `5MB` (vượt → `400 FILE_TOO_LARGE`).
  - Kiểm tra magic bytes chỉ cho phép JPEG, PNG, WebP (sai → `400 INVALID_FILE_TYPE`).
  - Đổi tên file bằng UUID, lưu tại `${UPLOAD_DIR}/products/<uuid>.<ext>`.
  - Trả về `{ key: "products/<uuid>.<ext>", url: "${PUBLIC_BASE_URL}/uploads/products/<uuid>.<ext>" }`.
- **Quy tắc liên quan:** `NFR-007`.

---

### 3.4. Sản phẩm, Tìm kiếm & Hệ thống gợi ý (Products & Recommendations)

#### `FR-012` — Tìm kiếm và lọc danh sách sản phẩm (Khách)
- **User Story:** `US-03` | **Phase:** `P1` | **Priority:** `M` | **Actor:** Public
- **Endpoint:** `GET /api/v1/products` (`200 OK`, có phân trang)
- **Query params:**
  - `q`: tìm theo `name` / `scientificName`, hỗ trợ tiếng Việt không dấu (so khớp trên `search_text` bằng `ILIKE`, đã escape `%` và `_`).
  - `categoryId` (UUID), `productType` (`PLANT` | `POT` | `SOIL_FERTILIZER` | `MEDICINE`).
  - `minPrice`, `maxPrice`: nếu `minPrice > maxPrice` → `400 VALIDATION_ERROR`.
  - Thuộc tính chăm sóc: `lightRequirement`, `careLevel`, `isPetFriendly` (parse boolean chuẩn, xem `NFR-003`). Khi có bất kỳ bộ lọc chăm sóc nào, chỉ trả sản phẩm `PLANT`.
  - `sort`: `newest` (mặc định, `createdAt DESC`), `price_asc`, `price_desc`, `rating_desc`.
  - `page` (mặc định `1`), `limit` (mặc định `20`, 1–50).
- **Hành vi:** Chỉ trả sản phẩm khả dụng; mỗi phần tử kèm `thumbnailUrl` (URL của ảnh có `sort_order` nhỏ nhất).
- **Quy tắc liên quan:** `BR-001`, `NFR-011`.

#### `FR-013` — Xem chi tiết sản phẩm & Gợi ý phụ kiện đi kèm
- **User Story:** `US-04`, `US-12` | **Phase:** `P1` | **Priority:** `M` | **Actor:** Public
- **Endpoint:** `GET /api/v1/products/:id` (`200 OK`)
- **Hành vi:**
  - Nếu sản phẩm không tồn tại hoặc không khả dụng → `404 NOT_FOUND`.
  - Trả đầy đủ thông tin sản phẩm: mô tả, thông số chăm sóc (nếu là `PLANT`), danh sách ảnh theo `sort_order`, `price`, `stock`, `avgRating`, `ratingCount`.
  - Trả kèm trường `recommendedAccessories: { pots: [], soils: [] }`:
    - Nếu là `PLANT`: `pots` = tối đa 4 `POT` cùng `size`; `soils` = tối đa 4 `SOIL_FERTILIZER` cùng `soilType` (không gợi ý `MEDICINE`); chỉ lấy sản phẩm khả dụng có `stock > 0`, sắp xếp `avgRating DESC, createdAt DESC`.
    - Nếu không phải `PLANT`: trả `{ pots: [], soils: [] }`.
  - Danh sách review không nhúng ở đây (tách sang `FR-024`).
- **Quy tắc liên quan:** `BR-001`, `BR-011`.

#### `FR-014` — Gợi ý cây cảnh theo điều kiện không gian sống
- **User Story:** `US-10` | **Phase:** `P1` | **Priority:** `M` | **Actor:** Public
- **Endpoint:** `POST /api/v1/products/recommend` (`200 OK`)
- **Input:** `{ lightRequirement, hasPets, wateringIntervalDays (1–30) }`.
- **Hành vi:**
  - Lọc cứng: `productType = 'PLANT'`, sản phẩm khả dụng, `stock > 0`; nếu `hasPets === true` bắt buộc `isPetFriendly = true`.
  - Chấm điểm thang 100 (ánh sáng 60đ + chu kỳ tưới 40đ) bằng pure service `PlantMatchScoringService`.
  - Loại cây có `matchScore = 0`; sắp xếp `matchScore DESC, avgRating DESC, createdAt DESC`; trả tối đa **10** cây.
  - Mỗi phần tử trả kèm `matchScore`, `reasons: string[]`, `warnings: string[]`.
- **Quy tắc liên quan:** `BR-010`.

#### `FR-015` — Quản lý sản phẩm & Tồn kho (Admin)
- **User Story:** `US-16` | **Phase:** `P1` | **Priority:** `M` | **Actor:** `ADMIN`
- **Endpoints:**
  - `GET /api/v1/admin/products` (`200 OK`, có phân trang): xem mọi sản phẩm (gồm cả ẩn); lọc theo `isActive`, `categoryId`, `productType`, `q`.
  - `GET /api/v1/admin/products/:id` (`200 OK`): xem chi tiết mọi sản phẩm kể cả không khả dụng.
  - `POST /api/v1/admin/products` (`201 Created`):
    - Validate trường theo ma trận `productType` (`BR-009`), các trường không áp dụng bị bỏ qua và lưu `null`.
    - `price` trong khoảng `1.000–50.000.000đ`.
    - `imageKeys: string[]` gồm 1–10 key, không trùng trong cùng 1 sản phẩm (cho phép dùng chung giữa các sản phẩm khác nhau); mỗi key phải khớp `^products/<uuid>\.(jpg|png|webp)$` và tồn tại file trên volume (sai → `400 INVALID_IMAGE_KEY`); thứ tự mảng là `sort_order`.
    - Sản phẩm mới tạo luôn có `stock = 0`; tự tính `search_text`.
  - `PATCH /api/v1/admin/products/:id` (`200 OK`):
    - Không nhận trường `stock` và `productType` (`ValidationPipe` chặn).
    - Không được gửi `null` để xóa trường bắt buộc của `productType` hiện tại.
    - Nếu gửi `imageKeys` → validate như khi tạo và thay thế toàn bộ danh sách ảnh của sản phẩm.
    - Không có API xóa cứng sản phẩm; ẩn sản phẩm bằng `isActive = false`.
    - Cập nhật lại `search_text` khi đổi `name` hoặc `scientificName`.
  - `PATCH /api/v1/admin/products/:id/stock` (`200 OK`):
    - Input `{ delta }` (số nguyên khác `0`).
    - Cập nhật nguyên tử `stock = stock + delta` với điều kiện `stock + delta >= 0`. Nếu không tồn tại → `404 NOT_FOUND`; nếu khiến tồn kho âm → `409 STOCK_WOULD_BE_NEGATIVE`.
    - **Phase 2:** Sau khi transaction commit, nếu `oldStock === 0 && newStock > 0` và sản phẩm khả dụng → phát sự kiện nội bộ `product.restocked` (`FR-028`).
- **Quy tắc liên quan:** `BR-009`, `BR-016`, `NFR-007`, `NFR-009`, `NFR-011`.

---

### 3.5. Đơn hàng & Thanh toán (Orders & Payments)

#### `FR-016` — Tạo đơn hàng (COD & VNPay, hỗ trợ Green Points ở P3)
- **User Story:** `US-05`, `US-07`, `US-14` | **Phase:** `P1` (COD), `P2` (VNPay), `P3` (Green Points) | **Priority:** `M` | **Actor:** `CUSTOMER`
- **Endpoint:** `POST /api/v1/orders` (`201 Created`)
- **Input:**
  - `items`: mảng `[{ productId, quantity }]` (1–20 dòng, `quantity` 1–99; trùng `productId` → `400 DUPLICATE_ORDER_ITEM`).
  - `receiverName`, `phone` (regex VN `^(0|\+84)(3|5|7|8|9)\d{8}$`), `address`.
  - `paymentMethod`: mặc định `'COD'` (P2 hỗ trợ `'VNPAY'`).
  - `usedPoints`: mặc định `0` (P3 áp dụng tiêu điểm).
- **Hành vi (trong 1 transaction):**
  1. Khóa dòng `users` (`SELECT ... FOR UPDATE`) để kiểm tra đồng thời giới hạn tối đa **2** đơn VNPay `PENDING/UNPAID` (P2; vượt → `409 TOO_MANY_PENDING_PAYMENTS`) và số dư `green_points` (P3).
  2. Sắp xếp `items` theo `productId` tăng dần để chống deadlock; trừ kho nguyên tử từng sản phẩm khả dụng và lấy snapshot (`name`, `price`, `product_type`, `size`). Nếu lỗi kiểm tra lại để trả chính xác `400 PRODUCT_NOT_AVAILABLE` hoặc `409 INSUFFICIENT_STOCK` kèm `details: { "productId": ... }` rồi rollback.
  3. Tính toán tiền bằng `OrderPricingService` (`BR-002`..`BR-006`): `subtotal`, `shippingFee`, `discountAmount`, `totalAmount`, `earnedPoints`. Validate `usedPoints <= maxUsedPoints` (`400 POINTS_EXCEED_LIMIT`) và `usedPoints <= user.greenPoints` (`400 POINTS_NOT_ENOUGH`), sau đó trừ `green_points`.
  4. Lưu `orders` (`orderStatus = 'PENDING'`, `paymentStatus = 'UNPAID'`) và `order_items`.
  5. Nếu `paymentMethod === 'VNPAY'` (P2): sinh `vnp_txn_ref = order.id` bỏ dấu gạch nối (32 ký tự hex), lưu `payment_expires_at = createdAt + 15 phút`, ký HMAC-SHA512 và trả kèm `paymentUrl` **duy nhất 1 lần** trong response.
- **Quy tắc liên quan:** `BR-002`..`BR-007`, `BR-018`..`BR-022`, `NFR-008`. *(Phase 4 mở rộng tại `FR-032`: thêm `shoppingPlanId?` và chế độ đặt COD qua Agent PAT scope `order`.)*

#### `FR-017` — Xem lịch sử & chi tiết đơn hàng cá nhân
- **User Story:** `US-06` | **Phase:** `P1` (cơ bản), `P2` (thêm `isReviewed`) | **Priority:** `M` | **Actor:** `CUSTOMER`
- **Endpoints:**
  - `GET /api/v1/orders` (`200 OK`, có phân trang): danh sách đơn của user hiện tại, hỗ trợ lọc tùy chọn `?orderStatus=`, sắp xếp `createdAt DESC`.
  - `GET /api/v1/orders/:id` (`200 OK`): chi tiết đơn của user hiện tại. Nếu đơn không tồn tại hoặc thuộc user khác → trả `404 NOT_FOUND` (không trả `403` để tránh lộ ID). Ở Phase 2, mỗi `orderItem` trả kèm cờ `isReviewed`.
- **Quy tắc liên quan:** `NFR-004`.

#### `FR-018` — Khách hàng hủy đơn chưa xác nhận
- **User Story:** `US-06` | **Phase:** `P1` | **Priority:** `M` | **Actor:** `CUSTOMER`
- **Endpoint:** `PATCH /api/v1/orders/:id/cancel` (`200 OK`)
- **Input:** `{ cancelReason? }` (tùy chọn với khách).
- **Hành vi:**
  - Nếu đơn không thuộc user → `404 NOT_FOUND`.
  - Chỉ cho phép hủy khi `orderStatus === 'PENDING' && paymentStatus === 'UNPAID'` (kể cả COD lẫn VNPay chưa thanh toán). Đơn VNPay đã `PAID` hoặc đơn đã xác nhận → `409 INVALID_ORDER_TRANSITION`.
  - Cập nhật nguyên tử (kiểm tra `affected === 1`): chuyển `orderStatus = 'CANCELLED'`, `cancelledBy = 'CUSTOMER'`, giữ `paymentStatus = 'UNPAID'`; hoàn 100% tồn kho và hoàn 100% `usedPoints` (P3).
  - Không phát sự kiện `product.restocked` khi hoàn kho do hủy đơn.
- **Quy tắc liên quan:** `BR-017`, `BR-021`, `BR-022`. *(Phase 4 mở rộng tại `FR-032`: Agent PAT scope `order` chỉ hủy được đơn do chính token đó tạo.)*

#### `FR-019` — Quản lý & cập nhật trạng thái đơn hàng (Admin)
- **User Story:** `US-17` | **Phase:** `P1` | **Priority:** `M` | **Actor:** `ADMIN`
- **Endpoints:**
  - `GET /api/v1/admin/orders` (`200 OK`, có phân trang): lọc theo `orderStatus`, `paymentStatus`, `paymentMethod`, sắp xếp `createdAt DESC`.
  - `GET /api/v1/admin/orders/:id` (`200 OK`): xem chi tiết mọi đơn hàng.
  - `PATCH /api/v1/admin/orders/:id/status` (`200 OK`):
    - Input `{ status, cancelReason? }`. Admin **không** được set `paymentStatus` trực tiếp.
    - Kiểm tra chuyển trạng thái hợp lệ bằng `OrderStateTransitionGuard` theo bảng State Machine (`BR-022`); sai → `409 INVALID_ORDER_TRANSITION`.
    - Chuyển sang `CANCELLED` bắt buộc có `cancelReason` (thiếu → `400 VALIDATION_ERROR`).
    - Thực thi nguyên tử với điều kiện `WHERE` theo guard (`affected === 1`):
      - `SHIPPING -> DELIVERED`: với COD đồng thời đặt `paymentStatus = 'PAID'`; đặt `isPointsAwarded = true` và cộng `earnedPoints` vào `users.green_points` **đúng 1 lần** (P3).
      - Hủy đơn COD (`PENDING`/`CONFIRMED`/`SHIPPING` & `UNPAID`): chuyển `CANCELLED`/`UNPAID`, hoàn kho + hoàn `usedPoints`.
      - Hủy đơn VNPay chưa trả (`PENDING` & `UNPAID`): chuyển `CANCELLED`/`UNPAID`, hoàn kho + hoàn `usedPoints`.
      - Hủy đơn VNPay đã trả (`PENDING`/`CONFIRMED`/`SHIPPING` & `PAID`): chuyển `CANCELLED`/`REFUND_PENDING`, hoàn kho + hoàn `usedPoints`.
- **Quy tắc liên quan:** `BR-006`, `BR-007`, `BR-020`..`BR-022`.

#### `FR-020` — Admin xác nhận đã hoàn tiền thủ công đơn VNPay
- **User Story:** `US-07`, `US-17` | **Phase:** `P2` | **Priority:** `S` | **Actor:** `ADMIN`
- **Endpoint:** `PATCH /api/v1/admin/orders/:id/confirm-refund` (`200 OK`)
- **Hành vi:**
  - Chỉ hợp lệ khi đơn là `VNPAY` và đang ở `CANCELLED` & `REFUND_PENDING` (sai → `409 INVALID_ORDER_TRANSITION`).
  - Chuyển `paymentStatus = 'REFUNDED'`. Không thay đổi kho hoặc điểm (đã hoàn lúc hủy đơn).
- **Quy tắc liên quan:** `BR-022`.

#### `FR-021` — Xử lý VNPay IPN Webhook (Đối soát thanh toán)
- **User Story:** `US-07` | **Phase:** `P2` | **Priority:** `S` | **Actor:** Public (VNPay Server)
- **Endpoint:** `GET /api/v1/payments/vnpay-ipn` *(HTTP `200`, JSON thô `{ "RspCode", "Message" }`, bypass Interceptor & Exception Filter)*
- **Hành vi:**
  - Xác định thanh toán thành công **chỉ khi** `vnp_ResponseCode === '00' && vnp_TransactionStatus === '00'`; mọi tổ hợp khác tính là thất bại.
  - Kiểm tra tuần tự: (1) chữ ký HMAC-SHA512 (`97`), (2) tìm đơn theo `vnp_TxnRef` (`01`), (3) `vnp_Amount === totalAmount * 100` (`04`), (4) khớp dòng chuyển trạng thái IPN trong State Machine (`00`), (5) đã xử lý trước đó / không khớp trạng thái (`02`), (6) lỗi không mong muốn (`99`).
  - Cập nhật nguyên tử (idempotent):
    - Thành công trên `PENDING` & `UNPAID` → `PENDING` / `PAID`, lưu `vnpTransactionNo`, `vnpPayDate`.
    - Thất bại trên `PENDING` & `UNPAID` → `CANCELLED` / `FAILED`, `cancelledBy = 'SYSTEM'`, `cancelReason = 'PAYMENT_FAILED'`, hoàn kho & hoàn `usedPoints`.
    - Thành công đến muộn trên `CANCELLED` & (`UNPAID` hoặc `EXPIRED`) → `CANCELLED` / `REFUND_PENDING`, lưu `vnpTransactionNo`, `vnpPayDate`, log `ERROR`, trả `RspCode = '00'`.
- **Quy tắc liên quan:** `BR-022`, `BR-023`.

#### `FR-022` — Xử lý VNPay Return URL
- **User Story:** `US-07` | **Phase:** `P2` | **Priority:** `S` | **Actor:** Public (Browser redirect)
- **Endpoint:** `GET /api/v1/payments/vnpay-return` (`200 OK`)
- **Hành vi:**
  - Chỉ verify chữ ký HMAC-SHA512 (sai chữ ký → `400 VALIDATION_ERROR`).
  - Tra cứu đơn và trả `{ orderId, vnpResponseCode, orderStatus, paymentStatus }`.
  - **Tuyệt đối không cập nhật DB** (chỉ IPN được cập nhật).
- **Quy tắc liên quan:** `BR-024`.

#### `FR-023` — Cron Job tự động hủy đơn VNPay quá hạn thanh toán
- **User Story:** `US-07` | **Phase:** `P2` | **Priority:** `S` | **Actor:** System (`@nestjs/schedule`)
- **Hành vi:**
  - Chạy định kỳ mỗi **5 phút**, truy vấn qua index `(payment_method, order_status, payment_status, payment_expires_at)` các đơn VNPay đang `PENDING` & `UNPAID` và đã quá `payment_expires_at + 5 phút` (tổng thời gian thực tế bị hủy 20–25 phút sau khi tạo).
  - Cập nhật nguyên tử từng đơn (`affected === 1`): chuyển `CANCELLED` / `EXPIRED`, `cancelledBy = 'SYSTEM'`, `cancelReason = 'PAYMENT_EXPIRED'`, hoàn kho & hoàn `usedPoints`.
- **Quy tắc liên quan:** `BR-018`, `BR-022`.

---

### 3.6. Đánh giá sản phẩm (Reviews)

#### `FR-024` — Xem danh sách đánh giá công khai của sản phẩm
- **User Story:** `US-13`, `US-04` | **Phase:** `P2` | **Priority:** `S` | **Actor:** Public
- **Endpoint:** `GET /api/v1/products/:id/reviews` (`200 OK`, có phân trang)
- **Hành vi:**
  - Nếu sản phẩm không khả dụng → `404 NOT_FOUND`.
  - Chỉ trả các review có `status = 'VISIBLE'`, sắp xếp `createdAt DESC`.
  - Trả kèm `fullName` người đánh giá, **không** lộ `email`.
- **Quy tắc liên quan:** `BR-001`, `BR-014`.

#### `FR-025` — Khách hàng tạo đánh giá sản phẩm đã mua
- **User Story:** `US-13` | **Phase:** `P2` | **Priority:** `S` | **Actor:** `CUSTOMER`
- **Endpoint:** `POST /api/v1/reviews` (`201 Created`)
- **Input:** `{ orderItemId, rating (1..5), tags? (0–4 phần tử không trùng thuộc enum), comment? (tối đa 1000 ký tự) }`. Không nhận `productId` từ client (lấy trực tiếp từ `orderItem`).
- **Hành vi (trong 1 transaction):**
  - Kiểm tra `orderItemId` thuộc đơn của user hiện tại; không có → `404 ORDER_ITEM_NOT_FOUND`.
  - Kiểm tra đơn hàng ở trạng thái `DELIVERED`; không → `409 ORDER_NOT_DELIVERED`.
  - Ràng buộc `UNIQUE(order_item_id)`; đã đánh giá → `409 REVIEW_ALREADY_EXISTS`.
  - Tạo review với `status = 'VISIBLE'`.
  - Khóa dòng sản phẩm (`SELECT ... FOR UPDATE`) và tính lại `avgRating` (làm tròn 2 chữ số thập phân) cùng `ratingCount` trên các review `VISIBLE`.
- **Quy tắc liên quan:** `BR-012`..`BR-014`, `NFR-010`.

#### `FR-026` — Admin xem & ẩn/hiện đánh giá
- **User Story:** `US-18` | **Phase:** `P2` | **Priority:** `S` | **Actor:** `ADMIN`
- **Endpoints:**
  - `GET /api/v1/admin/reviews` (`200 OK`, có phân trang): xem toàn bộ review, hỗ trợ lọc theo `status`, `productId`.
  - `PATCH /api/v1/admin/reviews/:id/status` (`200 OK`): chuyển `status` giữa `VISIBLE` và `HIDDEN`.
    - **Idempotent:** đổi sang đúng trạng thái hiện tại vẫn trả `200` và không cần tính lại rating.
    - Khi trạng thái thay đổi: khóa dòng sản phẩm (`SELECT ... FOR UPDATE`) trong cùng transaction và tính lại `avgRating`, `ratingCount`.
- **Quy tắc liên quan:** `BR-013`, `NFR-010`.

---

### 3.7. Wishlist & Thông báo nhập hàng (Wishlist & Notifications)

#### `FR-027` — Quản lý danh sách yêu thích (Wishlist)
- **User Story:** `US-11` | **Phase:** `P2` | **Priority:** `S` | **Actor:** `CUSTOMER`
- **Endpoints:**
  - `GET /api/v1/wishlists` (`200 OK`, có phân trang): trả danh sách sản phẩm user đã lưu, **bao gồm cả sản phẩm đã trở nên không khả dụng**, kèm cờ `isAvailable` để user tự xóa.
  - `POST /api/v1/wishlists/:productId` (`200 OK`): thêm sản phẩm vào wishlist. Nếu sản phẩm không khả dụng → `400 PRODUCT_NOT_AVAILABLE`. Thêm trùng trả `200` (idempotent).
  - `DELETE /api/v1/wishlists/:productId` (`200 OK`): xóa sản phẩm khỏi wishlist. Mục không tồn tại vẫn trả `200` (idempotent).
- **Quy tắc liên quan:** `BR-001`, `BR-015`.

#### `FR-028` — Thông báo khi sản phẩm có hàng trở lại (Back-in-Stock Notifications)
- **User Story:** `US-11` | **Phase:** `P2` | **Priority:** `S` | **Actor:** System (`@nestjs/event-emitter`) & `CUSTOMER`
- **Endpoints:**
  - `GET /api/v1/notifications` (`200 OK`, có phân trang): trả danh sách thông báo của user hiện tại, sắp xếp `createdAt DESC`.
  - `PATCH /api/v1/notifications/:id/read` (`200 OK`): đánh dấu đã đọc (`is_read = true`). Truy cập thông báo của người khác → `404 NOT_FOUND`.
- **Luồng phát thông báo:**
  - Chỉ phát sự kiện in-process `product.restocked` từ `PATCH /api/v1/admin/products/:id/stock` **sau khi transaction commit**, khi `oldStock === 0 && newStock > 0` và sản phẩm khả dụng.
  - Tạo bản ghi `notifications` (`type = 'BACK_IN_STOCK'`, `metadata = { productId }`) cho toàn bộ user đang giữ sản phẩm trong `wishlists` (giữ nguyên wishlist entry).
  - Listener hoạt động fail-safe: lỗi chỉ log `ERROR`, không làm fail response nhập kho.
- **Quy tắc liên quan:** `BR-016`, `BR-017`. *(Phase 4 mở rộng tại `FR-033`: bổ sung loại thông báo `AGENT_ORDER_PLACED` từ sự kiện `order.placed_by_agent`.)*

---

### 3.8. Agent-Native Platform, Shopping Plans, Care Plans & Standalone MCP Server (Phase 4)

#### `FR-029` — Quản lý Agent Token (PAT) & Nhật ký hoạt động Agent
- **User Story:** `US-20` | **Phase:** `P4` | **Actor:** `CUSTOMER` (**JWT-only**, cấm PAT tự gọi, chặn `ADMIN` `403`)
- **Endpoints:**
  - `POST /api/v1/agent-tokens` (`201 Created`): tạo PAT mới với `{ name, scopes (1..3 trong read|plan|order), expiresInDays (7|30|90), allowUsePoints?, maxOrdersPerDay?, maxOrderSubtotal?, shippingReceiverName?, shippingPhone?, shippingAddress? }`.
    - Kiểm tra tối đa `5` token đang hoạt động (`revoked_at IS NULL AND expires_at > NOW()`); vượt → `409 AGENT_TOKEN_LIMIT_REACHED`.
    - Nếu bật scope `order`: bắt buộc `user.isEmailVerified === true` (`403 EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER`), bắt buộc đầy đủ `shippingReceiverName`, `shippingPhone` (regex VN), `shippingAddress`; validate `maxOrdersPerDay` (`1..AGENT_HARD_MAX_ORDERS_PER_DAY`, mặc định `3`) và `maxOrderSubtotal` (`1.000..AGENT_HARD_MAX_ORDER_SUBTOTAL`, mặc định `2.000.000`). Nếu không bật `order` mà gửi các trường hạn mức/địa chỉ/`allowUsePoints=true` → `400 VALIDATION_ERROR`.
    - Sinh raw token dạng `ps_pat_<random>`, lưu `token_prefix` và `SHA-256` vào `token_hash` (`select: false`). Trả raw token **duy nhất 1 lần** trong response `201`.
  - `GET /api/v1/agent-tokens` (`200 OK`): danh sách token của user (chỉ trả `id`, `name`, `tokenPrefix`, `scopes`, hạn mức, địa chỉ, `expiresAt`, `lastUsedAt`, `revokedAt`, `createdAt`; không trả `tokenHash`).
  - `DELETE /api/v1/agent-tokens/:id` (`200 OK`): thu hồi tức thì (`revoked_at = NOW()`, idempotent nếu đã thu hồi; token của user khác → `404 NOT_FOUND`). Không hỗ trợ `PATCH` sửa token (bất biến).
  - `GET /api/v1/agent-tokens/audit-logs` (`200 OK`, có phân trang): xem lịch sử thao tác đột biến và lỗi `401`/`403`/`429` của các Agent PAT thuộc user, hỗ trợ lọc tùy chọn `?tokenId=`, sắp xếp `createdAt DESC`.
- **Quy tắc liên quan:** `BR-029`, `BR-030`, `BR-036`, `NFR-016`, `NFR-018`.

#### `FR-030` — Dual Auth (JWT | PAT), Mặc định chặn (Default-Deny), Rate Limit theo Token & Audit Interceptor
- **User Story:** `US-20` | **Phase:** `P4` | **Actor:** System (Global Guards & Interceptor)
- **Hành vi:**
  - `DualAuthGuard` thay thế vị trí toàn cục của `JwtAuthGuard`:
    - Route gắn `@Public()` → cho qua (nếu có Bearer token hợp lệ không cần bắt buộc).
    - Nếu `Bearer` bắt đầu bằng `ps_pat_`: hash `SHA-256` tra `agent_tokens`, kiểm tra tồn tại, `revoked_at IS NULL`, `expires_at > NOW()`, và chủ sở hữu có `role === 'CUSTOMER'` (sai/hết hạn/thu hồi → `401 INVALID_AGENT_TOKEN`; `ADMIN` → `403 FORBIDDEN`). Cập nhật `last_used_at` (không làm chậm request chính) và gắn `authContext = { type: 'PAT', token }`.
    - Ngược lại: xác thực JWT stateless như `FR-003` (`authContext = { type: 'JWT' }`).
  - `AgentScopeGuard` (Default-Deny): khi `authContext.type === 'PAT'`, bắt buộc route phải có metadata `@AgentScope(...)` **và** `token.scopes` chứa scope yêu cầu; nếu thiếu metadata hoặc thiếu scope → `403 AGENT_SCOPE_DENIED`. Khi `authContext.type === 'JWT'` → cho qua để `RolesGuard` xử lý.
  - `AgentRateLimitGuard`: khi `authContext.type === 'PAT'`, áp dụng ngưỡng `AGENT_TOKEN_RATE_LIMIT_PER_MINUTE` (mặc định `60 req/phút/tokenId`), vượt trả `429 TOO_MANY_REQUESTS`.
  - `AgentAuditInterceptor`: chỉ ghi `agent_audit_logs` (bọc `try/catch` fail-safe) khi request mang PAT (xác định được `user_id`) thuộc một trong 2 nhóm: (1) method đột biến `POST`/`PATCH`/`DELETE`, hoặc (2) kết quả trả lỗi `401`/`403`/`429`. Đọc và chuẩn hóa header tùy chọn `X-MCP-Tool` để lưu vào cột `mcp_tool`.
- **Quy tắc liên quan:** `BR-031`, `NFR-016`, `NFR-018`, `ADR-015`.

#### `FR-031` — Quản lý Kế hoạch mua sắm (`Shopping Plans`) & Xem trước báo giá Handoff
- **User Story:** `US-21` | **Phase:** `P4` | **Actor:** `CUSTOMER` (JWT hoặc PAT đúng scope)
- **Endpoints:**
  - `POST /api/v1/shopping-plans` (`201 Created`, `@AgentScope('plan')`): tạo plan `DRAFT` với `{ title, spaceProfile?, budgetVnd?, notes?, items: [{ productId, quantity, rationale?, warnings? }] }` (`1–20` dòng, `quantity` `1–99`, trùng `productId` → `400 DUPLICATE_PLAN_ITEM`, sản phẩm không khả dụng → `400 PRODUCT_NOT_AVAILABLE`).
  - `GET /api/v1/shopping-plans` (`200 OK`, phân trang, `@AgentScope('read')`): danh sách plan của user, hỗ trợ lọc `?status=DRAFT|CONVERTED|ARCHIVED`, sắp xếp `updatedAt DESC`.
  - `GET /api/v1/shopping-plans/:id` (`200 OK`, `@AgentScope('read')`): chi tiết plan kèm `items` (thông tin sản phẩm hiện tại, `rationale`, `warnings`, `convertedOrderId`). Truy cập plan của user khác → `404 NOT_FOUND`.
  - `PATCH /api/v1/shopping-plans/:id` (`200 OK`, `@AgentScope('plan')`): cập nhật `title`, `spaceProfile`, `budgetVnd`, `notes`, và/hoặc thay thế toàn bộ `items`. Chỉ cho sửa khi `status === 'DRAFT'` (khác → `409 SHOPPING_PLAN_NOT_DRAFT`).
  - `PATCH /api/v1/shopping-plans/:id/archive` (`200 OK`, `@AgentScope('plan')`): chuyển `DRAFT -> ARCHIVED`; gọi lặp khi đã `ARCHIVED` trả `200` (idempotent); đang `CONVERTED` → `409 SHOPPING_PLAN_NOT_DRAFT`.
  - `GET /api/v1/shopping-plans/:id/checkout-preview` (`200 OK`, `@AgentScope('read')`): đọc giá & tồn kho hiện tại (**không khóa kho**), gọi pure service `OrderPricingService` tính live `subtotal`, `shippingFee`, `maxUsedPoints`, `discountAmount`, `totalAmount`, `earnedPoints` (hỗ trợ tùy chọn `?usedPoints=`), đánh giá từng dòng (`OK` | `INSUFFICIENT_STOCK` | `NOT_AVAILABLE`), so sánh với `budgetVnd` (nếu có), và trả `handoffUrl = "${FRONTEND_BASE_URL}/agent/checkout/${id}"`.
- **Quy tắc liên quan:** `BR-001`..`BR-007`, `BR-032`, `BR-036`, `ADR-018`.

#### `FR-032` — Liên kết `shoppingPlanId` trên `POST /orders` & Đặt/Hủy đơn COD trực tiếp qua Agent
- **User Story:** `US-21`, `US-24` | **Phase:** `P4` | **Actor:** `CUSTOMER` (JWT hoặc PAT scope `order`)
- **Mở rộng `POST /api/v1/orders` (`@AgentScope('order')`):**
  - Thêm trường tùy chọn `shoppingPlanId?: UUID`.
  - **Luồng Web (JWT):** `items`, `receiverName`, `phone`, `address` bắt buộc như `FR-016`. Nếu gửi kèm `shoppingPlanId`, hệ thống kiểm tra plan thuộc user (`404`) và đang `DRAFT` (`409 SHOPPING_PLAN_NOT_DRAFT`), **không** bắt buộc `items` giỏ hàng khớp plan; trong cùng transaction tạo đơn thành công, chuyển plan sang `CONVERTED` và lưu `converted_order_id = order.id`.
  - **Luồng Agent (PAT scope `order`):**
    - Bắt buộc `paymentMethod === 'COD'` (`VNPAY` → `403 AGENT_PAYMENT_METHOD_NOT_ALLOWED`).
    - Bắt buộc gửi `shoppingPlanId` và **không** được gửi `items`, `receiverName`, `phone`, `address` (`400 VALIDATION_ERROR`); server tự nạp nguyên `items` từ `shopping_plan_items` và thông tin nhận hàng cố định từ `agent_tokens`.
    - Nếu `usedPoints > 0` khi `token.allowUsePoints === false` → `403 AGENT_POINTS_NOT_ALLOWED`.
    - Trong cùng transaction, khóa theo thứ tự **`agent_tokens` (`FOR UPDATE`) → `users` (`FOR UPDATE`) → `shopping_plans` (`FOR UPDATE`) → `products` (`productId ASC`)**:
      - Đếm số đơn do `token.id` tạo trong ngày lịch `GMT+7` hiện tại (mọi trạng thái); nếu `>= token.maxOrdersPerDay` → `429 AGENT_DAILY_ORDER_LIMIT_EXCEEDED`.
      - Tính giá qua `OrderPricingService`; nếu `subtotal > token.maxOrderSubtotal` → `403 AGENT_ORDER_AMOUNT_EXCEEDED`.
      - Trừ kho/điểm nguyên tử, lưu đơn với `created_by_agent_token_id = token.id`, chuyển `shopping_plans` sang `CONVERTED` (`converted_order_id = order.id`).
- **Mở rộng `PATCH /api/v1/orders/:id/cancel` (`@AgentScope('order')`):**
  - Luồng Web (JWT): giữ nguyên `FR-018`.
  - Luồng Agent (PAT scope `order`): đơn không thuộc user → `404 NOT_FOUND`; đơn thuộc user nhưng `order.created_by_agent_token_id !== currentToken.id` → `403 AGENT_ORDER_CANCEL_FORBIDDEN`; thỏa sở hữu token thì áp dụng tiếp điều kiện `PENDING & UNPAID` như `FR-018`.
- **Quy tắc liên quan:** `BR-032`, `BR-033`, `NFR-017`, `ADR-018`, `ADR-019`.

#### `FR-033` — Thông báo In-App khi Agent đặt đơn (`AGENT_ORDER_PLACED`)
- **User Story:** `US-24` | **Phase:** `P4` | **Actor:** System (`@nestjs/event-emitter`) & `CUSTOMER`
- **Hành vi:**
  - Mở rộng `NotificationType` thêm giá trị `AGENT_ORDER_PLACED` (qua migration riêng `AddAgentOrderPlacedNotificationEnum`).
  - Khi `POST /api/v1/orders` tạo đơn thành công bởi Agent PAT, **sau khi transaction commit**, phát sự kiện nội bộ `order.placed_by_agent` với `{ orderId, userId, tokenId, tokenName, totalAmount }`.
  - Listener trong `NotificationsModule` (bọc `try/catch` fail-safe) tạo bản ghi `notifications` (`type = 'AGENT_ORDER_PLACED'`, `metadata = { orderId, tokenId, tokenName, totalAmount }`) để user xem qua `GET /api/v1/notifications` và hủy đơn kịp thời nếu ngoài ý muốn.
- **Quy tắc liên quan:** `BR-034`, `NFR-013`, `ADR-010`, `ADR-019`.

#### `FR-034` — Quản lý Lịch chăm sóc cây (`Care Plans` — Pull-based)
- **User Story:** `US-23` | **Phase:** `P4` | **Actor:** `CUSTOMER` (JWT hoặc PAT đúng scope)
- **Endpoints:**
  - `POST /api/v1/care-plans` (`201 Created`, `@AgentScope('plan')`): truyền **đúng 1 trong 2** nguồn: `orderItemId` (thuộc đơn `DELIVERED` của user; không thuộc user → `404 ORDER_ITEM_NOT_FOUND`; chưa `DELIVERED` → `409 ORDER_NOT_DELIVERED`) **HOẶC** `productId` (bất kỳ sản phẩm nào tồn tại trong catalog kể cả `is_active = false`; không tồn tại → `404 NOT_FOUND`). Sản phẩm gốc bắt buộc có `productType === 'PLANT'` (khác → `400 CARE_PLAN_PLANT_ONLY`). Copy snapshot `wateringIntervalDays`, `careTips`, `lightNote` (mặc định từ `lightRequirement`), `nickname` (mặc định tên cây), `lastWateredAt?` (mặc định `NOW()`).
  - `GET /api/v1/care-plans` (`200 OK`, phân trang, `@AgentScope('read')`): danh sách cây của user (mặc định `isActive = true`, hỗ trợ `?isActive=` bằng `@TransformBoolean()`), mỗi item kèm trường tính toán từ pure service `CareScheduleService`: `nextWateringDate` (`YYYY-MM-DD` `GMT+7`), `isDue`, `overdueDays`.
  - `GET /api/v1/care-plans/due` (`200 OK`, phân trang, `@AgentScope('read')`): lọc các cây đang `isActive = true` có `isDue === true` tính tới ngày hôm nay theo `Asia/Ho_Chi_Minh` (`GMT+7`), sắp xếp `overdueDays DESC, createdAt ASC`.
  - `GET /api/v1/care-plans/:id` (`200 OK`, `@AgentScope('read')`): chi tiết cây kèm danh sách `care_logs` gần nhất (`performedAt DESC`). Truy cập của user khác → `404 NOT_FOUND`.
  - `PATCH /api/v1/care-plans/:id` (`200 OK`, `@AgentScope('plan')`): sửa `nickname`, `wateringIntervalDays` (`1–30`), `lightNote`, `careTips`, `isActive`.
  - `DELETE /api/v1/care-plans/:id` (`200 OK`, `@AgentScope('plan')`): xóa bản ghi chăm sóc (cascade `care_logs`).
  - `POST /api/v1/care-plans/:id/logs` (`201 Created`, `@AgentScope('plan')`): ghi nhật ký `{ actionType (WATER|FERTILIZE|PRUNE|MIST|NOTE), note?, performedAt? }`. Chỉ `actionType === 'WATER'` mới cập nhật `care_plans.last_watered_at` (khi `last_watered_at IS NULL` hoặc `performedAt > last_watered_at`) trong cùng transaction.
- **Quy tắc liên quan:** `BR-035`, `BR-036`, `NFR-019`, `ADR-016`.

#### `FR-035` — Tài liệu khám phá cho Agent (`GET /llms.txt`)
- **User Story:** `US-22` | **Phase:** `P4` | **Actor:** Public (AI Agents & Developers)
- **Endpoint:** `GET /llms.txt` *(bypass `/api/v1` và `TransformResponseInterceptor`, trả `200 OK` với `Content-Type: text/plain; charset=utf-8`)*
- **Hành vi:** Phục vụ trực tiếp từ `plantshop-api` (để luôn sẵn sàng trong Docker), công bố ngắn gọn năng lực PlantShop, địa chỉ MCP Streamable HTTP (`MCP_PUBLIC_URL`), đường dẫn tạo Agent Token (`${FRONTEND_BASE_URL}/agent-hub`), 3 scopes (`read`, `plan`, `order`), quy tắc an toàn (VNPay qua Web Handoff, COD opt-in) và link Swagger `/docs`, `/docs-json`.
- **Quy tắc liên quan:** `ADR-017`.

#### `FR-036` — Standalone MCP Server (`mcp-server/`)
- **User Story:** `US-22` | **Phase:** `P4` | **Actor:** External AI Agents (Guest hoặc Customer PAT)
- **Endpoints (`mcp-server/`):**
  - `POST /mcp`, `GET /mcp`, `DELETE /mcp`: Streamable HTTP transport theo chuẩn `@modelcontextprotocol/sdk`.
  - `GET /health`: healthcheck container Docker.
- **Hành vi:**
  - Chạy trong thư mục `mcp-server/` độc lập (package/tsconfig/eslint/jest/Dockerfile riêng), sinh TypeScript types từ `/docs-json` bằng `openapi-typescript`.
  - **Guest mode (không có `Authorization`):** cho phép gọi nhóm tool catalog công khai (`list_categories`, `search_products`, `get_product_detail`, `recommend_plants`), áp giới hạn tần suất theo IP tại `mcp-server/`. Gọi tool cần đăng nhập sẽ trả thông báo lỗi hướng dẫn tạo PAT tại `${FRONTEND_BASE_URL}/agent-hub`.
  - **Customer mode (`Authorization: Bearer ps_pat_...`):** chuyển tiếp Bearer token kèm header `X-MCP-Tool: <tool_name>` sang `plantshop-api`; dịch mã lỗi REST (`AppException`) thành hướng dẫn rõ ràng cho LLM.
  - Cung cấp đầy đủ **MCP Tools** (Catalog, Shopping Plans & Preview, Orders/Wishlist/Notifications, Care Plans, Direct COD Order/Cancel), **MCP Resources** (`plantshop://categories`, `plantshop://me/summary`, `plantshop://plans/{planId}`, `plantshop://care/due`) và **MCP Prompts** (`plan-green-space`, `track-orders-and-restock`, `daily-plant-care-briefing`).
- **Quy tắc liên quan:** `NFR-016`, `NFR-020`, `NFR-021`, `ADR-017`.

---

## 4. Ma trận truy vết (Traceability Matrix)

| User Story | Priority | Phase | Functional Req | Endpoints chính | Business Rules / NFR liên quan |
| :--- | :---: | :---: | :--- | :--- | :--- |
| System | M | P1 | `FR-001` | `GET /health` | `NFR-015` |
| `US-01` | M | P1 | `FR-002` | `POST /auth/register` | `BR-025`, `NFR-002`, `NFR-003` |
| `US-02` | M | P1 | `FR-003`..`FR-006` | `POST /auth/login\|refresh\|logout`, `GET /users/me` | `BR-025`, `BR-026`, `NFR-002`, `NFR-004`, `NFR-005`, `NFR-006` |
| `US-03` | M | P1 | `FR-009`, `FR-012` | `GET /categories`, `GET /products` | `BR-001`, `NFR-003`, `NFR-011` |
| `US-04` | M | P1 | `FR-013` | `GET /products/:id` | `BR-001`, `BR-011` |
| `US-05` | M | P1 | `FR-016` | `POST /orders` | `BR-002`..`BR-007`, `BR-020`, `BR-022`, `NFR-008`, `NFR-014` |
| `US-06` | M | P1 | `FR-017`, `FR-018` | `GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/cancel` | `BR-017`, `BR-021`, `BR-022`, `NFR-004`, `NFR-013` |
| `US-07` | S | P2 | `FR-016`, `FR-020`..`FR-023` | `POST /orders`, `PATCH /admin/orders/:id/confirm-refund`, `GET /payments/vnpay-ipn\|return` | `BR-018`, `BR-019`, `BR-022`..`BR-024`, `NFR-012`, `NFR-013`, `NFR-014` |
| `US-08` | C | P3 | `FR-007` | `POST /auth/google` | `BR-027` |
| `US-09` | C | P3 | `FR-008` | `POST /auth/verify-email/request`, `GET /auth/verify-email` | `BR-028`, `NFR-013` |
| `US-10` | M | P1 | `FR-014` | `POST /products/recommend` | `BR-001`, `BR-010`, `NFR-014` |
| `US-11` | S | P2 | `FR-027`, `FR-028` | `GET\|POST\|DELETE /wishlists*`, `GET /notifications`, `PATCH /notifications/:id/read` | `BR-001`, `BR-015`..`BR-017`, `NFR-013` |
| `US-12` | M | P1 | `FR-013` | `GET /products/:id` | `BR-001`, `BR-011` |
| `US-13` | S | P2 | `FR-024`, `FR-025` | `GET /products/:id/reviews`, `POST /reviews` | `BR-012`..`BR-014`, `NFR-010` |
| `US-14` | C | P3 | `FR-006`, `FR-016`, `FR-018`, `FR-019` | `GET /users/me`, `POST /orders`, `PATCH /orders/:id/cancel`, `PATCH /admin/orders/:id/status` | `BR-004`..`BR-007`, `BR-022`, `NFR-014` |
| `US-15` | M | P1 | `FR-011` | `POST /uploads/products` | `NFR-007` |
| `US-16` | M | P1 | `FR-015` | `GET\|POST\|PATCH /admin/products*`, `PATCH /admin/products/:id/stock` | `BR-009`, `BR-016`, `NFR-007`, `NFR-009`, `NFR-011` |
| `US-17` | M | P1 | `FR-019`, `FR-020` | `GET /admin/orders*`, `PATCH /admin/orders/:id/status`, `PATCH /admin/orders/:id/confirm-refund` | `BR-020`..`BR-022`, `NFR-013`, `NFR-014` |
| `US-18` | S | P2 | `FR-026` | `GET /admin/reviews`, `PATCH /admin/reviews/:id/status` | `BR-013`, `NFR-010`, `NFR-013` |
| `US-19` | M | P1 | `FR-009`, `FR-010` | `GET /categories`, `GET\|POST\|PATCH\|DELETE /admin/categories*` | `BR-001`, `BR-008` |
| `US-20` | P4 | P4 | `FR-029`, `FR-030` | `POST\|GET\|DELETE /agent-tokens*`, `GET /agent-tokens/audit-logs` | `BR-029`..`BR-031`, `BR-036`, `NFR-016`, `NFR-018` |
| `US-21` | P4 | P4 | `FR-031`, `FR-032` | `POST\|GET\|PATCH /shopping-plans*`, `GET /shopping-plans/:id/checkout-preview`, `POST /orders` | `BR-001`..`BR-007`, `BR-032`, `BR-036`, `NFR-017` |
| `US-22` | P4 | P4 | `FR-035`, `FR-036` | `GET /llms.txt`, `mcp-server/` (`POST\|GET\|DELETE /mcp`, `GET /health`) | `NFR-016`, `NFR-020`, `NFR-021` |
| `US-23` | P4 | P4 | `FR-034` | `POST\|GET\|PATCH\|DELETE /care-plans*`, `GET /care-plans/due`, `POST /care-plans/:id/logs` | `BR-035`, `BR-036`, `NFR-019` |
| `US-24` | P4 | P4 | `FR-032`, `FR-033` | `POST /orders`, `PATCH /orders/:id/cancel`, `GET /notifications` (`AGENT_ORDER_PLACED`) | `BR-030`, `BR-033`, `BR-034`, `NFR-017`, `NFR-019` |
