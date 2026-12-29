# Business Rules — E-Commerce Cây Cảnh (PlantShop API)

> **Source of Truth:** [PRD.md](../PRD.md)
> **Tài liệu liên quan:** [functional-requirements.md](./functional-requirements.md) | [non-functional-requirements.md](./non-functional-requirements.md)
> **Mục đích:** Tập trung toàn bộ quy tắc nghiệp vụ bất biến (`BR-001`..`BR-036`), công thức tài chính, ma trận thuộc tính sản phẩm, thuật toán gợi ý, state machine đơn hàng/thanh toán, quy tắc Agent-Native/Shopping Plan/Care Plan và bảng mã lỗi để đảm bảo logic nghiệp vụ nhất quán tuyệt đối xuyên suốt các phiên phát triển.

---

## 1. Quy tắc nền tảng (Core Domain Rules)

### `BR-001` — Định nghĩa "Sản phẩm khả dụng" (Available Product)
- Một sản phẩm được coi là **khả dụng** khi và chỉ khi thỏa mãn đồng thời:
  `product.is_active === true` **AND** `category.is_active === true`.
- **Phạm vi áp dụng bắt buộc:** Mọi luồng phía khách hàng (`GET /products`, `GET /products/:id`, `POST /products/recommend`, gợi ý phụ kiện `US-12`, thêm wishlist `POST /wishlists/:productId`, tạo đơn `POST /orders`, xem review công khai `GET /products/:id/reviews`) **chỉ** được phép thao tác với sản phẩm khả dụng.
- **Ngoại lệ có chủ đích:** `GET /wishlists` vẫn trả về sản phẩm đã trở nên không khả dụng kèm cờ `isAvailable: false` để khách hàng biết và tự xóa (`BR-015`). Các endpoint `/admin/*` luôn truy cập được cả sản phẩm/danh mục đang ẩn.

---

## 2. Quy tắc Tiền tệ, Phí vận chuyển & Điểm thưởng

### `BR-002` — Đơn vị tiền tệ, Giới hạn giá & Snapshot đơn hàng
- Mọi giá trị tiền tệ tính bằng **số nguyên VND** (không dùng số thực dấu phẩy động):
  - `products.price` và `order_items.unit_price`: kiểu `integer`, hợp lệ trong khoảng **`1.000` – `50.000.000` VND**.
  - `orders.subtotal`, `shipping_fee`, `discount_amount`, `total_amount`: kiểu `bigint` (transformer sang `number`) để không tràn `int4` với đơn tối đa 20 dòng × 99 × 50.000.000đ.
- Khi tạo đơn hàng, hệ thống bắt buộc lưu **snapshot** của từng sản phẩm vào `order_items`: `product_name`, `product_type`, `size`, `unit_price`. Mọi thay đổi giá/tên sản phẩm về sau không ảnh hưởng đơn đã tạo.

### `BR-003` — Công thức Phí vận chuyển (`shippingFee`)
- Phí vận chuyển được xét dựa trên **`subtotal` trước khi trừ điểm thưởng**:
  - Nếu `subtotal >= 500000`: `shippingFee = 0` (miễn toàn bộ, kể cả phụ thu cây lớn).
  - Nếu `subtotal < 500000`:
    - Phí cơ bản: `30.000đ`.
    - Phụ thu cây lớn: cộng thêm **`20.000đ` (tối đa 1 lần/đơn)** nếu đơn hàng chứa ít nhất 1 sản phẩm thỏa mãn `productType === 'PLANT' && size === 'LARGE'`.
    - **Lưu ý:** Không áp phụ thu cây lớn cho chậu (`productType === 'POT'`, kể cả `size === 'LARGE'`).

### `BR-004` — Công thức Tiêu điểm thưởng (`greenPoints` — Phase 3)
- Quy đổi: **`1 điểm = 1.000đ`**.
- Hạn mức tiêu điểm tối đa cho mỗi đơn:
  `maxUsedPoints = Math.floor(subtotal / 10000)` (tối đa 1 điểm cho mỗi 10.000đ `subtotal`).
- Validate:
  - Nếu `usedPoints > maxUsedPoints` → trả `400 POINTS_EXCEED_LIMIT`.
  - Nếu `usedPoints > user.greenPoints` → trả `400 POINTS_NOT_ENOUGH`.
- Số tiền giảm giá: `discountAmount = usedPoints * 1000`.
- Không tồn tại bất kỳ hình thức giảm giá / mã khuyến mãi nào khác ngoài điểm thưởng trong V1.
- Ở Phase 1–2, `usedPoints = 0`, `discountAmount = 0`.

### `BR-005` — Công thức Tổng thanh toán (`totalAmount`)
- `subtotal = SUM(item.unitPrice * item.quantity)`
- `totalAmount = subtotal - discountAmount + shippingFee`

### `BR-006` — Công thức Tích điểm thưởng (`earnedPoints` — Phase 3)
- Công thức: `earnedPoints = Math.floor((subtotal - discountAmount) / 20000)` (1 điểm cho mỗi 20.000đ tiền hàng sau giảm giá, **không** tính phí vận chuyển).
- `earnedPoints` được tính và lưu cố định vào `orders.earned_points` ngay lúc tạo đơn.
- Điểm **chỉ** được cộng vào `users.green_points` **đúng 1 lần** khi đơn chuyển từ `SHIPPING` → `DELIVERED` với guard `is_points_awarded = false` (đồng thời đặt `is_points_awarded = true`).

### `BR-007` — Quy tắc Hoàn điểm & Ví dụ kiểm chứng chuẩn
- Hoàn **`100%` số `usedPoints`** trong mọi kịch bản hủy đơn (khách hủy, Admin hủy, IPN báo thất bại, Cron hủy quá hạn).
- **Ví dụ kiểm chứng chuẩn (từ PRD):**
  - `subtotal = 520.000đ`, khách dùng `usedPoints = 50`.
  - `maxUsedPoints = floor(520.000 / 10.000) = 52` (hợp lệ).
  - `discountAmount = 50 * 1.000 = 50.000đ`.
  - `shippingFee = 0đ` (vì `subtotal >= 500.000đ`, xét trước khi trừ điểm).
  - `totalAmount = 520.000 - 50.000 + 0 = 470.000đ`.
  - `earnedPoints = floor(470.000 / 20.000) = 23` điểm.

