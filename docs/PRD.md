# Product Requirements Document (PRD) — E-Commerce Cây Cảnh (PlantShop API)

## 1. Tổng quan sản phẩm & Phạm vi

### 1.1. Bài toán & Mục tiêu

Xây dựng hệ thống Backend RESTful API cho nền tảng thương mại điện tử cây cảnh. Thay vì dừng ở một ứng dụng CRUD thuần túy, hệ thống tập trung nâng cao trải nghiệm mua hàng và thuật toán gợi ý cây theo không gian sống và gợi ý phụ kiện (chậu, đất) đi kèm.

### 1.2. Tech Stack & Môi trường

- **Framework:** NestJS (TypeScript)
- **ORM & Database:** TypeORM + PostgreSQL
- **File Upload:** Multer (lưu trên Docker Volume, phục vụ qua Static Route)
- **Tài liệu & Đóng gói:** Swagger (OpenAPI 3.0) + Docker Compose
- **Timezone:** Mọi cột thời gian lưu kiểu `timestamptz` (UTC). `Asia/Ho_Chi_Minh` (`GMT+7`) chỉ dùng khi format tham số gửi VNPay và khi hiển thị.

### 1.3. Phạm vi dự án

- **In-Scope:** Xác thực & phân quyền JWT (Refresh Token Rotation), quản lý danh mục/sản phẩm/ảnh, tìm kiếm & lọc đa tiêu chí, thuật toán gợi ý cây (`US-10`) & phụ kiện (`US-12`), đặt hàng & quản lý vòng đời đơn hàng (COD + VNPay), wishlist thông báo có hàng (`US-11`), đánh giá sản phẩm (`US-13`, `US-18`), tích/tiêu điểm thưởng (`US-14`).
- **Stretch goal (làm nếu còn thời gian):** Google OAuth 2.0 (`US-08`), xác thực email (`US-09`).
- **Out-of-Scope (V1):**
  - Chat hỗ trợ trực tiếp trong hệ thống (khách hàng liên hệ Admin qua Zalo/Email ngoài hệ thống).
  - Khách tự hủy đơn sau khi Admin đã xác nhận; đổi/trả hàng sau khi đơn đã `DELIVERED`.
  - Hoàn tiền tự động qua API VNPay (Admin hoàn tiền thủ công ngoài hệ thống và xác nhận lại trên API).
  - Danh mục đa cấp (category cha–con).
  - Thanh toán lại hoặc lấy lại `paymentUrl` cho một đơn VNPay. `paymentUrl` chỉ trả **một lần** trong response `POST /api/v1/orders`; nếu mất link, khách hủy đơn và đặt đơn mới.
  - Sửa/xóa review của khách; dọn file ảnh mồ côi trên volume.
  - Quên mật khẩu / đổi mật khẩu; sửa thông tin hồ sơ cá nhân (`PATCH /users/me`); dashboard / báo cáo thống kê cho Admin.

---

## 2. Phân kỳ triển khai (Phases)

Để đảm bảo hoàn thành 100% tiêu chí chấm điểm bắt buộc (Swagger, Unit Test $\ge 70\%$, Docker Compose, README) trước khi mở rộng tính năng, dự án chia thành 3 giai đoạn:

| Giai đoạn                              | Phạm vi User Stories                                                                                                   | Mục tiêu bàn giao                                                                                                                                                                                                                                                                                                                  |
| :------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 1 (Core MVP)**                 | Toàn bộ nhóm **M** (`US-01` → `US-06`, `US-10`, `US-12`, `US-15` → `US-17`, `US-19`)                                   | Hoàn thiện lõi thương mại điện tử với luồng thanh toán **COD** (chưa áp điểm). Migration P1 tạo **toàn bộ cột** của các bảng P1, kể cả cột dùng cho P2–P3 (nullable hoặc có default: `payment_method = 'COD'`, `used_points = 0`, `discount_amount = 0`...). Đạt chuẩn Swagger, Docker Compose, Seed Data và Unit Test $\ge 70\%$. |
| **Phase 2 (Trải nghiệm & Thanh toán)** | Nhóm **S** theo thứ tự: `US-13`, `US-18` (Review) → `US-11` (Wishlist & Notification) → `US-07` (VNPay Sandbox + Cron) | Hoàn thiện đánh giá, thông báo nhập hàng bằng sự kiện nội bộ và thanh toán VNPay (kèm IPN idempotent). Các bảng P2 (`reviews`, `wishlists`, `notifications`) tạo bằng migration riêng.                                                                                                                                             |
| **Phase 3 (Mở rộng)**                  | Nhóm **C**: `US-14` (Green Points) → `US-08` (Google OAuth 2.0) → `US-09` (Email Verification với Mailpit)             | Bổ sung cơ chế giữ chân khách hàng và xác thực nâng cao nếu còn thời gian.                                                                                                                                                                                                                                                         |

### 2.1. Timeline & Mốc bàn giao (04/12/2026 – 31/12/2026)

| Tuần   | Thời gian         | Phạm vi thực hiện chính                                                                                                                                                                  | Mốc bàn giao                                                                 |
| :----- | :---------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------- |
| Tuần 1 | 04/12 – 10/12     | Setup NestJS, Docker Compose, Migration P1 (7 bảng), Swagger `/docs`, `/health`, Auth (`US-01`, `US-02` + rate limit + cron dọn token), Categories (`US-19`), Upload (`US-15`).          | Chạy hoàn chỉnh khung hạ tầng + Auth + Catalog cơ bản.                       |
| Tuần 2 | 11/12 – 17/12     | Products CRUD/Restock (`US-16`), Tìm kiếm/lọc (`US-03`, `US-04`), Gợi ý (`US-10`, `US-12`), Orders COD (`US-05`, `US-06`, `US-17`), Seed Data, Unit Test $\ge 70\%$ + Integration P1.    | **M1 (17/12):** Hoàn thành 100% **Phase 1 (Core MVP)**.                      |
| Tuần 3 | 18/12 – 24/12     | Migration P2, **Review (`US-13`, `US-18`)** → Wishlist & Notification (`US-11`) → VNPay Sandbox + IPN + Cron + CLI `vnpay:mock-ipn` (`US-07`) + Integration Test IPN.                    | **M2 (24/12):** Hoàn thành **Phase 2 (Trải nghiệm & Thanh toán)**.           |
| Tuần 4 | 25/12 – 31/12     | Green Points (`US-14`), Google OAuth (`US-08`), Email Verification + Mailpit (`US-09`), regression test, rà coverage $\ge 70\%$, `README.md`, fresh Docker build.                        | **M3 (31/12):** Hoàn thành **Phase 3** & đóng gói bàn giao cuối cùng.        |

> **Quy tắc ưu tiên khi thiếu thời gian:** Ưu tiên tuyệt đối hoàn thiện **100% Phase 1 + Review (`US-13`, `US-18`)** kèm đầy đủ Swagger, Test $\ge 70\%$ và Docker Compose; phần **VNPay (`US-07`)**, Wishlist (`US-11`) và Phase 3 được xếp làm phần mở rộng / điểm cộng.

---

## 3. Vai trò & Ma trận phân quyền

