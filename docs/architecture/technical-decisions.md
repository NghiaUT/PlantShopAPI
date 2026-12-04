# Technical Decisions (ADR) — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md) | [functional-requirements.md](../../requirements/functional-requirements.md) | [non-functional-requirements.md](../../requirements/non-functional-requirements.md) | [business-rules.md](../../requirements/business-rules.md)
> **Tài liệu thiết kế liên quan:** [architecture.md](./architecture.md) | [data-model.md](./data-model.md) | [api-specification.md](./api-specification.md)
> **Mục đích:** Ghi nhận các quyết định kiến trúc & kỹ thuật trọng yếu (`ADR-001`..`ADR-014`) dưới dạng Architecture Decision Records để tránh thay đổi trái chiều hoặc lặp lại tranh luận kỹ thuật giữa các phiên làm việc.

---

## `ADR-001` — Modular Monolith NestJS + TypeORM (`synchronize: false`) & Pre-populated P1 Schema
- **Trạng thái:** Accepted | **Phase:** `P1`
- **Bối cảnh:** Dự án chia làm 3 giai đoạn (`P1`–`P3`) trong 4 tuần, yêu cầu chạy Docker Compose một chạm và quản lý schema chặt chẽ.
- **Quyết định:** Dùng Modular Monolith NestJS, TypeORM với `SnakeNamingStrategy` và `synchronize: false` (100% Migrations). Migration P1 tạo sẵn toàn bộ cột của 7 bảng P1, bao gồm cả các cột dùng cho P2–P3 ở dạng nullable hoặc có default (`payment_method = 'COD'`, `used_points = 0`, `discount_amount = 0`...). Migration P2 chỉ tạo 3 bảng mới (`reviews`, `wishlists`, `notifications`).
- **Phương án bị loại bỏ:** Bật `synchronize: true`; tách microservices; sửa bảng P1 nhiều lần qua nhiều migration ở P2/P3.
- **Hệ quả:** Giảm xung đột migration giữa các phase; mọi truy vấn P1 đã tương thích sẵn schema P2–P3.

## `ADR-002` — Stateless JWT Access Token + SHA-256 Refresh Token Atomic Rotation
- **Trạng thái:** Accepted | **Phase:** `P1`
- **Bối cảnh:** Cần xác thực hiệu năng cao nhưng vẫn đảm bảo thu hồi phiên an toàn khi refresh token bị lộ hoặc race condition.
- **Quyết định:**
  - `accessToken` là JWT stateless hạn `15m` (`{ sub, email, role }`); `JwtAuthGuard` không query DB mỗi request.
  - `refreshToken` hạn `1d`, lưu dạng `SHA-256` trong `refresh_tokens`. `POST /auth/refresh` chạy trong 1 transaction với atomic `UPDATE ... WHERE revoked_at IS NULL AND expires_at > NOW() RETURNING`. Thua race hoặc reuse token đã `revoked_at` → thu hồi toàn bộ phiên user (`401 TOKEN_REUSE_DETECTED`).
  - `POST /auth/logout` xóa cứng bản ghi (`DELETE`) để gửi lại token đã logout chỉ nhận `401 INVALID_REFRESH_TOKEN`, không kích hoạt reuse detection.
  - Cron `0 3 * * *` xóa token quá hạn trên 7 ngày.
- **Phương án bị loại bỏ:** Lưu danh sách blacklist access token trong Redis/DB; đặt `revoked_at` khi logout.
- **Hệ quả:** Không cần Redis; chống race condition khi 2 tab cùng refresh.

## `ADR-003` — Rate Limiting cục bộ chỉ cho `login` & `register`
- **Trạng thái:** Accepted | **Phase:** `P1`
- **Bối cảnh:** Cần chống brute-force tài khoản nhưng vẫn phải chạy được các Integration Test concurrency (`Promise.all`) cho đặt hàng, nhập kho, IPN.
- **Quyết định:** Dùng `@nestjs/throttler` (in-memory) **chỉ gắn cục bộ** lên `POST /api/v1/auth/login` và `POST /api/v1/auth/register` (`10 req / phút / IP`, vượt trả `429 TOO_MANY_REQUESTS`).
- **Phương án bị loại bỏ:** Bật global rate limit cho toàn bộ API.
- **Hệ quả:** Bảo vệ endpoint nhạy cảm mà không làm nhiễu test concurrency.

## `ADR-004` — Lưu trữ tiền tệ bằng số nguyên VND (`integer` + `bigint` transformer)
- **Trạng thái:** Accepted | **Phase:** `P1`
- **Bối cảnh:** Tránh sai số dấu phẩy động và tránh tràn `int4` khi đơn hàng có tối đa 20 dòng × 99 sản phẩm × 50.000.000đ (≈ 99 tỷ VND).
- **Quyết định:** Đơn giá (`products.price`, `order_items.unit_price`) dùng `integer` (trần 50.000.000đ); các cột tổng trên `orders` (`subtotal`, `shipping_fee`, `discount_amount`, `total_amount`) dùng `bigint` kèm TypeORM transformer sang `number`.
- **Phương án bị loại bỏ:** Dùng `float`/`numeric` hoặc `integer` cho tổng đơn hàng.
- **Hệ quả:** Tính toán chính xác tuyệt đối, không sai số làm tròn.