---

## 3. Quy tắc Danh mục, Sản phẩm & Thuật toán Gợi ý

### `BR-008` — Quy tắc Danh mục (Categories)
- Danh mục là cấu trúc phẳng (1 cấp), không hỗ trợ cha–con.
- `slug` tự động sinh từ `name` (chuyển chữ thường, bỏ dấu tiếng Việt, kebab-case) khi tạo mới và mỗi khi đổi tên. Trùng slug → `409 CATEGORY_SLUG_EXISTS`.
- Ẩn danh mục (`isActive = false`) khiến toàn bộ sản phẩm thuộc danh mục đó lập tức trở thành **không khả dụng** (`BR-001`).
- Cấm xóa cứng danh mục nếu còn bất kỳ sản phẩm nào tham chiếu (`ON DELETE RESTRICT` → `409 CATEGORY_IN_USE`).

### `BR-009` — Enum & Ma trận thuộc tính Sản phẩm theo `productType`
- **Các Enum chuẩn:**
  - `productType`: `PLANT`, `POT`, `SOIL_FERTILIZER`, `MEDICINE`.
  - `size`: `SMALL`, `MEDIUM`, `LARGE` (với `POT`, `size` mang nghĩa "chậu dành cho cây cỡ đó").
  - `lightRequirement`: `LOW_LIGHT (1)` < `MEDIUM_LIGHT (2)` < `BRIGHT_LIGHT (3)`.
  - `careLevel`: `EASY`, `MEDIUM`, `HARD`.
  - `soilType`: `STANDARD`, `WELL_DRAINING`, `MOISTURE_RETAINING`.
- **Ma trận trường theo `productType`** (`—` = không áp dụng; nếu client gửi lên thì service bỏ qua và lưu `null`):

| Trường | `PLANT` | `POT` | `SOIL_FERTILIZER` | `MEDICINE` |
| :--- | :---: | :---: | :---: | :---: |
| `size` | Bắt buộc | Bắt buộc | — | — |
| `soilType` | Bắt buộc | — | Bắt buộc | — |
| `lightRequirement`, `wateringIntervalDays` (1–30), `careLevel`, `isPetFriendly`, `careTips: string[]` (0–20 mục) | Bắt buộc | — | — | — |
| `scientificName` | Tùy chọn | — | — | — |
| `toxicityNote` | Tùy chọn | — | — | Tùy chọn |

- **Bất biến & Vòng đời sản phẩm:**
  - `productType` **không thể thay đổi** sau khi tạo.
  - Sản phẩm mới tạo luôn có `stock = 0`; chỉ thay đổi tồn kho qua `PATCH /admin/products/:id/stock` (`delta` nguyên khác `0`).
  - Khi `PATCH /admin/products/:id`: cấm gửi `stock`, `productType`; cấm gửi `null` để xóa trường bắt buộc của `productType` hiện tại.
  - Không có xóa cứng sản phẩm; ẩn sản phẩm bằng `isActive = false`.
  - `imageKeys`: 1–10 key, không trùng trong cùng 1 sản phẩm (cho phép 2 sản phẩm khác nhau dùng chung key); thứ tự mảng là `sort_order`; khi `PATCH` có `imageKeys` thì thay thế toàn bộ danh sách ảnh.

### `BR-010` — Thuật toán Gợi ý cây cảnh theo không gian sống (`US-10`)
- Thực thi trong pure service `PlantMatchScoringService`.
- **Input:** `{ lightRequirement, hasPets, wateringIntervalDays (1–30) }`.
- **Bước 1 — Lọc cứng:**
  - `productType === 'PLANT'`
  - Sản phẩm khả dụng (`BR-001`)
  - `stock > 0`
  - Nếu `hasPets === true` → bắt buộc `isPetFriendly === true`.
- **Bước 2 — Chấm điểm thang 100:**
  - **Ánh sáng (tối đa 60 điểm)** theo bậc `LOW_LIGHT=1, MEDIUM_LIGHT=2, BRIGHT_LIGHT=3`:
    - Lệch `0` bậc (trùng): **`60` điểm**
    - Lệch `1` bậc: **`30` điểm**
    - Lệch `2` bậc: **`0` điểm**
  - **Chu kỳ tưới (tối đa 40 điểm)** theo `diff = |plant.wateringIntervalDays - user.wateringIntervalDays|`:
    - `diff <= 1`: **`40` điểm**
    - `2 <= diff <= 3`: **`20` điểm**
    - `diff > 3`: **`0` điểm**
  - `matchScore = lightScore + wateringScore`.
- **Bước 3 — Lọc & Sắp xếp:**
  - Loại bỏ mọi cây có `matchScore === 0`.
  - Sắp xếp (tie-break): `matchScore DESC`, `avgRating DESC`, `createdAt DESC`.
  - Trả **tối đa 10** cây.
- **Bước 4 — Giải thích & Cảnh báo:**
  - `reasons: string[]`: các câu mô tả cố định tương ứng mức điểm đạt được (ví dụ: `"Phù hợp ánh sáng"`, `"Chu kỳ tưới gần đúng"`).
  - `warnings: string[]`: nếu cây có `isPetFriendly === false` (chỉ xảy ra khi `hasPets === false`), thêm cảnh báo kèm nội dung `toxicityNote`, hoặc câu mặc định `"Không an toàn cho thú cưng"` nếu `toxicityNote` là `null`.

