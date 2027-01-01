# Technical Decisions (ADR) — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md) | [functional-requirements.md](../requirements/functional-requirements.md) | [non-functional-requirements.md](../requirements/non-functional-requirements.md) | [business-rules.md](../requirements/business-rules.md)
> **Tài liệu thiết kế liên quan:** [architecture.md](./architecture.md) | [data-model.md](./data-model.md) | [api-specification.md](./api-specification.md)
> **Mục đích:** Ghi nhận các quyết định kiến trúc & kỹ thuật trọng yếu (`ADR-001`..`ADR-019`) dưới dạng Architecture Decision Records để tránh thay đổi trái chiều hoặc lặp lại tranh luận kỹ thuật giữa các phiên làm việc.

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

## `ADR-005` — Lưu `timestamptz` (UTC) trong DB, `GMT+7` cho VNPay, hiển thị & ngày lịch Phase 4
- **Trạng thái:** Accepted *(mở rộng bởi `ADR-016` ở Phase 4)* | **Phase:** `P1`–`P2` (`P4`)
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

## `ADR-015` — Xác thực Agent bằng Scoped PAT (SHA-256), Mặc định chặn (Default-Deny) & Rate Limit theo Token
- **Trạng thái:** Accepted | **Phase:** `P4`
- **Bối cảnh:** External AI Agents (Cursor, VS Code, Claude Code, Antigravity, MCP Inspector) cần truy cập API thay mặt `CUSTOMER` với phân quyền tối thiểu, nhưng JWT hiện tại chỉ sống `15m` và `JwtAuthGuard` đang áp dụng toàn cục. Nếu chỉ chặn các route có decorator mà bỏ sót route khác, token agent có thể lách sang `POST /reviews` hoặc `PATCH /orders/:id/cancel`. Ngoài ra, mọi request đi qua container `mcp-server` chia sẻ cùng 1 IP nguồn nên rate limit theo IP không ngăn được vòng lặp retry của từng agent.
- **Quyết định:**
  - Dùng Personal Access Token định dạng `ps_pat_<random>` (hiện 1 lần lúc tạo, lưu `SHA-256` `select: false`, bất biến sau khi tạo, chọn hạn `7`/`30`/`90` ngày, tối đa `5` token active/user, chỉ `CUSTOMER`).
  - Gộp gọn còn **3 scopes** (`read`, `plan`, `order`); áp dụng **`AgentScopeGuard` mặc định chặn (Default-Deny)**: mọi route không gắn `@AgentScope(...)` tự động trả `403 AGENT_SCOPE_DENIED` khi gọi bằng PAT.
  - Bật scope `order` yêu cầu `isEmailVerified = true`, địa chỉ nhận hàng cố định gắn vào token, hạn mức số đơn/ngày & `maxOrderSubtotal` (so với `subtotal`), và cờ `allowUsePoints` mặc định `false`.
  - Áp rate limit **theo `tokenId`** tại core API (`60 req/phút/token`, env, áp cho cả gọi REST trực tiếp).
- **Phương án bị loại bỏ:** OAuth 2.1 + Dynamic Client Registration ở Phase 4; bộ 7 scope nhỏ lẻ; cho phép sửa token bằng `PATCH`; chỉ gắn guard chặn đen (blocklist).
- **Hệ quả & Hạn chế đã ghi nhận:** Đơn giản, an toàn mặc định, hoạt động trực tiếp với các MCP client hỗ trợ Bearer header (Cursor, VS Code, Claude Code, Antigravity, MCP Inspector). Các remote connector chỉ hỗ trợ OAuth (Claude.ai/ChatGPT web) hoặc Claude Desktop không hỗ trợ header trực tiếp cần cầu nối (`mcp-remote`) hoặc mở rộng OAuth 2.1 ở phase sau; bảng `agent_tokens` được thiết kế sạch để mở rộng được về sau.