Hệ thống sử dụng phân quyền theo vai trò đơn giản (`@Roles()` + `RolesGuard`). Có đúng **2 Role** trong cơ sở dữ liệu là `CUSTOMER` và `ADMIN`; `Guest` là trạng thái chưa đăng nhập (không phải role). Tài khoản `ADMIN` chỉ được tạo qua seed, không có API tạo Admin.

| Tài nguyên / Nhóm chức năng                                                         | Guest | CUSTOMER |     ADMIN     |
| :---------------------------------------------------------------------------------- | :---: | :------: | :-----------: |
| Đăng ký, Đăng nhập, Refresh Token, Đăng xuất                                        |  Có   |    Có    |      Có       |
| Xem hồ sơ của chính mình (`GET /users/me`)                                          | Không |    Có    |      Có       |
| Xem Danh mục, Sản phẩm khả dụng, Gợi ý cây (`US-10`), Review `VISIBLE`              |  Có   |    Có    |      Có       |
| Tạo đơn, Xem/Hủy đơn của chính mình, Wishlist, Thông báo, Tạo Review                | Không |    Có    | Không (`403`) |
| Upload ảnh, CRUD Danh mục/Sản phẩm, Nhập kho, Xem/Duyệt/Hủy mọi đơn, Ẩn/Hiện Review | Không |  Không   |      Có       |

> Admin muốn mua hàng phải dùng một tài khoản `CUSTOMER` riêng.

---

## 4. Danh sách User Stories

**Định nghĩa dùng chung — "Sản phẩm khả dụng":** `product.is_active = true` **và** `category.is_active = true`. Mọi luồng phía khách (danh sách, chi tiết, gợi ý, phụ kiện, wishlist, đặt hàng) chỉ làm việc với sản phẩm khả dụng.

### 4.1. Nhóm Khách hàng (Guest / Customer)

| ID        | Vai trò         | User Story                                                                                    | Tiêu chí chấp nhận (Acceptance Criteria)                                                                                                                                                                                                                                                                                                                                                                                                                                         | Priority |
| :-------- | :-------------- | :-------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------: |
| **US-01** | Guest           | Đăng ký tài khoản bằng email và mật khẩu để đặt mua cây.                                      | Email chuẩn hóa `trim` + chữ thường và không trùng lặp (`409` nếu tồn tại); mật khẩu 8–72 ký tự, hash bằng `bcrypt`; `fullName` bắt buộc (2–100 ký tự). Trả về thông tin user cơ bản, **không** trả token (khách đăng nhập sau), tuyệt đối không lộ `passwordHash`.                                                                                                                                                                                                    |    M     |
| **US-02** | Customer, Admin | Đăng nhập, làm mới phiên và đăng xuất an toàn.                                                | Login chuẩn hóa email `trim` + chữ thường (tài khoản OAuth có `passwordHash = null` → `401 INVALID_CREDENTIALS`); `login` và `register` áp rate limit theo IP (mục 8). Trả về cặp `accessToken` (15 phút, JWT stateless chứa `{ sub, email, role }`, `JwtAuthGuard` không query DB mỗi request) + `refreshToken` (1 ngày, gửi/nhận qua body JSON). Mỗi lần refresh cấp token mới hạn 1 ngày tính từ lúc refresh. Refresh token lưu dạng `SHA-256`; hỗ trợ rotation nguyên tử trong transaction (chống 2 request song song), reuse detection và cron dọn token cũ (mục 8). Logout nhận `refreshToken` trong body và xóa bản ghi token đó (idempotent, không tồn tại vẫn trả `200`). Access token cũ vẫn dùng được tới khi hết hạn (tối đa 15 phút) — chấp nhận được với JWT stateless. |    M     |
| **US-03** | Guest           | Tìm kiếm và lọc danh sách sản phẩm theo nhiều tiêu chí.                                       | Query: `q`, `categoryId`, `productType`, `minPrice`, `maxPrice`, `lightRequirement`, `careLevel`, `isPetFriendly`, `sort` (`newest` mặc định, `price_asc`, `price_desc`, `rating_desc`), `page`, `limit`. `q` tìm theo tên/tên khoa học, hỗ trợ tiếng Việt không dấu. Lọc theo thuộc tính chăm sóc (`lightRequirement`, `careLevel`, `isPetFriendly`) thì chỉ trả `PLANT`. `minPrice > maxPrice` → `400`. Chỉ trả sản phẩm khả dụng; mỗi item có `thumbnailUrl` (ảnh có `sort_order` nhỏ nhất). |    M     |
| **US-04** | Guest           | Xem chi tiết một sản phẩm kèm hướng dẫn chăm sóc và tồn kho.                                  | Trả về đầy đủ mô tả, thông số chăm sóc (nếu là `PLANT`), danh sách ảnh, giá bán, `stock`, `avgRating`, `ratingCount`. Trả `404` nếu sản phẩm không khả dụng (Admin xem qua `GET /admin/products/:id`). Danh sách review tách sang endpoint phân trang riêng.                                                                                                                                                                                                                     |    M     |
| **US-05** | Customer        | Tạo đơn hàng gồm nhiều sản phẩm cùng lúc, kèm thông tin người nhận và phương thức thanh toán. | Body: `items[{ productId, quantity }]` (1–20 dòng, `quantity` 1–99, trùng `productId` → `400 DUPLICATE_ORDER_ITEM`), `receiverName`, `phone` (regex số di động VN `^(0\|\+84)(3\|5\|7\|8\|9)\d{8}$`), `address`, `paymentMethod` (P2, mặc định `COD`), `usedPoints` (P3, mặc định `0`). Kiểm tra đủ tồn kho cho toàn bộ item, trừ kho nguyên tử kèm snapshot giá/tên, tính đúng `subtotal`, phí ship, `totalAmount` và lưu đơn trong 1 transaction.                      |    M     |
| **US-06** | Customer        | Xem lịch sử đơn hàng cá nhân và hủy đơn chưa xác nhận.                                        | Chỉ xem được đơn của chính mình (trả `404` nếu truy cập đơn người khác), có phân trang, hỗ trợ lọc tùy chọn `?orderStatus=`, sắp xếp `createdAt DESC`. `GET /orders/:id` trả thêm cờ `isReviewed` trên từng item ở Phase 2. Chỉ hủy được khi `PENDING` & `UNPAID`: chuyển `CANCELLED`, hoàn tồn kho (kèm hoàn `usedPoints` ở Phase 3). Đơn VNPay đã `PAID` khách không tự hủy được (`409`), phải liên hệ Admin.                                                         |    M     |
| **US-07** | Customer        | Thanh toán đơn hàng trực tuyến qua VNPay.                                                     | `POST /orders` với `paymentMethod = 'VNPAY'` sinh `vnp_TxnRef` = `order.id` bỏ dấu gạch nối (32 ký tự hex), trả `paymentUrl` ký HMAC-SHA512 (`vnp_CreateDate`/`vnp_ExpireDate` theo `GMT+7`, `vnp_ExpireDate = paymentExpiresAt`). IPN chỉ tính thành công khi `vnp_ResponseCode === '00' && vnp_TransactionStatus === '00'`, xử lý idempotent theo bảng `RspCode` (mục 5.5), đối chiếu chữ ký & số tiền, tự động hủy và hoàn kho khi thất bại hoặc quá hạn. |    S     |
| **US-08** | Guest           | Đăng nhập bằng tài khoản Google (OAuth 2.0).                                                  | Client gửi `POST /auth/google { idToken }`; backend verify `idToken` (`email_verified = false` → `401 GOOGLE_EMAIL_NOT_VERIFIED`) và trả cặp token như US-02. Tìm user theo `google_id = sub` trước (khớp → đăng nhập luôn); nếu chưa có thì xử lý theo email trong 1 transaction: (1) email chưa tồn tại → tạo user mới (`passwordHash = null`, `googleId = sub`, `isEmailVerified = true`); (2) email đã tồn tại & `isEmailVerified = false` → chống chiếm tài khoản (pre-hijacking) bằng cách xóa `passwordHash = null`, xóa `emailVerifyTokenHash`/`emailVerifyExpiresAt`, thu hồi toàn bộ `refresh_tokens` cũ của user đó, rồi gán `googleId = sub` và `isEmailVerified = true`; (3) email đã tồn tại & `isEmailVerified = true` → giữ nguyên `passwordHash`, liên kết `googleId = sub` (nếu đã gắn `googleId` khác → `409 GOOGLE_ACCOUNT_CONFLICT`). |    C     |
| **US-09** | Customer        | Xác thực email tài khoản.                                                                     | `POST /auth/verify-email/request` gửi link (Mailpit trên local Docker); `GET /auth/verify-email?token=` đặt `isEmailVerified = true` (đã xác thực rồi vẫn trả `200`, idempotent; token sai hoặc hết hạn → `400 INVALID_VERIFY_TOKEN`). Token hạn 24h, lưu dạng hash trên bảng `users`. Chưa xác thực email **không** bị chặn đặt hàng.                                                                                                                               |    C     |
| **US-10** | Guest, Customer | Nhập điều kiện không gian sống để nhận danh sách cây gợi ý phù hợp.                           | Gọi `POST /products/recommend` với `{ lightRequirement, hasPets, wateringIntervalDays (1–30) }`; lọc cứng theo mục 5.2; trả **tối đa 10** cây có `matchScore > 0`, mỗi cây kèm `matchScore`, `reasons`, `warnings`.                                                                                                                                                                                                                                                              |    M     |
| **US-11** | Customer        | Lưu sản phẩm vào wishlist và nhận thông báo khi có hàng trở lại.                              | Thêm/xóa sản phẩm khả dụng vào wishlist (thêm trùng hoặc xóa mục không tồn tại đều trả `200`, idempotent; sản phẩm không khả dụng → `400 PRODUCT_NOT_AVAILABLE`). Chỉ khi Admin nhập kho làm `stock` chuyển từ `0` sang `> 0`, hệ thống phát sự kiện tạo bản ghi trong `notifications` cho các user đã lưu (mục 5.3).                                                                                                                                      |    S     |
| **US-12** | Guest, Customer | Xem gợi ý chậu và đất trồng đi kèm khi xem chi tiết một cây.                                  | `GET /products/:id` với `PLANT` trả thêm `recommendedAccessories: { pots: [], soils: [] }` theo mục 5.2. Với sản phẩm không phải `PLANT` trả `{ pots: [], soils: [] }`.                                                                                                                                                                                                                                                                                                          |    M     |
| **US-13** | Customer        | Tạo đánh giá cho sản phẩm đã mua kèm tag tình trạng đơn hàng.                                 | Body `{ orderItemId, rating, tags?, comment? }`. Chỉ đánh giá khi đơn thuộc sở hữu của user (không thì `404 ORDER_ITEM_NOT_FOUND`) và ở trạng thái `DELIVERED` (không thì `409 ORDER_NOT_DELIVERED`); mỗi `orderItemId` chỉ được đánh giá 1 lần; quy tắc chi tiết ở mục 5.3; tự động tính lại `avgRating` và `ratingCount` an toàn concurrency.                                                                                                                                  |    S     |
| **US-14** | Customer        | Tích điểm `greenPoints` khi mua hàng và tiêu điểm để giảm giá đơn sau.                        | Theo công thức mục 5.1: được 1 điểm cho mỗi 20.000đ thanh toán (sau giảm giá, chưa tính ship), cộng khi đơn sang `DELIVERED` (chống cộng trùng); `1 điểm = 1.000đ`, dùng tối đa 1 điểm cho mỗi 10.000đ `subtotal`. Số dư xem qua `GET /users/me`.                                                                                                                                                                                                                                |    C     |