### `BR-011` — Quy tắc Gợi ý phụ kiện đi kèm (`US-12`)
- Áp dụng trên response của `GET /api/v1/products/:id` qua trường `recommendedAccessories: { pots: [], soils: [] }`:
  - Nếu sản phẩm là `PLANT`:
    - `pots`: tối đa **4** sản phẩm có `productType === 'POT'` và cùng `size` với cây.
    - `soils`: tối đa **4** sản phẩm có `productType === 'SOIL_FERTILIZER'` và cùng `soilType` với cây.
    - Không gợi ý `MEDICINE`.
    - Chỉ lấy sản phẩm khả dụng (`BR-001`) có `stock > 0`, sắp xếp `avgRating DESC, createdAt DESC`.
  - Nếu sản phẩm **không** phải `PLANT`: trả `{ pots: [], soils: [] }`.

---

## 4. Quy tắc Đánh giá, Wishlist & Thông báo

### `BR-012` — Điều kiện & Dữ liệu tạo Đánh giá (`US-13`)
- Mỗi `orderItemId` chỉ được đánh giá tối đa **1 lần** (`UNIQUE(order_item_id)`). Mua cùng 1 sản phẩm ở 2 đơn khác nhau được đánh giá 2 lần.
- `productId` lấy trực tiếp từ bản ghi `order_items`, **không** nhận từ client.
- Điều kiện hợp lệ:
  1. `orderItemId` thuộc đơn của chính user đang đăng nhập (không → `404 ORDER_ITEM_NOT_FOUND`).
  2. Đơn hàng ở trạng thái `DELIVERED` (không → `409 ORDER_NOT_DELIVERED`).
  3. Chưa có review cho `orderItemId` đó (đã có → `409 REVIEW_ALREADY_EXISTS`).
- Ràng buộc dữ liệu:
  - `rating`: số nguyên `1..5`.
  - `tags`: tùy chọn, `0–4` phần tử không trùng lặp, thuộc enum: `PACKAGING_SAFE`, `HEALTHY_ROOTS`, `MATCHES_PHOTO`, `FAST_DELIVERY`.
  - `comment`: tùy chọn, tối đa `1000` ký tự.
- Khách hàng **không** được sửa hoặc xóa review sau khi tạo (Out-of-Scope V1).

### `BR-013` — Trạng thái Review & Tính toán `avgRating` / `ratingCount`
- Review chỉ có đúng 2 trạng thái: `VISIBLE` (mặc định khi tạo) và `HIDDEN`.
- `avgRating` (làm tròn **2 chữ số thập phân**) và `ratingCount` của sản phẩm chỉ tính trên các review có `status === 'VISIBLE'`.
- Khi Admin đổi trạng thái review sang đúng trạng thái hiện tại: trả `200` (idempotent) và không cần tính lại rating.

### `BR-014` — Quy tắc Hiển thị Review công khai
- `GET /api/v1/products/:id/reviews` chỉ trả review `VISIBLE` của sản phẩm khả dụng (`404` nếu sản phẩm không khả dụng), sắp xếp `createdAt DESC`, có phân trang.
- Chỉ hiển thị `fullName` người đánh giá, tuyệt đối không lộ `email`.

### `BR-015` — Quy tắc Wishlist (`US-11`)
- Chỉ cho phép thêm sản phẩm khả dụng vào wishlist (`400 PRODUCT_NOT_AVAILABLE` nếu không khả dụng).
- Thêm trùng hoặc xóa mục không tồn tại đều trả `200` (idempotent).
- `GET /api/v1/wishlists` trả cả sản phẩm đã trở nên không khả dụng, kèm cờ `isAvailable` để user tự xóa.
- Khi sản phẩm có hàng trở lại và hệ thống phát thông báo, entry wishlist **vẫn được giữ nguyên**.

### `BR-016` — Quy tắc Phát thông báo có hàng (`product.restocked`)
- Sự kiện `product.restocked` (`@nestjs/event-emitter`, in-process) chỉ được phát từ endpoint nhập kho của Admin (`PATCH /admin/products/:id/stock`) **sau khi transaction commit**, khi thỏa đồng thời:
  1. `oldStock === 0 && newStock > 0` (với `oldStock = newStock - delta`), **VÀ**
  2. Sản phẩm đang khả dụng (`BR-001`).
- Tạo bản ghi `notifications` (`type = 'BACK_IN_STOCK'`, `metadata = { productId }`, `is_read = false`) cho toàn bộ user đang giữ sản phẩm trong `wishlists`.
- Listener chạy **fail-safe**: nếu xảy ra lỗi chỉ ghi log `ERROR`, không ảnh hưởng response nhập kho.

### `BR-017` — Ngoại lệ hoàn kho khi hủy đơn
- Khi hủy đơn làm tồn kho sản phẩm tăng từ `0` lên `> 0`, hệ thống **cố ý không phát** sự kiện `product.restocked` để tránh gửi thông báo nhiễu cho khách hàng.

---

## 5. Quy tắc Đơn hàng, Thanh toán & State Machine

### `BR-018` — Hằng số VNPay, Thời hạn thanh toán & `paymentUrl`
- Hằng số bắt buộc:
  - `VNPAY_EXPIRE_MINUTES = 15`
  - `VNPAY_CANCEL_GRACE_MINUTES = 5`
- `payment_expires_at`:
  - Đơn `VNPAY`: `createdAt + 15 phút` (`vnp_ExpireDate = paymentExpiresAt`, format theo `GMT+7`).
  - Đơn `COD`: `null`.
- Cron hết hạn chạy mỗi **5 phút**, hủy đơn `VNPAY` đang `PENDING` & `UNPAID` quá `paymentExpiresAt + 5 phút` → thời gian thực tế bị hủy nằm trong khoảng **20–25 phút** sau khi tạo.
- `vnp_TxnRef` = `order.id` bỏ dấu gạch nối (chuỗi 32 ký tự hex).
- `paymentUrl` ký `HMAC-SHA512` và chỉ trả **1 lần duy nhất** trong response `POST /api/v1/orders`. Không hỗ trợ lấy lại `paymentUrl` hay thanh toán lại (mất link thì hủy đơn và đặt mới).