## `ADR-005` — Lưu `timestamptz` (UTC) trong DB, `GMT+7` chỉ dùng cho VNPay & hiển thị
- **Trạng thái:** Accepted | **Phase:** `P1`–`P2`
- **Bối cảnh:** Đảm bảo nhất quán thời gian giữa container API, PostgreSQL và cổng thanh toán VNPay.
- **Quyết định:** Mọi cột thời gian lưu `timestamptz` (UTC). Chỉ chuyển sang `Asia/Ho_Chi_Minh` (`GMT+7`) khi format `vnp_CreateDate` / `vnp_ExpireDate` gửi VNPay và khi hiển thị.
- **Phương án bị loại bỏ:** Lưu timestamp không có timezone (`timestamp without time zone`) theo giờ local.
- **Hệ quả:** Cron hết hạn (`NOW()`) và truy vấn thời gian không bị lệch múi giờ.

## `ADR-006` — Trừ tồn kho nguyên tử chống Deadlock & Nhập kho theo `delta`
- **Trạng thái:** Accepted | **Phase:** `P1`
- **Bối cảnh:** Nhiều đơn hàng đồng thời có thể tranh chấp cùng món hàng cuối cùng hoặc gây deadlock chéo khi đặt cùng tập sản phẩm.
- **Quyết định:** Sắp xếp `items` theo `productId` tăng dần trước khi trừ kho; dùng `UPDATE products SET stock = stock - :qty WHERE id = :id AND stock >= :qty AND is_active = true AND EXISTS (...) RETURNING ...`. Nhập/điều chỉnh kho chỉ qua `PATCH /admin/products/:id/stock` với `delta` nguyên khác `0` và điều kiện `stock + delta >= 0`.
- **Phương án bị loại bỏ:** Đọc `stock` lên memory rồi kiểm tra và `save()`; cho phép sửa `stock` trực tiếp qua `PATCH /admin/products/:id`.
- **Hệ quả:** Không bao giờ âm kho, vượt qua test concurrency `Promise.all`.

## `ADR-007` — Pessimistic Locking (`SELECT ... FOR UPDATE`) cho điểm, giới hạn đơn VNPay & rating
- **Trạng thái:** Accepted | **Phase:** `P1`–`P3`
- **Bối cảnh:** Tránh race condition khi tạo > 2 đơn VNPay song song, tiêu vượt số dư `greenPoints`, hoặc 2 review cập nhật đồng thời `avgRating`.
- **Quyết định:** Khóa dòng `users` bằng `SELECT ... FOR UPDATE` trong transaction tạo đơn; khóa dòng `products` bằng `SELECT ... FOR UPDATE` trong transaction tạo/ẩn/hiện review. Mọi chuyển đổi trạng thái đơn phải dùng `WHERE` guard và chỉ chạy tác động phụ khi `affected === 1`.
- **Phương án bị loại bỏ:** Optimistic locking với retry loop phức tạp hoặc không khóa dòng.
- **Hệ quả:** Đảm bảo tính nhất quán dữ liệu tuyệt đối dưới tải đồng thời.

## `ADR-008` — Tách 3 Pure Domain Services để đạt Unit Test >= 70%
- **Trạng thái:** Accepted | **Phase:** `P1`
- **Bối cảnh:** Cần phủ toàn bộ edge case của thuật toán gợi ý, công thức giá/điểm và 18 dòng State Machine, đạt `lines >= 70%` & `statements >= 70%` mà không loại bỏ file khỏi `collectCoverageFrom`.
- **Quyết định:** Tách `PlantMatchScoringService`, `OrderPricingService`, `OrderStateTransitionGuard` thành pure services không phụ thuộc DB để viết table-driven unit tests.
- **Phương án bị loại bỏ:** Viết toàn bộ logic tính toán trực tiếp trong controller/service gắn TypeORM repository.
- **Hệ quả:** Unit test chạy nhanh, dễ kiểm chứng toàn bộ bảng công thức & state machine.

## `ADR-009` — VNPay IPN là nguồn chân lý duy nhất, Bypass Envelope & CLI `vnpay:mock-ipn`
- **Trạng thái:** Accepted | **Phase:** `P2`
- **Bối cảnh:** VNPay yêu cầu IPN trả HTTP `200` với JSON thô `{ "RspCode", "Message" }` và trình duyệt khách hàng có thể đóng trước khi redirect về Return URL.
- **Quyết định:** `GET /api/v1/payments/vnpay-ipn` bypass cả Transform Interceptor lẫn Exception Filter, xử lý idempotent theo bảng `RspCode` (`97`/`01`/`04`/`00`/`02`/`99`). `GET /api/v1/payments/vnpay-return` chỉ verify chữ ký và đọc trạng thái, **không** cập nhật DB. Test local qua script CLI `npm run vnpay:mock-ipn -- <orderId> [success|fail]`.
- **Phương án bị loại bỏ:** Cập nhật DB ở Return URL; tạo endpoint `/payments/mock-ipn` trong API.
- **Hệ quả:** An toàn tài chính, không lộ endpoint mock trên production API.