### 4.2. Nhóm Quản trị viên (Admin)

| ID        | Vai trò | User Story                                                                      | Tiêu chí chấp nhận (Acceptance Criteria)                                                                                                                                                                                                                                                                                                                                                                                                                      | Priority |
| :-------- | :------ | :------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------: |
| **US-15** | Admin   | Upload hình ảnh sản phẩm lên hệ thống.                                          | Chỉ Admin được upload (`POST /uploads/products`, nhận 1 ảnh/request qua field `file`); kiểm tra magic bytes (JPEG/PNG/WebP), tối đa 5MB/ảnh; đổi tên bằng UUID, lưu tại `${UPLOAD_DIR}/${key}` và trả về `key` (dạng `products/<uuid>.<ext>`) + `url` (`${PUBLIC_BASE_URL}/uploads/${key}`).                                                                                                                                                                  |    M     |
| **US-16** | Admin   | Tạo mới, cập nhật thông tin, giá bán, trạng thái và nhập thêm tồn kho sản phẩm. | Validate DTO theo ma trận trường của `productType` (mục 5.2); `price` trong khoảng `1.000–50.000.000đ`. Ảnh gửi qua `imageKeys: string[]` (1–10 key, không trùng key trong cùng 1 sản phẩm, cho phép 2 sản phẩm khác nhau dùng chung key; thứ tự mảng là `sort_order`; PATCH có `imageKeys` thì thay toàn bộ). Sản phẩm mới luôn có `stock = 0`; `PATCH /admin/products/:id` không nhận trường `stock`, `productType` và không được gửi `null` để xóa trường bắt buộc của `productType` hiện tại. Không xóa cứng sản phẩm, chỉ ẩn bằng `isActive = false`. Nhập/điều chỉnh tồn kho chỉ qua `PATCH /admin/products/:id/stock` với body `{ delta }` (số nguyên khác 0). |    M     |
| **US-17** | Admin   | Xem danh sách, duyệt và cập nhật trạng thái đơn hàng của khách.                 | Danh sách lọc theo `orderStatus`, `paymentStatus`, `paymentMethod`, sắp xếp `createdAt DESC`. `PATCH /admin/orders/:id/status` với body `{ status, cancelReason? }` chuyển trạng thái đúng state machine (mục 5.4); hủy bắt buộc có `cancelReason`. Admin không set `paymentStatus` trực tiếp. Chuyển trạng thái không hợp lệ → `409 INVALID_ORDER_TRANSITION`.                                                                                               |    M     |
| **US-18** | Admin   | Xem tất cả review và ẩn/hiện các review vi phạm.                                | Xem danh sách review có lọc theo `status`, `productId`, có phân trang; chuyển trạng thái giữa `VISIBLE` và `HIDDEN` (idempotent: đổi sang đúng trạng thái hiện tại vẫn trả `200`, không cần tính lại); tự động tính lại `avgRating` và `ratingCount` của sản phẩm khi trạng thái thay đổi.                                                                                                                                                                        |    S     |
| **US-19** | Admin   | Quản lý danh mục (tạo, sửa, ẩn, xóa).                                           | `slug` tự sinh từ `name` (bỏ dấu, kebab-case) khi tạo và khi đổi tên; trùng → `409 CATEGORY_SLUG_EXISTS`. Ẩn danh mục bằng `isActive = false` (toàn bộ sản phẩm trong đó trở thành không khả dụng). Cấm xóa cứng nếu có sản phẩm tham chiếu (FK `RESTRICT` → `409 CATEGORY_IN_USE`).                                                                                                                                                                          |    M     |