### `BR-019` — Giới hạn đơn VNPay chờ thanh toán
- Mỗi user chỉ được có tối đa **2** đơn `VNPAY` đang ở trạng thái `PENDING` & `UNPAID` cùng lúc.
- Tạo đơn thứ 3 → `409 TOO_MANY_PENDING_PAYMENTS`.
- Việc đếm bắt buộc thực hiện sau khi khóa dòng `users` (`SELECT ... FOR UPDATE`) trong transaction tạo đơn để chống race condition.

### `BR-020` — Ràng buộc dữ liệu tạo đơn & Quyền cập nhật trạng thái
- `items`: từ `1` đến `20` dòng; `quantity` mỗi dòng từ `1` đến `99`; trùng `productId` trong cùng request → `400 DUPLICATE_ORDER_ITEM`.
- `phone`: bắt buộc khớp regex số di động Việt Nam `^(0|\+84)(3|5|7|8|9)\d{8}$`.
- Admin **không** được set `paymentStatus` trực tiếp qua API; `paymentStatus` chỉ thay đổi tự động theo State Machine (`BR-022`) hoặc qua `PATCH /admin/orders/:id/confirm-refund`.

### `BR-021` — Quy tắc Hủy đơn & Lý do hủy
- Enum `cancelledBy`: `CUSTOMER`, `ADMIN`, `SYSTEM`.
- `cancelReason`:
  - `ADMIN`: **bắt buộc**.
  - `CUSTOMER`: tùy chọn.
  - `SYSTEM`: tự động ghi `PAYMENT_FAILED` (IPN thất bại) hoặc `PAYMENT_EXPIRED` (Cron quá hạn).
- Khách hàng chỉ được tự hủy khi đơn đang `PENDING` & `UNPAID`. Đơn VNPay đã `PAID` hoặc đơn đã `CONFIRMED` trở đi khách không tự hủy được (`409 INVALID_ORDER_TRANSITION`), phải liên hệ Admin ngoài hệ thống.
- Khi Admin hủy đơn đang `SHIPPING` (giao thất bại), hệ thống tự hoàn toàn bộ tồn kho; nếu hàng trả về bị hỏng, Admin chủ động điều chỉnh kho giảm xuống bằng `PATCH /admin/products/:id/stock` với `delta` âm.

### `BR-022` — Ma trận chuyển trạng thái Đơn hàng & Thanh toán (State Machine)
- **Enum `orderStatus`:** `PENDING`, `CONFIRMED`, `SHIPPING`, `DELIVERED`, `CANCELLED`.
- **Enum `paymentStatus`:** `UNPAID`, `PAID`, `FAILED`, `EXPIRED`, `REFUND_PENDING`, `REFUNDED`.
- Kiểm tra chuyển trạng thái hợp lệ bằng pure service `OrderStateTransitionGuard`. Mọi chuyển đổi ngoài bảng dưới đây trả `409 INVALID_ORDER_TRANSITION`.
- Mọi tác động kho và điểm **chỉ được thực thi khi câu lệnh `UPDATE` có `affected === 1`**:

| # | Phương thức | Hành động / Tác nhân | Guard điều kiện (`WHERE` — Order / Payment) | Trạng thái đích (Order / Payment) | Tác động Kho & Điểm (khi `affected === 1`) |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | **COD** | Khách đặt hàng | Stock đủ, `usedPoints` đủ | `PENDING` / `UNPAID` | Trừ kho, trừ `usedPoints` |
| 2 | **COD** | Admin duyệt đơn | `PENDING` | `CONFIRMED` / `UNPAID` | Không đổi |
| 3 | **COD** | Admin giao hàng | `CONFIRMED` | `SHIPPING` / `UNPAID` | Không đổi |
| 4 | **COD** | Admin hoàn tất | `SHIPPING` & `isPointsAwarded = false` | `DELIVERED` / `PAID` | Đặt `isPointsAwarded = true`, cộng `earnedPoints` |
| 5 | **COD** | Khách hủy đơn | `PENDING` & `UNPAID` | `CANCELLED` / `UNPAID` | Hoàn kho, hoàn `usedPoints` |
| 6 | **COD** | Admin hủy đơn (kể cả giao thất bại) | (`PENDING` / `CONFIRMED` / `SHIPPING`) & `UNPAID` | `CANCELLED` / `UNPAID` | Hoàn kho, hoàn `usedPoints`, ghi `cancelReason` |
| 7 | **VNPay** | Khách đặt hàng | Stock đủ, `usedPoints` đủ, < 2 đơn chờ | `PENDING` / `UNPAID` | Trừ kho, trừ `usedPoints`, sinh `vnpTxnRef`, trả `paymentUrl` |
| 8 | **VNPay** | IPN báo thành công | `PENDING` & `UNPAID` | `PENDING` / `PAID` | Lưu `vnpTransactionNo`, `vnpPayDate` |
| 9 | **VNPay** | IPN báo thất bại | `PENDING` & `UNPAID` | `CANCELLED` / `FAILED` | Hoàn kho, hoàn `usedPoints` |
| 10 | **VNPay** | Cron hết hạn | `PENDING` & `UNPAID` & quá `paymentExpiresAt + 5p` | `CANCELLED` / `EXPIRED` | Hoàn kho, hoàn `usedPoints` |
| 11 | **VNPay** | Khách hủy đơn | `PENDING` & `UNPAID` | `CANCELLED` / `UNPAID` | Hoàn kho, hoàn `usedPoints` |
| 12 | **VNPay** | Admin hủy đơn chưa trả | `PENDING` & `UNPAID` | `CANCELLED` / `UNPAID` | Hoàn kho, hoàn `usedPoints`, ghi `cancelReason` |
| 13 | **VNPay** | Admin duyệt đơn | `PENDING` & `PAID` | `CONFIRMED` / `PAID` | Không đổi |
| 14 | **VNPay** | Admin giao hàng | `CONFIRMED` & `PAID` | `SHIPPING` / `PAID` | Không đổi |
| 15 | **VNPay** | Admin hủy đơn đã trả (kể cả giao thất bại) | (`PENDING` / `CONFIRMED` / `SHIPPING`) & `PAID` | `CANCELLED` / `REFUND_PENDING` | Hoàn kho, hoàn `usedPoints`, ghi `cancelReason` |
| 16 | **VNPay** | IPN thành công đến muộn | `CANCELLED` & (`UNPAID` hoặc `EXPIRED`) | `CANCELLED` / `REFUND_PENDING` | Lưu `vnpTransactionNo`, `vnpPayDate`, log `ERROR`, trả VNPay `00` |
| 17 | **VNPay** | Admin xác nhận hoàn tiền | `CANCELLED` & `REFUND_PENDING` | `CANCELLED` / `REFUNDED` | Không đổi (ghi nhận đã hoàn tiền thủ công) |
| 18 | **VNPay** | Admin hoàn tất | `SHIPPING` & `PAID` & `isPointsAwarded = false` | `DELIVERED` / `PAID` | Đặt `isPointsAwarded = true`, cộng `earnedPoints` |