## `ADR-016` — Quy ước Ngày lịch `Asia/Ho_Chi_Minh` (`GMT+7`) cho Care Plan & Hạn mức đơn Agent
- **Trạng thái:** Accepted *(mở rộng `ADR-005`)* | **Phase:** `P4`
- **Bối cảnh:** Care Plan cần trả lời "cây nào đến hạn tưới hôm nay" và Agent Token cần giới hạn "tối đa N đơn/ngày". Nếu dùng UTC, 00:30 sáng giờ Việt Nam vẫn bị tính vào ngày hôm qua; còn nếu lưu cố định cột `next_watering_at` trong DB thì khi người dùng đổi `wateringIntervalDays` giá trị lưu sẽ lệch.
- **Quyết định:**
  - Toàn bộ cột thời gian trong DB giữ nguyên `timestamptz` (UTC).
  - Server chuẩn hóa khái niệm "ngày lịch" theo múi giờ **`Asia/Ho_Chi_Minh` (`GMT+7`)** thông qua pure helper dùng chung cho cả Care Plan (`nextWateringDate <= todayGmt7`) lẫn khung ngày đếm `maxOrdersPerDay` của Agent PAT.
  - Care Plan lưu `last_watered_at` (`timestamptz`, UTC) và tính động `nextWateringDate`, `isDue`, `overdueDays` trong pure service **`CareScheduleService`** (thành phần pure domain service thứ 4, bổ sung cho `ADR-008`).
- **Phương án bị loại bỏ:** Lưu cột `next_watering_at` tĩnh; để client tự truyền `?date=`; dùng cửa sổ trượt 24h UTC.
- **Hệ quả:** Đổi `wateringIntervalDays` có hiệu lực tức thì mà không cần backfill; thống nhất một nguồn thời gian nghiệp vụ duy nhất trên toàn hệ thống.

## `ADR-017` — Tách Standalone `mcp-server/` (Streamable HTTP), Sinh Types từ OpenAPI & Phục vụ `GET /llms.txt`
- **Trạng thái:** Accepted | **Phase:** `P4`
- **Bối cảnh:** Cần mở giao diện MCP cho external AI agents mà không làm phình hay phá vỡ tính thuần REST của `plantshop-api`, đồng thời tránh lệch DTO giữa MCP server và API. Các chuẩn trình duyệt như WebMCP (`navigator.modelContext`) và `/.well-known/mcp.json` vẫn còn thử nghiệm và trùng lặp tool với `mcp-server/`.
- **Quyết định:**
  - Đặt `mcp-server/` làm thư mục độc lập trong cùng repository với `package.json`, `tsconfig.json`, ESLint, Jest, `Dockerfile` và job CI riêng (không dùng npm workspaces).
  - Dùng `@modelcontextprotocol/sdk` với Streamable HTTP (`/mcp`) và `GET /health`; kiểu dữ liệu REST sinh từ `/docs-json` bằng `openapi-typescript` và commit vào `mcp-server/src/generated/`.
  - Hỗ trợ Guest đọc catalog (rate limit theo IP `30 req/phút/IP` tại `mcp-server/`) và Customer PAT chuyển tiếp kèm header `X-MCP-Tool` để `AgentAuditInterceptor` tại core API ghi đúng tên MCP tool.
  - Phục vụ `GET /llms.txt` trực tiếp từ `plantshop-api` (bypass `/api/v1` & `TransformResponseInterceptor`) để luôn khả dụng trong Docker; **cắt bỏ** WebMCP và `/.well-known/mcp.json`.
- **Phương án bị loại bỏ:** Nhúng MCP thành NestJS module trong `plantshop-api`; viết tay song song 2 bộ DTO; chuyển repo sang npm workspaces; triển khai WebMCP & `mcp.json`.
- **Hệ quả:** Tách bạch rõ Core Commerce API và MCP Gateway; giữ 0 thay đổi vào Jest/ESLint root; CI kiểm soát độc lập cả hai service.