---

## 5. Quy tắc nghiệp vụ & State Machine

### 5.1. Công thức tiền, phí vận chuyển & điểm thưởng

Mọi cột tiền lưu bằng kiểu số nguyên (đơn vị: VND) để tránh sai số dấu phẩy động: đơn giá sản phẩm (`products.price`, `order_items.unit_price`) dùng `integer` (trần `50.000.000đ`); các cột tổng tiền trên `orders` (`subtotal`, `shipping_fee`, `discount_amount`, `total_amount`) dùng `bigint` (chuyển sang `number` qua TypeORM column transformer để tránh tràn `int4` với đơn tối đa 20 dòng × 99 sản phẩm ≈ 99 tỷ đồng).

- **Phí vận chuyển (`shippingFee`)** — xét trên `subtotal` **trước khi trừ điểm**:
  - Nếu `subtotal >= 500000`: **`0đ`** (miễn toàn bộ, bao gồm cả phụ thu cây lớn).
  - Nếu `subtotal < 500000`: Phí cơ bản **`30.000đ`**, cộng thêm **`20.000đ`** (tối đa 1 lần/đơn) nếu đơn có ít nhất một sản phẩm thỏa mãn `productType === 'PLANT' && size === 'LARGE'` (không áp phụ thu cho chậu `POT`).
- **Điểm thưởng (`greenPoints` — Phase 3):**
  - **Tiêu điểm (`1 điểm = 1.000đ`):** Tối đa `maxUsedPoints = Math.floor(subtotal / 10000)` điểm (vượt → `400 POINTS_EXCEED_LIMIT`; không đủ số dư → `400 POINTS_NOT_ENOUGH`). `discountAmount = usedPoints * 1000`.
  - **Tổng thanh toán:** `totalAmount = subtotal - discountAmount + shippingFee`.
  - **Nhận điểm:** `earnedPoints = Math.floor((subtotal - discountAmount) / 20000)`, tính và lưu vào `orders.earned_points` lúc tạo đơn; chỉ cộng vào `users.green_points` **1 lần** khi `SHIPPING -> DELIVERED`.
  - **Hoàn điểm:** Hoàn `100%` số `usedPoints` trong mọi kịch bản hủy đơn. Không có hình thức giảm giá nào khác ngoài điểm thưởng.
  - **Ví dụ:** `subtotal = 520.000`, dùng `50` điểm → `discountAmount = 50.000`, `shippingFee = 0` (vì subtotal ≥ 500.000), `totalAmount = 470.000`, `earnedPoints = floor(470.000 / 20.000) = 23`.

### 5.2. Sản phẩm, Thuật toán gợi ý cây (`US-10`) & Phụ kiện (`US-12`)

- **Enum:**
  - `productType`: `PLANT`, `POT`, `SOIL_FERTILIZER`, `MEDICINE`.
  - `size`: `SMALL`, `MEDIUM`, `LARGE`. Với `POT`, `size` nghĩa là "chậu dành cho cây cỡ đó".
  - `lightRequirement`: `LOW_LIGHT (1)` < `MEDIUM_LIGHT (2)` < `BRIGHT_LIGHT (3)`.
  - `careLevel`: `EASY`, `MEDIUM`, `HARD`.
  - `soilType`: `STANDARD`, `WELL_DRAINING`, `MOISTURE_RETAINING`.
- **Ma trận trường theo `productType`** ("—" = không áp dụng; nếu client gửi lên thì service bỏ qua và lưu `null`). `productType` **không đổi được** sau khi tạo.

| Trường                                                                                                |  PLANT   |   POT    | SOIL_FERTILIZER | MEDICINE |
| :---------------------------------------------------------------------------------------------------- | :------: | :------: | :-------------: | :------: |
| `size`                                                                                                | Bắt buộc | Bắt buộc |        —        |    —     |
| `soilType`                                                                                            | Bắt buộc |    —     |    Bắt buộc     |    —     |
| `lightRequirement`, `wateringIntervalDays` (1–30), `careLevel`, `isPetFriendly`, `careTips: string[]` (0–20 mục) | Bắt buộc |    —     |        —        |    —     |
| `scientificName`                                                                                      | Tùy chọn |    —     |        —        |    —     |
| `toxicityNote`                                                                                        | Tùy chọn |    —     |        —        | Tùy chọn |

- **Lọc cứng `US-10`:** `productType = 'PLANT'`, sản phẩm khả dụng, `stock > 0`; nếu `hasPets === true` thì bắt buộc `isPetFriendly = true`.
- **Chấm điểm thang 100 (`US-10`):**
  - **Ánh sáng (60 điểm):** Trùng bậc = `60`; lệch 1 bậc = `30`; lệch 2 bậc = `0`.
  - **Chu kỳ tưới (40 điểm):** `|plantDays - userDays| <= 1` = `40`; lệch `2–3` ngày = `20`; lệch `> 3` ngày = `0`.
  - **Sắp xếp (Tie-break):** `matchScore DESC`, `avgRating DESC`, `createdAt DESC`. Loại cây có `matchScore = 0`, trả tối đa 10 cây.
  - **Đầu ra:** `matchScore`, `reasons: string[]` (câu cố định theo từng mức điểm, ví dụ "Phù hợp ánh sáng", "Chu kỳ tưới gần đúng"), `warnings: string[]` (cây có `isPetFriendly = false` thì thêm cảnh báo kèm nội dung `toxicityNote`, hoặc câu mặc định `"Không an toàn cho thú cưng"` nếu `toxicityNote` là `null`; chỉ xảy ra khi `hasPets = false`).
- **Gợi ý phụ kiện (`US-12`):** Khi xem chi tiết `PLANT`, `pots` = tối đa 4 `POT` cùng `size`, `soils` = tối đa 4 `SOIL_FERTILIZER` cùng `soilType` (không gợi ý `MEDICINE`); chỉ lấy sản phẩm khả dụng có `stock > 0`, sắp xếp `avgRating DESC, createdAt DESC`.

### 5.3. Quy tắc Đánh giá (`US-13`, `US-18`), Wishlist & Thông báo (`US-11`)

- **Review:**
  - Chỉ dùng 2 trạng thái `VISIBLE` và `HIDDEN`. Ràng buộc `UNIQUE(order_item_id)` (mua cùng một sản phẩm ở 2 đơn khác nhau được đánh giá 2 lần). `productId` lấy trực tiếp từ `orderItem`, không nhận từ client.
  - `rating` 1–5; `tags` 0–4 phần tử không trùng, thuộc enum `PACKAGING_SAFE`, `HEALTHY_ROOTS`, `MATCHES_PHOTO`, `FAST_DELIVERY`; `comment` tùy chọn, tối đa 1000 ký tự.
  - `avgRating` và `ratingCount` chỉ tính trên review `VISIBLE`; `avgRating` làm tròn 2 chữ số thập phân.
  - `GET /products/:id/reviews` chỉ trả review `VISIBLE` của sản phẩm khả dụng (`404` nếu không khả dụng), kèm `fullName` người đánh giá (không lộ `email`), phân trang, sắp xếp `createdAt DESC`.