## `ADR-010` — Thông báo có hàng in-process (`@nestjs/event-emitter`, post-commit, fail-safe)
- **Trạng thái:** Accepted | **Phase:** `P2`
- **Bối cảnh:** Khi Admin nhập kho làm `stock` từ `0` lên `> 0`, cần thông báo cho user trong wishlist mà không làm chậm hoặc làm lỗi thao tác nhập kho.
- **Quyết định:** Phát `product.restocked` in-process **sau khi transaction commit**; listener bọc `try/catch` chỉ log `ERROR` nếu lỗi. Cố ý **không** phát khi hủy đơn hoàn kho về `> 0` để tránh thông báo nhiễu.
- **Phương án bị loại bỏ:** Cài thêm Redis/BullMQ queue; phát event ngay trong transaction; phát event khi hủy đơn.
- **Hệ quả:** Kiến trúc gọn nhẹ, không thêm hạ tầng ngoài Postgres.

## `ADR-011` — Lưu ảnh trên Docker Volume, kiểm tra Magic Bytes & lưu `key` tương đối
- **Trạng thái:** Accepted | **Phase:** `P1`
- **Bối cảnh:** Tránh giả mạo phần mở rộng file upload và tránh gãy URL khi đổi domain (`PUBLIC_BASE_URL`).
- **Quyết định:** Upload kiểm tra magic bytes (JPEG/PNG/WebP, max 5MB), đổi tên UUID, lưu `${UPLOAD_DIR}/products/<uuid>.<ext>`. DB chỉ lưu `key` tương đối; `POST/PATCH /admin/products` kiểm tra regex `^products/<uuid>\.(jpg|png|webp)$` và kiểm tra file tồn tại trên volume. Không làm job dọn ảnh mồ côi trong V1.
- **Phương án bị loại bỏ:** Tin `Content-Type` header; lưu full URL vào DB.
- **Hệ quả:** Chống upload file độc hại và dễ di chuyển môi trường.

## `ADR-012` — Tìm kiếm tiếng Việt không dấu qua cột `search_text` + `ILIKE` đã escape
- **Trạng thái:** Accepted | **Phase:** `P1`
- **Bối cảnh:** Người dùng tìm kiếm cây bằng tiếng Việt có dấu hoặc không dấu (kể cả chữ `đ`/`Đ`).
- **Quyết định:** Khi tạo/sửa sản phẩm, chuẩn hóa `name + ' ' + scientific_name` sang chữ thường, bỏ dấu, đổi `đ -> d` và lưu vào `products.search_text`. Từ khóa `q` chuẩn hóa tương tự, escape `%` và `_`, rồi truy vấn `ILIKE`.
- **Phương án bị loại bỏ:** Cài extension `unaccent` phức tạp hoặc Elasticsearch.
- **Hệ quả:** Hoạt động ổn định trên PostgreSQL chuẩn, không phụ thuộc extension ngoài.

## `ADR-013` — Cô lập sở hữu tài nguyên trả `404` thay vì `403`
- **Trạng thái:** Accepted | **Phase:** `P1`–`P2`
- **Bối cảnh:** Ngăn kẻ tấn công dò đoán sự tồn tại của UUID đơn hàng hoặc thông báo thuộc user khác.
- **Quyết định:** Khi `CUSTOMER` truy cập `GET /orders/:id`, `PATCH /orders/:id/cancel`, `POST /reviews` (sai chủ `orderItemId`), hoặc `PATCH /notifications/:id/read` của user khác → trả `404` (`NOT_FOUND` / `ORDER_ITEM_NOT_FOUND`).
- **Phương án bị loại bỏ:** Trả `403 FORBIDDEN`.
- **Hệ quả:** Bảo mật enumeration ID.

## `ADR-014` — Chống Pre-Hijacking khi liên kết Google OAuth 2.0 (`US-08`)
- **Trạng thái:** Accepted | **Phase:** `P3`
- **Bối cảnh:** Kẻ xấu có thể đăng ký trước một email chưa xác thực bằng mật khẩu, rồi đợi nạn nhân đăng nhập bằng Google OAuth để chiếm quyền.
- **Quyết định:** Khi đăng nhập Google với email đã tồn tại nhưng `is_email_verified = false`, trong 1 transaction bắt buộc xóa `password_hash = null`, xóa token xác thực email, thu hồi toàn bộ `refresh_tokens` cũ của user đó, rồi mới gắn `google_id = sub` và đặt `is_email_verified = true`. Nếu email đã xác thực và đã gắn `google_id` khác → trả `409 GOOGLE_ACCOUNT_CONFLICT`.
- **Phương án bị loại bỏ:** Giữ nguyên `password_hash` cũ khi email chưa xác thực.
- **Hệ quả:** Loại bỏ hoàn toàn lỗ hổng account pre-hijacking.