## `ADR-018` — Handoff qua Giỏ hàng sẵn có (`CartContext`) & Liên kết nguyên tử `shoppingPlanId` trên `POST /orders`
- **Trạng thái:** Accepted | **Phase:** `P4`
- **Bối cảnh:** `frontend/` đã có sẵn `CartContext` (`localStorage: plantshop_cart_v1`) và `CheckoutPage` hoàn chỉnh (hỗ trợ cả COD, Green Points và bàn giao VNPay). Nếu tạo thêm endpoint `POST /shopping-plans/:id/convert-order` và trang checkout thứ hai sẽ nhân đôi luồng nghiệp vụ và tăng gánh nặng kiểm thử; hơn nữa `paymentUrl` VNPay chỉ trả 1 lần và hết hạn sau 15 phút nên dễ kẹt đơn nếu đi qua hội thoại agent.
- **Quyết định:**
  - **Không** tạo endpoint `convert-order` và **không** tạo trang checkout mới. Trang `/agent/checkout/:planId` (và `/plans`) trên `frontend/` nạp các món của kế hoạch cùng `shoppingPlanId` vào `CartContext` rồi điều hướng sang `CheckoutPage` hiện có để người dùng chỉnh giỏ tự do và thanh toán COD/VNPay.
  - Mở rộng `POST /api/v1/orders` nhận trường tùy chọn `shoppingPlanId` để chuyển `shopping_plans` từ `DRAFT` sang `CONVERTED` (`converted_order_id = order.id`) trong cùng transaction tạo đơn.
  - Đơn **VNPay** luôn phải đặt qua giao diện web; đặt trực tiếp qua Agent PAT (scope `order`) chỉ hỗ trợ **COD**, bắt buộc truyền `shoppingPlanId` đang `DRAFT` và lấy nguyên `items` từ `shopping_plan_items` + địa chỉ cố định từ `agent_tokens`.
- **Phương án bị loại bỏ:** Endpoint `convert-order` riêng; trang checkout riêng; cho Agent gọi đặt đơn VNPay trực tiếp; cho Agent tự truyền địa chỉ/items tự do khi đặt COD.
- **Hệ quả:** Tái sử dụng 100% luồng đặt hàng đã kiểm chứng ở V1; chặn hoàn toàn rủi ro prompt injection giao về địa chỉ lạ hoặc kẹt đơn VNPay.

## `ADR-019` — Trật tự Khóa chống Deadlock cho Agent Order & Migration riêng cho Enum `AGENT_ORDER_PLACED`
- **Trạng thái:** Accepted | **Phase:** `P4`
- **Bối cảnh:** Khi 2 request từ cùng 1 Agent PAT đặt đơn COD đồng thời, cần ngăn vượt `maxOrdersPerDay` và ngăn 2 đơn cùng chuyển 1 plan `DRAFT`, đồng thời không tạo deadlock AB-BA với luồng hủy đơn (khóa `users` → `products`). Ngoài ra, PostgreSQL không cho phép sử dụng giá trị mới thêm bằng `ALTER TYPE ... ADD VALUE` trong cùng một transaction DDL trước khi commit.
- **Quyết định:**
  - Mọi transaction đặt đơn COD bằng Agent PAT bắt buộc khóa theo thứ tự: **`agent_tokens` (`FOR UPDATE`) → `users` (`FOR UPDATE`) → `shopping_plans` (`FOR UPDATE`) → `products` (sort `productId ASC`, atomic `UPDATE ... RETURNING`)**.
  - Ghi audit log chỉ cho thao tác đột biến (`POST`/`PATCH`/`DELETE`) và lỗi `401`/`403`/`429` (fail-safe); thông báo `AGENT_ORDER_PLACED` phát qua event nội bộ `order.placed_by_agent` sau khi commit (fail-safe, cùng mẫu `ADR-010`).
  - Tách thao tác `ALTER TYPE notification_type_enum ADD VALUE IF NOT EXISTS 'AGENT_ORDER_PLACED'` thành **migration riêng** (`AddAgentOrderPlacedNotificationEnum`) với `public readonly transaction = false` trong TypeORM, chạy trước migration tạo bảng Phase 4 (`AddPhase4AgentNativeTables`).
- **Phương án bị loại bỏ:** Gộp `ALTER TYPE ... ADD VALUE` chung transaction với tạo bảng/seed; đếm số đơn/ngày ngoài khóa `agent_tokens`; ghi audit mọi request `GET`.
- **Hệ quả:** Đảm bảo tính nhất quán tuyệt đối dưới concurrency, không deadlock, và migration chạy sạch trên PostgreSQL 16.