- **Wishlist:** `GET /wishlists` trả cả sản phẩm đã trở nên không khả dụng, kèm cờ `isAvailable` để user tự xóa.
- **Notification:**
  - Sự kiện `product.restocked` chạy in-process qua `@nestjs/event-emitter`, chỉ phát từ endpoint nhập kho của Admin **sau khi transaction commit**, khi `oldStock === 0 && newStock > 0` (`oldStock = newStock - delta`) và sản phẩm khả dụng. Tạo thông báo `BACK_IN_STOCK` cho toàn bộ user đang giữ sản phẩm đó trong wishlist (giữ nguyên entry wishlist). Listener fail-safe: nếu lỗi chỉ log `ERROR` và **không** làm fail response nhập kho của Admin.
  - Hủy đơn làm kho tăng từ `0` **không** phát sự kiện (cố ý, để tránh thông báo nhiễu).
  - `GET /notifications` phân trang, sắp xếp `createdAt DESC`. Đánh dấu đã đọc thông báo của người khác → `404`.

### 5.4. Ma trận chuyển trạng thái Đơn hàng & Thanh toán (State Machine)

- **Enum `orderStatus`:** `PENDING`, `CONFIRMED`, `SHIPPING`, `DELIVERED`, `CANCELLED`.
- **Enum `paymentStatus`:** `UNPAID`, `PAID`, `FAILED`, `EXPIRED`, `REFUND_PENDING`, `REFUNDED`.
- **Enum `cancelledBy`:** `CUSTOMER`, `ADMIN`, `SYSTEM`. `cancelReason` bắt buộc với Admin, tùy chọn với khách; hệ thống tự ghi `PAYMENT_FAILED` hoặc `PAYMENT_EXPIRED`.
- **Hằng số VNPay:** `VNPAY_EXPIRE_MINUTES = 15`, `VNPAY_CANCEL_GRACE_MINUTES = 5`. Lưu `paymentExpiresAt = createdAt + 15 phút` (chỉ đơn VNPay, COD để `null`). Cron chạy mỗi 5 phút, hủy đơn quá `paymentExpiresAt + 5 phút` → đơn thực tế bị hủy trong khoảng **20–25 phút** sau khi tạo.
- **Giới hạn đơn chờ thanh toán:** Mỗi user có tối đa **2** đơn VNPay `PENDING/UNPAID` cùng lúc; tạo đơn thứ 3 → `409 TOO_MANY_PENDING_PAYMENTS`. Việc đếm thực hiện sau `SELECT ... FOR UPDATE` dòng `users` trong transaction tạo đơn để chặn request song song.

| Phương thức | Hành động / Tác nhân                       | Guard điều kiện (`WHERE` — Order / Payment)             | Trạng thái đích (Order / Payment) | Tác động Kho & Điểm (chỉ chạy khi `affected === 1`)                                                       |
| :---------- | :----------------------------------------- | :------------------------------------------------------ | :-------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| **COD**     | Khách đặt hàng                             | Stock đủ, `usedPoints` đủ                               | `PENDING` / `UNPAID`              | Trừ kho, trừ `usedPoints`                                                                                 |
| **COD**     | Admin duyệt đơn                            | `PENDING`                                               | `CONFIRMED` / `UNPAID`            | Không đổi                                                                                                 |
| **COD**     | Admin giao hàng                            | `CONFIRMED`                                             | `SHIPPING` / `UNPAID`             | Không đổi                                                                                                 |
| **COD**     | Admin hoàn tất                             | `SHIPPING` & `isPointsAwarded = false`                  | `DELIVERED` / `PAID`              | Đặt `isPointsAwarded = true`, cộng `earnedPoints`                                                         |
| **COD**     | Khách hủy đơn                              | `PENDING` & `UNPAID`                                    | `CANCELLED` / `UNPAID`            | Hoàn kho, hoàn `usedPoints`                                                                               |
| **COD**     | Admin hủy đơn (kể cả giao thất bại)        | (`PENDING` / `CONFIRMED` / `SHIPPING`) & `UNPAID`       | `CANCELLED` / `UNPAID`            | Hoàn kho, hoàn `usedPoints`, ghi `cancelReason` (hàng trả về bị hỏng thì Admin chỉnh kho bằng `delta` âm) |
| **VNPay**   | Khách đặt hàng                             | Stock đủ, `usedPoints` đủ, chưa vượt giới hạn 2 đơn chờ | `PENDING` / `UNPAID`              | Trừ kho, trừ `usedPoints`, sinh `vnpTxnRef`, trả `paymentUrl`                                             |
| **VNPay**   | IPN báo thành công                         | `PENDING` & `UNPAID`                                    | `PENDING` / `PAID`                | Lưu `vnpTransactionNo`, `vnpPayDate`                                                                      |
| **VNPay**   | IPN báo thất bại                           | `PENDING` & `UNPAID`                                    | `CANCELLED` / `FAILED`            | Hoàn kho, hoàn `usedPoints`                                                                               |
| **VNPay**   | Cron hết hạn                               | `PENDING` & `UNPAID` & quá `paymentExpiresAt + 5 phút`  | `CANCELLED` / `EXPIRED`           | Hoàn kho, hoàn `usedPoints`                                                                               |
| **VNPay**   | Khách hủy đơn                              | `PENDING` & `UNPAID`                                    | `CANCELLED` / `UNPAID`            | Hoàn kho, hoàn `usedPoints`                                                                               |
| **VNPay**   | Admin hủy đơn chưa trả                     | `PENDING` & `UNPAID`                                    | `CANCELLED` / `UNPAID`            | Hoàn kho, hoàn `usedPoints`, ghi `cancelReason`                                                           |
| **VNPay**   | Admin duyệt đơn                            | `PENDING` & `PAID`                                      | `CONFIRMED` / `PAID`              | Không đổi                                                                                                 |
| **VNPay**   | Admin giao hàng                            | `CONFIRMED` & `PAID`                                    | `SHIPPING` / `PAID`               | Không đổi                                                                                                 |
| **VNPay**   | Admin hủy đơn đã trả (kể cả giao thất bại) | (`PENDING` / `CONFIRMED` / `SHIPPING`) & `PAID`         | `CANCELLED` / `REFUND_PENDING`    | Hoàn kho, hoàn `usedPoints`, ghi `cancelReason`                                                           |
| **VNPay**   | IPN thành công đến muộn                    | `CANCELLED` & (`UNPAID` hoặc `EXPIRED`)                 | `CANCELLED` / `REFUND_PENDING`    | Lưu `vnpTransactionNo`, `vnpPayDate`, log `ERROR`, trả VNPay `00`                                         |
| **VNPay**   | Admin xác nhận hoàn tiền                   | `CANCELLED` & `REFUND_PENDING`                          | `CANCELLED` / `REFUNDED`          | Không đổi (ghi nhận đã hoàn tiền thủ công)                                                                |
| **VNPay**   | Admin hoàn tất                             | `SHIPPING` & `PAID` & `isPointsAwarded = false`         | `DELIVERED` / `PAID`              | Đặt `isPointsAwarded = true`, cộng `earnedPoints`                                                         |