---

## 6. Quy tắc Đối soát VNPay (IPN & Return URL)

### `BR-023` — Thứ tự kiểm tra & Bảng `RspCode` VNPay IPN
- Endpoint: `GET /api/v1/payments/vnpay-ipn` (luôn trả HTTP `200` + `{ "RspCode", "Message" }`).
- Thanh toán chỉ được coi là **thành công** khi `vnp_ResponseCode === '00' && vnp_TransactionStatus === '00'`; mọi trường hợp khác tính là **thất bại**.
- Bắt buộc kiểm tra đúng thứ tự ưu tiên sau:

| Thứ tự | Điều kiện kiểm tra | `RspCode` |
| :---: | :--- | :---: |
| 1 | Sai chữ ký HMAC-SHA512 | `97` |
| 2 | Không tìm thấy đơn theo `vnp_TxnRef` | `01` |
| 3 | `vnp_Amount !== totalAmount * 100` | `04` |
| 4 | Đơn khớp 1 dòng IPN trong bảng `BR-022` (#8, #9, #16) → cập nhật thành công | `00` |
| 5 | Đơn đã được xử lý trước đó (IPN lặp lại hoặc trạng thái không khớp dòng nào) | `02` |
| 6 | Lỗi không mong muốn | `99` |

### `BR-024` — Quy tắc VNPay Return URL
- Endpoint: `GET /api/v1/payments/vnpay-return`.
- Chỉ kiểm tra chữ ký HMAC-SHA512 (sai chữ ký → `400 VALIDATION_ERROR`) và trả về `{ orderId, vnpResponseCode, orderStatus, paymentStatus }`.
- **Tuyệt đối không cập nhật DB** ở endpoint này.

---

## 7. Quy tắc Xác thực, Phiên đăng nhập & Liên kết tài khoản

### `BR-025` — Chuẩn hóa Email & Đăng nhập Password
- Email luôn được chuẩn hóa `trim()` + chuyển chữ thường trước khi kiểm tra trùng hoặc truy vấn đăng nhập.
- Mật khẩu dài `8–72` ký tự, hash bằng `bcrypt`.
- Tài khoản tạo qua Google OAuth có `password_hash = null` nếu đăng nhập bằng email/password sẽ nhận `401 INVALID_CREDENTIALS`.

### `BR-026` — Thời hạn Token & Phân biệt Refresh Reuse vs Logout
- `accessToken`: `15m` (JWT stateless). Access token cũ vẫn hợp lệ đến khi hết hạn sau khi logout.
- `refreshToken`: `1d` tính từ lúc đăng nhập hoặc lúc refresh thành công.
- Reuse token đã bị rotate (`revoked_at IS NOT NULL`) → thu hồi toàn bộ phiên đang hoạt động của user và trả `401 TOKEN_REUSE_DETECTED`.
- Gửi lại token đã logout (bản ghi đã bị `DELETE`) → trả `401 INVALID_REFRESH_TOKEN`, **không** thu hồi các phiên khác.

### `BR-027` — Quy tắc Liên kết Google OAuth & Chống Pre-Hijacking (`US-08`, Phase 3)
- Bắt buộc `idToken` hợp lệ và `email_verified === true` (nếu `false` → `401 GOOGLE_EMAIL_NOT_VERIFIED`).
- Thứ tự tìm kiếm & xử lý:
  1. Tìm theo `google_id = sub` → nếu khớp, đăng nhập luôn.
  2. Nếu chưa có, xử lý theo `email` trong **1 transaction**:
     - **Chưa có email:** tạo user mới (`password_hash = null`, `google_id = sub`, `is_email_verified = true`, `role = 'CUSTOMER'`).
     - **Đã có email & `is_email_verified = false` (chống pre-hijacking):** đặt `password_hash = null`, xóa `email_verify_token_hash` & `email_verify_expires_at`, thu hồi toàn bộ `refresh_tokens` cũ của user đó, rồi gán `google_id = sub`, `is_email_verified = true`.
     - **Đã có email & `is_email_verified = true`:** nếu đã gắn `google_id` khác → `409 GOOGLE_ACCOUNT_CONFLICT`; ngược lại giữ nguyên `password_hash` và liên kết `google_id = sub`.

### `BR-028` — Quy tắc Xác thực Email (`US-09`, Phase 3)
- Token xác thực có hiệu lực **24 giờ**, lưu dạng hash trên bảng `users`.
- Xác thực thành công đặt `is_email_verified = true`; gọi lại khi đã xác thực vẫn trả `200` (idempotent). Token sai hoặc hết hạn → `400 INVALID_VERIFY_TOKEN`.
- Trạng thái `is_email_verified = false` **không** chặn khách đặt hàng.

---

## 8. Danh mục Mã lỗi chuẩn (Error Code Registry)

| Nhóm | `errorCode` | HTTP | Phase | Quy tắc kích hoạt & `details` |
| :--- | :--- | :---: | :---: | :--- |
| **Chung** | `VALIDATION_ERROR` | `400` | P1 | Lỗi DTO, `ParseUUIDPipe`, `minPrice > maxPrice`, sai chữ ký `vnpay-return` (`details: [{ field, message }]`) |
| **Chung** | `UNAUTHORIZED` | `401` | P1 | Thiếu hoặc sai/hết hạn `accessToken` |
| **Chung** | `FORBIDDEN` | `403` | P1 | Role không đủ quyền (ví dụ: ADMIN gọi endpoint của CUSTOMER hoặc ngược lại) |
| **Chung** | `NOT_FOUND` | `404` | P1 | Tài nguyên không tồn tại, sản phẩm không khả dụng trên public API, hoặc truy cập đơn/thông báo của user khác |
| **Chung** | `TOO_MANY_REQUESTS` | `429` | P1 | Vượt `10 req/phút/IP` tại `POST /auth/login` hoặc `POST /auth/register` |
| **Chung** | `INTERNAL_SERVER_ERROR` | `500` | P1 | Lỗi không mong muốn phía server (ẩn stack trace) |
| **Auth** | `EMAIL_ALREADY_EXISTS` | `409` | P1 | Email đã tồn tại khi đăng ký |
| **Auth** | `INVALID_CREDENTIALS` | `401` | P1 | Sai email/mật khẩu hoặc tài khoản OAuth chưa có `passwordHash` |
| **Auth** | `INVALID_REFRESH_TOKEN` | `401` | P1 | Refresh token không tồn tại, đã hết hạn hoặc đã logout |
| **Auth** | `TOKEN_REUSE_DETECTED` | `401` | P1 | Refresh token đã bị rotate trước đó được sử dụng lại (đã thu hồi toàn bộ phiên user) |
| **Auth** | `GOOGLE_EMAIL_NOT_VERIFIED` | `401` | P3 | Google `idToken` có `email_verified = false` |
| **Auth** | `GOOGLE_ACCOUNT_CONFLICT` | `409` | P3 | Email đã xác thực đang liên kết với một `google_id` khác |
| **Auth** | `INVALID_VERIFY_TOKEN` | `400` | P3 | Token xác thực email sai hoặc quá hạn 24h |
| **Catalog** | `CATEGORY_IN_USE` | `409` | P1 | Xóa danh mục đang có sản phẩm tham chiếu |
| **Catalog** | `CATEGORY_SLUG_EXISTS` | `409` | P1 | Trùng `slug` khi tạo/đổi tên danh mục |
| **Catalog** | `STOCK_WOULD_BE_NEGATIVE` | `409` | P1 | Điều chỉnh `delta` khiến `stock + delta < 0` |
| **Upload** | `INVALID_IMAGE_KEY` | `400` | P1 | Key ảnh sai regex `^products/<uuid>\.(jpg\|png\|webp)$` hoặc file không tồn tại trên volume |
| **Upload** | `INVALID_FILE_TYPE` | `400` | P1 | Magic bytes file không phải JPEG/PNG/WebP |
| **Upload** | `FILE_TOO_LARGE` | `400` | P1 | Dung lượng file vượt quá 5MB |
| **Order** | `DUPLICATE_ORDER_ITEM` | `400` | P1 | Trùng `productId` trong cùng request tạo đơn |
| **Order** | `PRODUCT_NOT_AVAILABLE` | `400` | P1 | Sản phẩm không khả dụng khi đặt hàng hoặc thêm wishlist (`details: { "productId": ... }`) |
| **Order** | `INSUFFICIENT_STOCK` | `409` | P1 | Không đủ tồn kho khi đặt hàng (`details: { "productId": ... }`) |
| **Order** | `INVALID_ORDER_TRANSITION` | `409` | P1 | Chuyển trạng thái đơn / hoàn tiền không khớp bảng `BR-022` |
| **Order** | `TOO_MANY_PENDING_PAYMENTS` | `409` | P2 | User đã có 2 đơn VNPay `PENDING/UNPAID` |
| **Points** | `POINTS_NOT_ENOUGH` | `400` | P3 | `usedPoints > user.greenPoints` |
| **Points** | `POINTS_EXCEED_LIMIT` | `400` | P3 | `usedPoints > Math.floor(subtotal / 10000)` |
| **Review** | `ORDER_ITEM_NOT_FOUND` | `404` | P2 | `orderItemId` không tồn tại hoặc không thuộc đơn của user |
| **Review** | `ORDER_NOT_DELIVERED` | `409` | P2 | Đơn hàng chưa ở trạng thái `DELIVERED` |
| **Review** | `REVIEW_ALREADY_EXISTS` | `409` | P2 | `orderItemId` đã có đánh giá |
| **Agent** | `INVALID_AGENT_TOKEN` | `401` | P4 | Agent PAT không tồn tại, đã bị thu hồi hoặc đã hết hạn |
| **Agent** | `AGENT_SCOPE_DENIED` | `403` | P4 | Route không gắn `@AgentScope` (mặc định chặn) hoặc PAT thiếu scope yêu cầu |
| **Agent** | `AGENT_TOKEN_LIMIT_REACHED` | `409` | P4 | User đã có tối đa `5` Agent PAT đang hoạt động |
| **Agent** | `EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER` | `403` | P4 | Tạo PAT bật scope `order` khi `isEmailVerified = false` |
| **Agent** | `AGENT_PAYMENT_METHOD_NOT_ALLOWED` | `403` | P4 | Agent đặt đơn trực tiếp với `paymentMethod !== 'COD'` |
| **Agent** | `AGENT_POINTS_NOT_ALLOWED` | `403` | P4 | Agent gửi `usedPoints > 0` khi `token.allowUsePoints = false` |
| **Agent** | `AGENT_ORDER_AMOUNT_EXCEEDED` | `403` | P4 | `subtotal` vượt quá `token.maxOrderSubtotal` |
| **Agent** | `AGENT_DAILY_ORDER_LIMIT_EXCEEDED` | `429` | P4 | Token đã đạt `maxOrdersPerDay` trong ngày lịch `GMT+7` |
| **Agent** | `AGENT_ORDER_CANCEL_FORBIDDEN` | `403` | P4 | Agent cố hủy đơn của cùng user nhưng không do chính token này tạo |
| **Plan** | `DUPLICATE_PLAN_ITEM` | `400` | P4 | Trùng `productId` trong cùng một `shopping_plans` |
| **Plan** | `SHOPPING_PLAN_NOT_DRAFT` | `409` | P4 | Sửa, lưu trữ (khi đã `CONVERTED`) hoặc tạo đơn từ plan không ở trạng thái `DRAFT` |
| **Care** | `CARE_PLAN_PLANT_ONLY` | `400` | P4 | Tạo Care Plan từ sản phẩm có `productType !== 'PLANT'` |

---

## 9. Quy tắc Agent-Native, Shopping Plan & Care Plan (Phase 4)

### `BR-029` — Vòng đời, Số lượng & Tính bất biến của Agent Token (PAT)
- Chỉ tài khoản có `role === 'CUSTOMER'` được tạo và sử dụng Agent PAT (`ADMIN` → `403 FORBIDDEN`).
- Mỗi user có tối đa **`5`** PAT đang hoạt động (`revoked_at IS NULL AND expires_at > NOW()`); tạo token thứ 6 → `409 AGENT_TOKEN_LIMIT_REACHED`.
- Thời hạn token chọn từ tập cố định: **`7`**, **`30`**, hoặc **`90` ngày** tính từ lúc tạo (không hỗ trợ token không hết hạn).
- **Bất biến:** Không có API sửa scope, hạn mức hay địa chỉ của token sau khi tạo; muốn thay đổi phải thu hồi (`DELETE /agent-tokens/:id`) và tạo token mới.
- 3 scope hợp lệ: `read`, `plan`, `order` (bắt buộc chọn tối thiểu 1 scope, không trùng lặp). Raw token (`ps_pat_...`) chỉ trả **1 lần duy nhất** lúc tạo.

### `BR-030` — Điều kiện kích hoạt Scope `order` & Trần hạn mức hệ thống
- Khi PAT có chứa scope `order`, bắt buộc thỏa đồng thời:
  1. `user.isEmailVerified === true` (chưa xác thực → `403 EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER`).
  2. Khai báo đủ thông tin địa chỉ nhận hàng cố định gắn với token: `shippingReceiverName` (2–100 ký tự), `shippingPhone` (regex VN `^(0|\+84)(3|5|7|8|9)\d{8}$`), `shippingAddress` (5–500 ký tự).
  3. `maxOrdersPerDay`: mặc định `AGENT_DEFAULT_MAX_ORDERS_PER_DAY` (`3`), hợp lệ trong `[1 .. AGENT_HARD_MAX_ORDERS_PER_DAY]` (trần cứng mặc định `10`, cấu hình env).
  4. `maxOrderSubtotal`: mặc định `AGENT_DEFAULT_MAX_ORDER_SUBTOTAL` (`2.000.000` VND), hợp lệ trong `[1.000 .. AGENT_HARD_MAX_ORDER_SUBTOTAL]` (trần cứng mặc định `5.000.000` VND, cấu hình env).
  5. `allowUsePoints`: boolean, mặc định `false`.
- Nếu PAT **không** chứa scope `order`: không được gửi `allowUsePoints = true`, `maxOrdersPerDay`, `maxOrderSubtotal` hoặc các trường `shipping*` (`400 VALIDATION_ERROR`).

### `BR-031` — Nguyên tắc Mặc định chặn (Default-Deny) & Bảng phân bổ 3 Scopes
- Mọi endpoint không gắn `@AgentScope(...)` đều từ chối Agent PAT với `403 AGENT_SCOPE_DENIED`.
- **Ánh xạ chính xác 3 Scopes:**
  - `read`: `GET /users/me`, `GET /orders`, `GET /orders/:id`, `GET /wishlists`, `GET /notifications`, `GET /shopping-plans`, `GET /shopping-plans/:id`, `GET /shopping-plans/:id/checkout-preview`, `GET /care-plans`, `GET /care-plans/due`, `GET /care-plans/:id`.
  - `plan`: `POST /shopping-plans`, `PATCH /shopping-plans/:id`, `PATCH /shopping-plans/:id/archive`, `POST /wishlists/:productId`, `DELETE /wishlists/:productId`, `PATCH /notifications/:id/read`, `POST /care-plans`, `PATCH /care-plans/:id`, `DELETE /care-plans/:id`, `POST /care-plans/:id/logs`.
  - `order`: `POST /orders` (chỉ COD từ `DRAFT` plan), `PATCH /orders/:id/cancel` (chỉ đơn do chính token đó tạo).
- **Nhóm cấm PAT tuyệt đối (không gắn `@AgentScope`):** `/auth/*`, `/agent-tokens*`, `POST /reviews`, `/admin/*`, `/uploads/*`, `/payments/*`.

### `BR-032` — Quy tắc Shopping Plan, Báo giá Handoff & Chuyển đổi `CONVERTED`
- Enum `ShoppingPlanStatus`: `DRAFT`, `CONVERTED`, `ARCHIVED`.
- `items`: `1–20` dòng, `quantity` `1–99`, không trùng `productId` (`400 DUPLICATE_PLAN_ITEM`), mọi `productId` lúc tạo/sửa phải là sản phẩm khả dụng (`400 PRODUCT_NOT_AVAILABLE`).
- Chỉ plan `DRAFT` được sửa (`PATCH`) hoặc chuyển thành đơn hàng; thao tác trên plan khác `DRAFT` trả `409 SHOPPING_PLAN_NOT_DRAFT`.
- `PATCH /shopping-plans/:id/archive`: `DRAFT -> ARCHIVED`; gọi lặp khi đã `ARCHIVED` trả `200` (idempotent); đang `CONVERTED` → `409 SHOPPING_PLAN_NOT_DRAFT`.
- `GET /shopping-plans/:id/checkout-preview`: **không trừ kho**, đọc giá & tồn kho mới nhất, gọi `OrderPricingService` tính giá, gắn `availabilityStatus` (`OK` | `INSUFFICIENT_STOCK` | `NOT_AVAILABLE`) cho từng dòng và trả `handoffUrl = "${FRONTEND_BASE_URL}/agent/checkout/${id}"`.
- Khi `POST /orders` mang `shoppingPlanId`: chuyển `DRAFT -> CONVERTED` và gán `converted_order_id = order.id` **trong cùng transaction đặt hàng** (`affected === 1`, sai → rollback & `409 SHOPPING_PLAN_NOT_DRAFT`). Với Web (JWT), khách được sửa giỏ hàng tự do trước khi đặt nên `items` đơn không bắt buộc khớp `shopping_plan_items`.

### `BR-033` — Quy tắc Đặt & Hủy đơn COD trực tiếp qua Agent
- **Phương thức thanh toán:** Chỉ chấp nhận `COD` (`VNPAY` → `403 AGENT_PAYMENT_METHOD_NOT_ALLOWED`).
- **Nguồn dữ liệu đơn hàng:** Bắt buộc gửi `shoppingPlanId` đang `DRAFT`; cấm gửi `items`, `receiverName`, `phone`, `address` (`400 VALIDATION_ERROR`). Server nạp nguyên `items` từ `shopping_plan_items` và thông tin nhận hàng cố định từ `agent_tokens`.
- **Kiểm tra hạn mức giá trị:** So sánh **`subtotal`** (tổng tiền hàng trước trừ điểm, chưa phí vận chuyển) với `token.maxOrderSubtotal`; nếu `subtotal > token.maxOrderSubtotal` → `403 AGENT_ORDER_AMOUNT_EXCEEDED`. Tiêu điểm không giúp agent vượt hạn mức giá trị hàng hóa.
- **Kiểm tra hạn mức số đơn/ngày:** Đếm toàn bộ bản ghi `orders` có `created_by_agent_token_id = token.id` với `created_at` nằm trong ngày lịch `Asia/Ho_Chi_Minh` (`GMT+7`) hiện tại (bao gồm cả đơn đã hủy để ngăn lách hạn mức); nếu `count >= token.maxOrdersPerDay` → `429 AGENT_DAILY_ORDER_LIMIT_EXCEEDED`.
- **Tiêu Green Points:** Nếu `usedPoints > 0` mà `token.allowUsePoints === false` → `403 AGENT_POINTS_NOT_ALLOWED`. Khi `allowUsePoints === true`, áp dụng đầy đủ `BR-004`..`BR-007`.
- **Hủy đơn qua PAT:** Chỉ được hủy khi `order.created_by_agent_token_id === currentToken.id` và thỏa `BR-021`/`BR-022` (`PENDING & UNPAID`). Đơn thuộc user nhưng tạo từ Web hoặc từ token khác → `403 AGENT_ORDER_CANCEL_FORBIDDEN`; đơn thuộc user khác → `404 NOT_FOUND`.

### `BR-034` — Sự kiện Thông báo Đơn đặt bởi Agent (`order.placed_by_agent`)
- Chỉ phát từ `POST /api/v1/orders` **sau khi transaction đặt đơn bởi Agent PAT commit**.
- Listener trong `NotificationsModule` (fail-safe, lỗi chỉ log `ERROR`) tạo thông báo `type = 'AGENT_ORDER_PLACED'` với `metadata = { orderId, tokenId, tokenName, totalAmount }`.

### `BR-035` — Quy tắc Care Plan & Công thức Tính hạn tưới `GMT+7` (Pull-based)
- **Nguồn tạo:** Truyền đúng **1 trong 2**: `orderItemId` (thuộc đơn `DELIVERED` của user) **HOẶC** `productId` (bất kỳ sản phẩm tồn tại trong `products`, kể cả `is_active = false`). Sản phẩm gốc bắt buộc có `productType === 'PLANT'` (khác → `400 CARE_PLAN_PLANT_ONLY`).
- **Mỗi bản ghi = 1 cây/chậu:** Cho phép tạo nhiều Care Plan cho cùng `productId` hoặc cùng `orderItemId`. Copy snapshot lúc tạo (`wateringIntervalDays` 1–30, `careTips`, `lightNote`, `nickname`).
- **Hành động & Hạn tưới:** Enum `CareActionType`: `WATER`, `FERTILIZE`, `PRUNE`, `MIST`, `NOTE`. **Chỉ `WATER` có hạn**; 4 loại còn lại chỉ lưu nhật ký `care_logs`.
- **Công thức `CareScheduleService` (Pure Service):**
  - Lưu `last_watered_at` (`timestamptz`, UTC). Không lưu cột `next_watering_at` cố định để khi user đổi `wateringIntervalDays` thì hạn tưới tự tính lại ngay.
  - Quy đổi `last_watered_at` sang ngày lịch `lastWateredDate` theo `Asia/Ho_Chi_Minh` (`GMT+7`); nếu `last_watered_at` là `null` thì dùng ngày tạo `created_at` quy đổi `GMT+7` (hoặc coi là đến hạn ngay nếu chưa từng tưới — quy ước chuẩn: khi tạo mới mặc định `lastWateredAt = NOW()`, nếu user truyền `null` tường minh thì `isDue = true`, `overdueDays = 0`, `nextWateringDate = todayGmt7`).
  - Khi `lastWateredAt != null`: `nextWateringDate = addDays(lastWateredDateGmt7, wateringIntervalDays)`.
  - So với `todayGmt7`: `isDue = (nextWateringDate <= todayGmt7)`, `overdueDays = Math.max(0, diffCalendarDays(todayGmt7, nextWateringDate))`.
  - Khi ghi `POST /care-plans/:id/logs` với `actionType = 'WATER'`: nếu `lastWateredAt === null || performedAt > lastWateredAt`, cập nhật `care_plans.last_watered_at = performedAt` trong cùng transaction.

### `BR-036` — Cô lập sở hữu tài nguyên Phase 4
- Theo `ADR-013`, mọi thao tác truy cập `agent_tokens/:id`, `shopping_plans/:id` (và sub-routes), `care_plans/:id` (và sub-routes) thuộc về user khác đều trả **`404 NOT_FOUND`**, không trả `403`.