### 5.5. Xử lý IPN & Return URL VNPay

- **IPN (`GET /api/v1/payments/vnpay-ipn`)** chỉ tính thanh toán thành công khi `vnp_ResponseCode === '00' && vnp_TransactionStatus === '00'` (các trường hợp khác tính là thất bại). Kiểm tra theo thứ tự, luôn trả HTTP `200` kèm `{ "RspCode", "Message" }`:

| Thứ tự | Điều kiện                                                                     | `RspCode` |
| :----: | :---------------------------------------------------------------------------- | :-------: |
|   1    | Sai chữ ký                                                                    |   `97`    |
|   2    | Không tìm thấy đơn theo `vnp_TxnRef`                                          |   `01`    |
|   3    | `vnp_Amount !== totalAmount * 100`                                            |   `04`    |
|   4    | Đơn khớp một dòng IPN trong bảng 5.4 → cập nhật                               |   `00`    |
|   5    | Đơn đã được xử lý trước đó (IPN lặp lại, hoặc trạng thái không khớp dòng nào) |   `02`    |
|   6    | Lỗi không mong muốn                                                           |   `99`    |

- **Return URL (`GET /api/v1/payments/vnpay-return`):** chỉ verify chữ ký (sai chữ ký → `400 VALIDATION_ERROR`) và trả JSON `{ orderId, vnpResponseCode, orderStatus, paymentStatus }`; **không cập nhật DB** (chỉ IPN được cập nhật).

---

## 6. Thiết kế dữ liệu tổng quan (Entities & Constraints)

Sử dụng `SnakeNamingStrategy` trong TypeORM để đồng nhất tên cột `snake_case` trong PostgreSQL; luôn đặt `synchronize: false` (quản lý schema hoàn toàn bằng TypeORM Migrations). **Mọi bảng dùng khóa chính `id` kiểu `uuid` và có thêm `created_at`, `updated_at` (`timestamptz`).**

| Bảng             | Phase | Các cột cốt lõi & Ràng buộc (Constraints)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| :--------------- | :---: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`          |  P1   | `id`, `email` (`UNIQUE`, lowercase), `password_hash` (`nullable` cho OAuth), `full_name`, `role` (`CUSTOMER`/`ADMIN`), `green_points` (`int`, default `0`, `CHECK >= 0`), `is_email_verified` (default `false`), `email_verify_token_hash` (nullable), `email_verify_expires_at` (nullable), `google_id` (`UNIQUE`, nullable). Ba cột cuối dùng ở P3.                                                                                                                                                                                                                                                                                                |
| `refresh_tokens` |  P1   | `id`, `user_id` (FK), `token_hash` (`SHA-256`, `UNIQUE`), `expires_at`, `revoked_at` (nullable — đánh dấu token đã bị rotate, phục vụ reuse detection).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `categories`     |  P1   | `id`, `name`, `slug` (`UNIQUE`), `is_active` (default `true`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `products`       |  P1   | `id`, `category_id` (FK `ON DELETE RESTRICT`), `name`, `scientific_name`, `description` (`text`), `search_text` (không dấu), `product_type`, `price` (`int`, `CHECK > 0`), `stock` (`int`, default `0`, `CHECK >= 0`), `is_active` (default `true`), `size`, `soil_type`, `light_requirement`, `watering_interval_days`, `care_level`, `is_pet_friendly`, `toxicity_note`, `care_tips` (`jsonb`), `avg_rating` (`float`, default `0`), `rating_count` (`int`, default `0`). |
| `product_images` |  P1   | `id`, `product_id` (FK `ON DELETE CASCADE`), `key` (đường dẫn tương đối), `sort_order`, `UNIQUE(product_id, key)` (cấm trùng trong cùng 1 sản phẩm, cho phép dùng chung giữa các sản phẩm khác nhau).                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `orders`         |  P1   | `id` (UUID, không tạo `order_code` riêng), `user_id` (FK), `receiver_name`, `phone`, `address`, `payment_method` (`COD`/`VNPAY`, default `COD`), `order_status`, `payment_status`, `subtotal` (`bigint`), `shipping_fee` (`bigint`), `used_points` (`int`, default `0`), `discount_amount` (`bigint`, default `0`), `earned_points` (`int`, default `0`), `total_amount` (`bigint`), `is_points_awarded` (default `false`), `cancel_reason`, `cancelled_by` (`CUSTOMER`/`ADMIN`/`SYSTEM`, nullable), `vnp_txn_ref` (`UNIQUE`, nullable; `order.id` bỏ dấu gạch nối), `vnp_transaction_no`, `vnp_pay_date`, `payment_expires_at` (nullable). Index cho cron: `(payment_method, order_status, payment_status, payment_expires_at)`. |
| `order_items`    |  P1   | `id`, `order_id` (FK), `product_id` (FK `ON DELETE RESTRICT`), `product_name` (snapshot), `product_type` (snapshot), `size` (snapshot), `unit_price` (`int`, snapshot), `quantity` (`int`, `CHECK > 0`).                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `reviews`        |  P2   | `id`, `user_id` (FK), `product_id` (FK), `order_item_id` (FK, `UNIQUE`), `rating` (`int`, `CHECK 1..5`), `comment`, `tags` (`jsonb` enum array), `status` (`VISIBLE`/`HIDDEN`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `wishlists`      |  P2   | `id`, `user_id` (FK), `product_id` (FK), `UNIQUE(user_id, product_id)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `notifications`  |  P2   | `id`, `user_id` (FK), `type` (`BACK_IN_STOCK`), `title`, `message`, `metadata` (`jsonb`, chứa `productId`), `is_read` (default `false`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

---

## 7. Hợp đồng API (API Contract)

### 7.1. Quy ước Routing & Chuẩn Response thống nhất (Unified Response Envelope)

- **Global Prefix & Routes ngoài prefix:** Mọi API endpoint dưới bảng 7.2 đều chạy dưới global prefix **`/api/v1`** (ví dụ: `/api/v1/auth/login`, `/api/v1/payments/vnpay-ipn`). Các route **ngoại lệ bypass prefix**: Static file ảnh tại `/uploads/*`, Swagger UI tại `/docs`, và `GET /health` (public, phục vụ Docker healthcheck).
- **Success:** `{ "statusCode": 200, "message": "Success", "data": { ... } }`. Endpoint `POST` tạo mới tài nguyên (`register`, `orders`, `reviews`, `uploads`, `admin/*`) trả `201`; các `POST` còn lại (`login`, `refresh`, `logout`, `recommend`, `google`, `verify-email/request`, `wishlists/:productId`) trả `200`.
- **Paginated Success:** `{ "statusCode": 200, "message": "Success", "data": [ ... ], "meta": { "page": 1, "limit": 20, "totalItems": 45, "totalPages": 3 } }`
- **Error:** `{ "statusCode": 409, "errorCode": "INSUFFICIENT_STOCK", "message": "...", "details": null }`. Lỗi validation & `ParseUUIDPipe` (sai định dạng UUID trên route param): `400 VALIDATION_ERROR`, `details: [{ "field": "...", "message": "..." }]`. Lỗi không mong muốn: `500 INTERNAL_SERVER_ERROR` (ẩn stack trace trong response, chỉ log phía server).
- **Ngoại lệ bắt buộc:** Endpoint `GET /api/v1/payments/vnpay-ipn` **bypass cả Global Transform Interceptor lẫn Exception Filter**, luôn trả HTTP `200` kèm JSON thô `{ "RspCode": "...", "Message": "..." }` theo mục 5.5.
- **Quy ước phân trang:** `page` mặc định `1`, `limit` mặc định `20`, tối thiểu `1`, tối đa `50`. Áp dụng cho mọi endpoint `GET` danh sách, trừ `GET /categories` và `GET /admin/categories`.

### 7.2. Danh sách Endpoints (mặc định có prefix `/api/v1`, trừ `GET /health`)

| Nhóm           | Method & Path                                                                                                    | Quyền             | Phase | Mô tả                                                                                   |
| :------------- | :--------------------------------------------------------------------------------------------------------------- | :---------------- | :---: | :-------------------------------------------------------------------------------------- |
| **System**     | `GET /health` *(bypass `/api/v1`)*                                                                               | Public            |  P1   | Healthcheck (kiểm tra trạng thái app & kết nối DB cho Docker)                           |
| **Auth**       | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`                             | Public          |  P1   | Đăng ký, đăng nhập, xoay vòng & thu hồi refresh token (token gửi trong body)            |
| **Auth**       | `POST /auth/google`                                                                                              | Public          |  P3   | Đăng nhập Google bằng `idToken`                                                         |
| **Auth**       | `POST /auth/verify-email/request`, `GET /auth/verify-email`                                                      | CUSTOMER / Public |  P3   | Gửi link & xác thực email                                                               |
| **Users**      | `GET /users/me`                                                                                                  | CUSTOMER, ADMIN |  P1   | Hồ sơ cá nhân (kèm `greenPoints`, `isEmailVerified`)                                    |
| **Categories** | `GET /categories`                                                                                                | Public          |  P1   | Danh sách danh mục đang active                                                          |
| **Categories** | `GET /admin/categories`, `POST /admin/categories`, `PATCH /admin/categories/:id`, `DELETE /admin/categories/:id` | ADMIN           |  P1   | Quản lý danh mục, gồm cả danh mục đang ẩn                                               |
| **Uploads**    | `POST /uploads/products`                                                                                         | ADMIN           |  P1   | Upload ảnh sản phẩm (Multer + check magic bytes)                                        |
| **Products**   | `GET /products`, `GET /products/:id`                                                                             | Public          |  P1   | Tìm kiếm/lọc phân trang & chi tiết kèm `recommendedAccessories` (chỉ sản phẩm khả dụng) |
| **Products**   | `POST /products/recommend`                                                                                       | Public          |  P1   | Gợi ý cây theo không gian sống (`US-10`)                                                |
| **Products**   | `GET /admin/products`, `GET /admin/products/:id`                                                                 | ADMIN           |  P1   | Xem mọi sản phẩm (lọc `isActive`, `categoryId`, `productType`, `q`)                     |
| **Products**   | `POST /admin/products`, `PATCH /admin/products/:id`, `PATCH /admin/products/:id/stock`                           | ADMIN           |  P1   | Tạo/sửa sản phẩm & nhập/điều chỉnh tồn kho bằng delta                                   |
| **Orders**     | `POST /orders`, `GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/cancel`                                     | CUSTOMER        |  P1   | Đặt hàng, lịch sử, chi tiết & hủy đơn cá nhân                                           |
| **Orders**     | `GET /admin/orders`, `GET /admin/orders/:id`, `PATCH /admin/orders/:id/status`                                   | ADMIN           |  P1   | Danh sách, chi tiết & cập nhật trạng thái đơn hàng                                      |
| **Orders**     | `PATCH /admin/orders/:id/confirm-refund`                                                                         | ADMIN           |  P2   | Xác nhận đã hoàn tiền thủ công đơn VNPay                                                |
| **Payments**   | `GET /payments/vnpay-return`, `GET /payments/vnpay-ipn`                                                          | Public          |  P2   | Return URL hiển thị & Webhook IPN đối soát                                              |
| **Reviews**    | `GET /products/:id/reviews`                                                                                      | Public          |  P2   | Xem review `VISIBLE` phân trang                                                         |
| **Reviews**    | `POST /reviews`                                                                                                  | CUSTOMER        |  P2   | Tạo đánh giá                                                                            |
| **Reviews**    | `GET /admin/reviews`, `PATCH /admin/reviews/:id/status`                                                          | ADMIN           |  P2   | Quản lý & ẩn/hiện review                                                                |
| **Wishlist**   | `GET /wishlists`, `POST /wishlists/:productId`, `DELETE /wishlists/:productId`                                   | CUSTOMER        |  P2   | Quản lý danh sách yêu thích                                                             |
| **Notify**     | `GET /notifications`, `PATCH /notifications/:id/read`                                                            | CUSTOMER        |  P2   | Xem thông báo có hàng & đánh dấu đã đọc                                                 |

### 7.3. Mã lỗi (`errorCode`)

- **Chung:** `VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `TOO_MANY_REQUESTS` (429), `INTERNAL_SERVER_ERROR` (500).
- **Auth:** `EMAIL_ALREADY_EXISTS` (409), `INVALID_CREDENTIALS` (401), `INVALID_REFRESH_TOKEN` (401), `TOKEN_REUSE_DETECTED` (401), `GOOGLE_EMAIL_NOT_VERIFIED` (401, P3), `GOOGLE_ACCOUNT_CONFLICT` (409, P3), `INVALID_VERIFY_TOKEN` (400, P3).
- **Danh mục, Sản phẩm, Upload:** `CATEGORY_IN_USE` (409), `CATEGORY_SLUG_EXISTS` (409), `STOCK_WOULD_BE_NEGATIVE` (409), `INVALID_IMAGE_KEY` (400), `INVALID_FILE_TYPE` (400), `FILE_TOO_LARGE` (400).
- **Đơn hàng & Điểm:** `DUPLICATE_ORDER_ITEM` (400), `PRODUCT_NOT_AVAILABLE` (400), `INSUFFICIENT_STOCK` (409), `INVALID_ORDER_TRANSITION` (409), `TOO_MANY_PENDING_PAYMENTS` (409, P2), `POINTS_NOT_ENOUGH` (400, P3), `POINTS_EXCEED_LIMIT` (400, P3).
- **Review:** `ORDER_ITEM_NOT_FOUND` (404), `ORDER_NOT_DELIVERED` (409), `REVIEW_ALREADY_EXISTS` (409).

Lỗi gắn với một sản phẩm cụ thể (`PRODUCT_NOT_AVAILABLE`, `INSUFFICIENT_STOCK`) trả `details: { "productId": ... }`.

---

## 8. Yêu cầu phi chức năng (NFRs)

- **Bảo mật:**
  - Bật `helmet`, cấu hình CORS theo biến `CORS_ORIGINS` (mặc định `*` trên local), và bật `@nestjs/throttler` (in-memory) **chỉ áp dụng cục bộ** cho `POST /api/v1/auth/login` và `POST /api/v1/auth/register` (tối đa `10 request / phút / IP`, vượt trả `429 TOO_MANY_REQUESTS`; không áp lên các endpoint đặt hàng/nhập kho/IPN để không nhiễu test concurrency). Global Exception Filter chuẩn hóa mọi lỗi chưa bắt thành `500 INTERNAL_SERVER_ERROR` và ẩn stack trace trong response.
  - Bật `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` toàn cục để chặn mass assignment (`role`, `greenPoints`, `status`, `stock`).
  - Dùng custom `@Transform(({ value }) => value === 'true' ? true : value === 'false' ? false : value)` kết hợp `@IsBoolean()` cho các query boolean (`isPetFriendly`, `isActive`), không dùng `@Type(() => Boolean)`.
  - `passwordHash` đặt `select: false`. Truy cập đơn hàng của user khác trả `404` thay vì `403` để tránh lộ ID.
  - **Refresh token (Atomic Rotation, Reuse Detection & Dọn dẹp):** hash bằng `SHA-256`. Luồng `POST /auth/refresh` gói trong **1 transaction** để đảm bảo khi 2 request cùng mang `rt_A` chạy song song chỉ có **duy nhất 1 request thành công**:
    1. Chạy atomic `UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = :tokenHash AND revoked_at IS NULL AND expires_at > NOW() RETURNING id, user_id`.
    2. Nếu `affected === 1`: request thắng tranh chấp → insert bản ghi refresh token mới trong cùng transaction, commit và trả `200`.
    3. Nếu `affected === 0`: truy vấn `SELECT user_id, revoked_at FROM refresh_tokens WHERE token_hash = :tokenHash`:
       - Nếu tồn tại và `revoked_at IS NOT NULL` (reuse hoặc request thua race song song) → chạy `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = :userId AND revoked_at IS NULL`, commit việc thu hồi toàn bộ phiên của user và trả `401 TOKEN_REUSE_DETECTED`.
       - Ngược lại (token không tồn tại hoặc đã hết hạn) → rollback và trả `401 INVALID_REFRESH_TOKEN`.
    4. Logout **xóa** bản ghi token (không đánh dấu `revoked_at`), nên gửi lại token đã logout chỉ nhận `401 INVALID_REFRESH_TOKEN`, không kích hoạt thu hồi toàn bộ.
    5. **Dọn token cũ:** Cron job (`@nestjs/schedule`) chạy 1 lần/ngày lúc `03:00` xóa token đã quá hạn trên 7 ngày: `DELETE FROM refresh_tokens WHERE expires_at < NOW() - INTERVAL '7 days'`.
  - Upload kiểm tra magic bytes (JPEG/PNG/WebP), đặt tên bằng UUID, lưu `key` tương đối trong DB và build full URL từ `PUBLIC_BASE_URL`. `POST/PATCH /admin/products` chỉ chấp nhận key khớp `^products/<uuid>\.(jpg|png|webp)$` **và** file tồn tại trên volume; sai → `400 INVALID_IMAGE_KEY`.
- **Concurrency & Tính toàn vẹn dữ liệu:**
  - Trừ tồn kho theo thứ tự `productId` tăng dần (chống deadlock) bằng:
    `UPDATE products SET stock = stock - :qty WHERE id = :id AND stock >= :qty AND is_active = true AND EXISTS (SELECT 1 FROM categories c WHERE c.id = category_id AND c.is_active) RETURNING id, name, price, product_type, size`.
    Nếu không có dòng nào được cập nhật: `SELECT` lại sản phẩm để trả đúng lỗi (không khả dụng → `PRODUCT_NOT_AVAILABLE`, thiếu hàng → `INSUFFICIENT_STOCK`) rồi rollback.
  - Nhập kho dùng delta (`UPDATE products SET stock = stock + :delta WHERE id = :id AND stock + :delta >= 0 RETURNING stock`); nếu không có dòng nào được cập nhật thì kiểm tra tồn tại sản phẩm để trả đúng `404 NOT_FOUND` hoặc `409 STOCK_WOULD_BE_NEGATIVE`.
  - Aggregate lại `avgRating` và `ratingCount` phải khóa dòng sản phẩm (`SELECT ... FOR UPDATE`) trong cùng transaction với thao tác tạo/ẩn review.
- **Tìm kiếm tiếng Việt:** Ở tầng service, khi tạo/sửa sản phẩm ghi `search_text` = `name + ' ' + scientific_name` đã chuyển chữ thường, bỏ dấu và đổi `đ → d`. Từ khóa `q` chuẩn hóa cùng cách, truy vấn bằng `ILIKE` (escape ký tự `%` và `_`).

---

## 9. Tiêu chí nghiệm thu, Kiểm thử & Vận hành

- **Chiến lược kiểm thử:**
  - **Unit Tests:** `coverageThreshold.global` đạt `lines` và `statements` $\ge 70\%$. Tách các pure service (`PlantMatchScoringService`, `OrderPricingService`, `OrderStateTransitionGuard`) để viết test table-driven phủ toàn bộ công thức và edge cases. Không loại bỏ file khỏi `collectCoverageFrom` để làm đẹp số liệu.
  - **Integration Tests (Postgres thật):** các kịch bản concurrency chạy với `Promise.all`:
    1. **(P1)** 2 đơn tranh chấp món tồn kho cuối cùng → đúng 1 đơn thành công.
    2. **(P1)** Item thứ 2 thiếu hàng → rollback toàn bộ đơn.
    3. **(P1)** Admin bấm `DELIVERED` 2 lần song song → chỉ 1 request có `affected === 1`. **(P3)** mở rộng: điểm chỉ được cộng 1 lần.
    4. **(P2)** VNPay IPN gọi lặp → lần đầu `00`, các lần sau `02`, trạng thái không đổi.
- **Seed Data bắt buộc:** Script seed chạy qua 1 lệnh duy nhất (`npm run seed`, hoặc tự chạy khi khởi động Docker nếu `AUTO_SEED=true`) và **idempotent** (upsert theo email/slug, chạy lại không nhân đôi dữ liệu). Tạo sẵn 1 Admin, 2 Customer (tài khoản & mật khẩu mẫu ghi trong `README.md`), 4–5 danh mục, 20–30 cây cảnh đủ tổ hợp ánh sáng/tưới/độc tính (test `US-10`), 6–10 chậu & đất (test `US-12`), ảnh mẫu copy từ `seed/assets/` vào volume, và vài đơn `DELIVERED` của Customer thứ nhất (test `US-13`).
- **Biến môi trường (`.env.example`):** `PORT`, `TZ=Asia/Ho_Chi_Minh`, `DATABASE_URL`, `CORS_ORIGINS`, `AUTO_SEED=false`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES=15m`, `JWT_REFRESH_EXPIRES=1d`, `PUBLIC_BASE_URL`, `UPLOAD_DIR`, `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `VNP_URL`, `VNP_RETURN_URL` (trỏ tới `/api/v1/payments/vnpay-return`); P3: `SMTP_HOST`, `SMTP_PORT`, `GOOGLE_CLIENT_ID`. Cung cấp script CLI `npm run vnpay:mock-ipn -- <orderId> [success|fail]` ký HMAC-SHA512 thật và gọi vào `/api/v1/payments/vnpay-ipn` để reviewer test local (không tạo endpoint mock trong API).
- **Quy chuẩn dự án:** Đầy đủ Swagger docs tại `/docs` cho mọi endpoint, TypeORM `synchronize: false`, `docker-compose.yml` chạy một chạm (entrypoint tự chạy `migration:run`, kèm healthcheck `/health` và volume ảnh), và commit message tuân thủ **Conventional Commits**.
