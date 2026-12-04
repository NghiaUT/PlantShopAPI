# Đặc Tả Yêu Cầu & Thiết Kế Hệ Thống (E-Commerce Cây Cảnh)

## 1. Định hướng & Kiến trúc tổng quan

- **Mục tiêu sản phẩm:** Các User Story cần vượt khỏi một ứng dụng CRUD thuần túy, tập trung nâng cao trải nghiệm mua hàng và giải quyết nỗi lo lớn nhất của người dùng: _"Mình có làm chết cây không?"_
- **Tech Stack:** `NestJS` + `TypeORM` + `PostgreSQL`
- **Mức độ ưu tiên (Priority):**
  - `M` — Must have
  - `S` — Should have
  - `C` — Could have
- **Định nghĩa vai trò:**
  - `Guest`: Người dùng chưa đăng nhập.
  - `Customer`: Người dùng sau khi đã đăng ký tài khoản.
  - `User`: Gọi chung cho cả `Customer` và `Admin`.

---

## 2. Danh sách User Stories

### 2.1. Nhóm Khách hàng (Guest / Customer / User)

| ID        | Vai trò         | User Story                                                                                                                                                            | Tiêu chí chấp nhận (Acceptance Criteria)                                                                                                                                                                                                                                                                                   | Priority |
| :-------- | :-------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------: |
| **US-01** | Guest           | Tôi muốn đăng ký tài khoản bằng email và mật khẩu để có thể đặt mua cây.                                                                                              | Email không trùng lặp; mật khẩu được hash (`bcrypt`); trả về thông tin user cơ bản (không lộ password).                                                                                                                                                                                                                    |    M     |
| **US-02** | User            | Tôi muốn đăng nhập, làm mới phiên làm việc và đăng xuất an toàn.                                                                                                      | Nhận cặp `accessToken` + `refreshToken`; dùng refresh token cũ đổi được cặp mới (rotation) và thu hồi token khi logout.                                                                                                                                                                                                    |    M     |
| **US-03** | Guest           | Tôi muốn tìm kiếm và lọc danh sách sản phẩm theo nhiều tiêu chí để tìm sản phẩm hợp với nhu cầu.                                                                      | Hỗ trợ tìm theo tên/tên khoa học; lọc theo danh mục, khoảng giá, ánh sáng, độ khó chăm, pet-friendly; có phân trang offset (trong trường hợp tìm kiếm cây).                                                                                                                                                                |    M     |
| **US-04** | Guest           | Tôi muốn xem chi tiết một cây cảnh, các đánh giá, kèm hướng dẫn chăm sóc và tình trạng tồn kho.                                                                       | Hiển thị đầy đủ mô tả, các đánh giá của người đã mua, thông số chăm sóc, danh sách ảnh, giá bán và số lượng stock hiện có.                                                                                                                                                                                                 |    M     |
| **US-05** | Customer        | Tôi muốn tạo đơn đặt hàng một hoặc nhiều loại cây cùng lúc và biết rõ tổng tiền kèm phí ship, đi kèm nhập thông tin SĐT, địa chỉ nhận hàng và phương thức thanh toán. | Kiểm tra đủ tồn kho cho tất cả item, tính đúng tổng tiền + phí ship, trừ tồn kho và tạo đơn hàng trong một transaction (hỗ trợ mặc định là COD).                                                                                                                                                                           |    M     |
| **US-06** | Customer        | Tôi muốn xem lịch sử đơn hàng của cá nhân và hủy đơn nếu chưa được xác nhận.                                                                                          | Chỉ xem được đơn của chính mình (có phân trang); hủy đơn ở trạng thái `PENDING` sẽ chuyển sang `CANCELLED` và hoàn tồn kho.                                                                                                                                                                                                |    M     |
| **US-07** | Customer        | Tôi muốn có thể trả tiền đơn hàng thông qua VNPay.                                                                                                                    | Hệ thống tích hợp với VNPay, đảm bảo luồng thanh toán thực hiện đúng và không trừ tiền khi transaction failed.                                                                                                                                                                                                             |    S     |
| **US-08** | Guest           | Tôi muốn có thể đăng nhập vào hệ thống bằng tài khoản Google Account của mình.                                                                                        | Tích hợp OAuth 2.0. Nếu chưa có tài khoản với email này thì tạo mới tương ứng; nếu đã có thì cập nhật thêm phương thức đăng nhập.                                                                                                                                                                                          |    C     |
| **US-09** | Customer        | Tôi muốn hệ thống có thể xác thực được email của tôi.                                                                                                                 | Hệ thống gửi email xác thực để xác thực thông tin tài khoản.                                                                                                                                                                                                                                                               |    C     |
| **US-10** | Customer, Guest | Tôi muốn nhập tình trạng của không gian hiện tại và nhận được các mẫu cây trồng gợi ý phù hợp.                                                                        | Khách hàng nhập input dạng tham số có cấu trúc, ví dụ `{ "sunlight": "LOW_LIGHT", "hasPets": true, "wateringIntervalDays": 5 }`, hệ thống trả về kết quả theo thuật toán chấm điểm trọng số (có thể kèm theo `survivalReason`).                                                                                            |    M     |
| **US-11** | Customer        | Tôi muốn thêm các mẫu cây yêu thích (out of stock) vào wishlist và nhận thông báo khi có hàng trở lại.                                                                | Chỉ khi Admin cập nhật tồn kho sản phẩm (không phải người dùng hủy đơn hoàn stock), hệ thống tự động bắn sự kiện để tạo thông báo trong `notifications` của những người dùng đó.                                                                                                                                           |    S     |
| **US-12** | Customer, Guest | Khi xem chi tiết một mẫu cây, tôi muốn có thêm các mẫu đất trồng hay chậu cây gợi ý hiển thị kèm theo.                                                                | Mở rộng cột `productType` (`PLANT`, `POT`, `SOIL_FERTILIZER`, `MEDICINE`). Khi gọi `GET /products/:id` (ví dụ xem một cây size `MEDIUM`), API trả về thêm trường `recommendedAccessories` gồm các mẫu chậu size `MEDIUM` và túi đất trồng phù hợp (chỉ áp dụng khi `:id` là `PLANT`), giúp tăng giá trị đơn hàng tự nhiên. |    S     |
| **US-13** | Customer        | Tôi muốn tạo các đánh giá cho các cây đã mua, gắn thẻ cho tình trạng thực tế của đơn hàng.                                                                            | Chỉ được đánh giá khi phát sinh đơn hàng đã giao (`DELIVERED`), chấm 1–5 sao, có thể gắn các tag nhanh như _"Đóng gói chống sốc kỹ"_, _"Cây khỏe, rễ đẹp"_. Tự động cập nhật `avgRating` trên bảng `products`.                                                                                                             |    S     |
| **US-14** | Customer        | Tôi muốn có cơ chế thưởng điểm khi mua sắm và tiêu điểm cho các lần mua tiếp theo.                                                                                    | Khách hàng được thưởng `greenPoints` khi mua hàng và tiêu `greenPoints` khi tạo đơn hàng để nhận ưu đãi (1.000đ ~ tối đa 10%). Chống cộng điểm hai lần khi Admin nhấn `DELIVERED` lặp lại.                                                                                                                                 |    C     |

### 2.2. Nhóm Quản trị viên (Admin)

| ID        | Vai trò | User Story                                                              | Tiêu chí chấp nhận (Acceptance Criteria)                                                                                              | Priority |
| :-------- | :------ | :---------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------ | :------: |
| **US-15** | Admin   | Tôi muốn upload hình ảnh thực tế của sản phẩm lên hệ thống.             | Chỉ Admin được upload; chặn file sai định dạng hoặc vượt quá dung lượng quy định; trả về đường dẫn ảnh truy cập được.                 |    M     |
| **US-16** | Admin   | Tôi muốn thêm mới và cập nhật thông tin, giá bán, tồn kho của sản phẩm. | Validate dữ liệu đầu vào chặt chẽ; cập nhật được giá, trạng thái kinh doanh (`isActive: boolean`) và nhập thêm tồn kho.               |    M     |
| **US-17** | Admin   | Tôi muốn duyệt và cập nhật trạng thái xử lý các đơn hàng của khách.     | Chuyển trạng thái hợp lệ (`PENDING -> CONFIRMED -> SHIPPING -> DELIVERED`), chặn chuyển ngược trạng thái đã hủy/hoàn tất.             |    M     |
| **US-18** | Admin   | Tôi muốn xem tất cả các Review và có thể xóa các review spam, vi phạm.  | Chuyển trạng thái các Review sang `ARCHIVED` hoặc `HIDDEN`.                                                                           |    S     |
| **US-19** | Admin   | Tôi có thể quản lý danh mục: thêm mới, sửa, xóa các danh mục hiện tại.  | Admin thêm, sửa, xóa danh mục hàng. Các danh mục đang có mặt hàng tham chiếu (`isActive: boolean`) thì không được phép xóa (báo lỗi). |    M     |

---

## 3. Các quy tắc nghiệp vụ chốt sớm

### 3.1. Điểm thưởng (`greenPoints`)

- Tuyệt đối **không** cộng `greenPoints` lúc tạo đơn; chỉ cộng khi Admin chuyển trạng thái đơn sang `DELIVERED`.
- **Quy tắc tích điểm:** Lấy `5%` giá trị hàng hóa (`subtotal - discountAmount`, không bao gồm phí vận chuyển), quy đổi `1.000đ = 1 điểm`.
- **Quy tắc tiêu điểm:** `1 điểm = 1.000đ` cho đơn tiếp theo, giảm giá tối đa `10%` giá trị đơn hiện tại.
- Không có hình thức giảm giá nào khác ngoài tích điểm.
- **Chống cộng điểm trùng lặp:** Thêm cờ `isPointsAwarded` (mặc định `false`) cho bảng `orders`, kết hợp câu lệnh atomic update trước khi cộng điểm vào `users.greenPoints`:
  ```sql
  UPDATE orders
  SET status = 'DELIVERED', is_points_awarded = true
  WHERE id = :id AND status = 'SHIPPING' AND is_points_awarded = false;
  ```

### 3.2. Sản phẩm, Cẩm nang chăm sóc & Gợi ý

- **Phân biệt loại sản phẩm:**
- `US-10` chỉ trả về cây (`productType = 'PLANT'`), không trả về đất, chậu, phụ kiện.
- `US-12` chỉ gợi ý phụ kiện (`POT`, `SOIL_FERTILIZER`, `MEDICINE`) và ghép theo `plant.size` cùng `plant.soilType`.

- **Cấu trúc cẩm nang chăm sóc cây:** Thay vì một `description` dài, chia thành các trường có cấu trúc:
- `lightRequirement`
- `wateringIntervalDays`
- `careLevel`
- `isPetFriendly`
- `toxicityNote` (cảnh báo nếu cây có độc với chó/mèo)
- `careTips` (mảng các lưu ý tránh úng rễ/cháy lá)

- **Thuật toán gợi ý cây (`US-10`):**
- **Lọc cứng trước khi chấm điểm:** `productType = 'PLANT'`, `isActive = true`; nếu `hasPets === true` thì bắt buộc `isPetFriendly = true`.
- **Thang điểm 100:**
- **Ánh sáng (60 điểm):** Trùng khớp = `60`, lệch 1 bậc = `30`, lệch 2 bậc = `0`.
- **Chu kỳ tưới (40 điểm):** `|plantDays - userDays| <= 1` = `40`, lệch 2–3 ngày = `20`, lệch > 3 ngày = `0`.

- **Output:** `matchScore`, `reasons`, `warnings`.

- **Thông báo có hàng (`US-11`):** Chỉ bắn thông báo khi tồn kho chuyển từ `0` sang `> 0` (từ hành động cập nhật của Admin).

### 3.3. Đơn hàng, Vận chuyển & Thanh toán (VNPay)

- **Công thức phí vận chuyển:**
- `subtotal >= 500.000đ` → `0đ` (miễn phí).
- Phí cơ bản: `30.000đ`.
- Phụ thu cây lớn: `+20.000đ` nếu đơn hàng có cây size `LARGE`.

- **Trạng thái đơn hàng (`orderStatus`):** `PENDING -> CONFIRMED -> SHIPPING -> DELIVERED` và `PENDING / CONFIRMED -> CANCELLED`. Mọi thao tác chuyển trạng thái đều phải kiểm tra trạng thái hợp lệ.
- **Trạng thái thanh toán (`paymentStatus`):** `UNPAID -> PAID / FAILED / EXPIRED` (và `REFUND_PENDING` khi phát sinh hoàn tiền).
- **Đối soát & xử lý VNPay (`US-07`):**
- Lưu trực tiếp 2 cột `vnpTransactionNo` và `vnpPayDate` trong bảng `orders` phục vụ đối soát cho luồng `GET /payments/vnpay-ipn`.
- IPN phải xử lý **idempotent**, kiểm tra chữ ký bảo mật và đối chiếu chính xác số tiền.
- Đơn VNPay hết hạn sau `15 phút` sẽ tự động hủy và hoàn tồn kho.
- **Trường hợp khách đóng tab thanh toán giữa chừng:** Cho phép khách hủy đơn cũ để tạo đơn mới, hoặc chờ `20 phút` để cron job tự động dọn đơn hết hạn.
- **Hủy đơn đã thanh toán:** Khách không được tự hủy đơn sau khi đã `PAID` qua VNPay; chỉ Admin có quyền hủy kèm lý do (khách liên hệ Admin để được hỗ trợ).
- **IPN về muộn sau khi đơn đã hủy:** Nếu IPN báo thành công trên đơn đã ở trạng thái `CANCELLED`, cập nhật `paymentStatus = REFUND_PENDING`, đồng thời vẫn trả mã thành công cho VNPay để tránh retry.

### 3.4. Đánh giá (`Review`)

- `reviewStatus`: `VISIBLE -> HIDDEN`, `VISIBLE -> ARCHIVED`.
- Giới hạn mỗi cặp `(orderItemId, productId)` chỉ được có **1 đánh giá duy nhất**.
- Tự động tính toán lại `avgRating` và `ratingCount` khi Admin xóa hoặc ẩn đánh giá.

---

## 4. State Machine (Ma trận chuyển trạng thái đơn hàng)

| Phương thức | Hành động / Tác nhân   | Guard điều kiện (`WHERE` - Order / Payment)     | Trạng thái đích (Order / Payment) | Tác động Kho & Điểm                             |
| ----------- | ---------------------- | ----------------------------------------------- | --------------------------------- | ----------------------------------------------- |
| **COD**     | Khách đặt hàng         | Stock đủ, `usedPoints` đủ                       | `PENDING` / `UNPAID`              | Trừ kho, trừ `usedPoints`                       |
| **COD**     | Admin duyệt đơn        | `PENDING`                                       | `CONFIRMED` / `UNPAID`            | Không đổi                                       |
| **COD**     | Admin giao hàng        | `CONFIRMED`                                     | `SHIPPING` / `UNPAID`             | Không đổi                                       |
| **COD**     | Admin hoàn tất         | `SHIPPING` & `isPointsAwarded = false`          | `DELIVERED` / `PAID`              | Cộng `earnedPoints`                             |
| **COD**     | Khách hủy đơn          | `PENDING` & `UNPAID`                            | `CANCELLED` / `UNPAID`            | Hoàn kho, hoàn `usedPoints`                     |
| **COD**     | Admin hủy đơn          | (`PENDING` hoặc `CONFIRMED`) & `UNPAID`         | `CANCELLED` / `UNPAID`            | Hoàn kho, hoàn `usedPoints`                     |
| **VNPay**   | Khách đặt hàng         | Stock đủ, `usedPoints` đủ                       | `PENDING` / `UNPAID`              | Trừ kho, trừ `usedPoints`                       |
| **VNPay**   | IPN báo thành công     | `PENDING` & `UNPAID`                            | `PENDING` / `PAID`                | Lưu `vnpTransactionNo`, `vnpPayDate`            |
| **VNPay**   | IPN báo thất bại       | `PENDING` & `UNPAID`                            | `CANCELLED` / `FAILED`            | Hoàn kho, hoàn `usedPoints`                     |
| **VNPay**   | Cron hết hạn (20 phút) | `PENDING` & `UNPAID`                            | `CANCELLED` / `EXPIRED`           | Hoàn kho, hoàn `usedPoints`                     |
| **VNPay**   | Khách hủy đơn          | `PENDING` & `UNPAID`                            | `CANCELLED` / `UNPAID`            | Hoàn kho, hoàn `usedPoints`                     |
| **VNPay**   | Admin duyệt đơn        | `PENDING` & `PAID`                              | `CONFIRMED` / `PAID`              | Không đổi                                       |
| **VNPay**   | Admin giao hàng        | `CONFIRMED` & `PAID`                            | `SHIPPING` / `PAID`               | Không đổi                                       |
| **VNPay**   | Admin hủy đơn đã trả   | (`PENDING` hoặc `CONFIRMED`) & `PAID`           | `CANCELLED` / `REFUND_PENDING`    | Hoàn kho, hoàn `usedPoints`, ghi `cancelReason` |
| **VNPay**   | Admin hoàn tất         | `SHIPPING` & `PAID` & `isPointsAwarded = false` | `DELIVERED` / `PAID`              | Cộng `earnedPoints`                             |

---

## 5. Các ràng buộc & Công thức chốt

### 5.1. Đơn hàng & Điểm thưởng (`US-05`, `US-15`)

- `order_items` bắt buộc lưu snapshot `unitPrice`.
- **Phí vận chuyển:** `0đ` nếu `subtotal >= 500.000đ`; mặc định `30.000đ` + phụ thu `20.000đ` nếu đơn có cây size `LARGE`.
- **Tiêu điểm (`1 điểm = 1.000đ`):**

```ts
const maxUsedPoints = Math.floor((subtotal * 0.1) / 1000);
```

- **Nhận điểm (chỉ cộng 1 lần khi đơn chuyển sang `DELIVERED`):**

```ts
const earnedPoints = Math.floor(((subtotal - discountAmount) * 0.05) / 1000);
```

- **Hoàn điểm:** Hoàn `100%` số điểm đã tiêu (`usedPoints`) trong mọi trường hợp hủy đơn.

### 5.2. Xử lý tranh chấp dữ liệu (Concurrency)

- Trừ tồn kho bằng **atomic update**.
- Trừ điểm thưởng bằng **atomic update**.

### 5.3. Ma trận kiểm soát hủy & chuyển trạng thái

- Mọi thao tác đổi trạng thái đơn phải đi kèm điều kiện `WHERE orderStatus = :expectedStatus`.
- **Khách hủy (`PENDING -> CANCELLED`):** Chỉ cho phép khi `orderStatus === 'PENDING' && paymentStatus === 'UNPAID'`.
- **Admin duyệt (`PENDING -> CONFIRMED`):** Chặn nếu `paymentMethod === 'VNPAY' && paymentStatus !== 'PAID'`.
- **Admin hủy (`PENDING / CONFIRMED -> CANCELLED`):** Bắt buộc truyền `cancelReason`.
- **Cron hết hạn VNPay (`US-07`):** Chỉ hủy các đơn thỏa mãn đồng thời `paymentMethod === 'VNPAY' && orderStatus === 'PENDING' && paymentStatus === 'UNPAID'`. Tham số `vnp_ExpireDate` đặt là `15 phút`; cron job chạy định kỳ mỗi `5 phút` và quét các đơn quá `20 phút` (dư `5 phút` làm khoảng đệm).

### 5.4. Ràng buộc Review

- Chỉ cho phép đánh giá khi đơn hàng của item đó ở trạng thái `DELIVERED`.
- Chạy aggregate lại để cập nhật `avgRating` và `ratingCount` trên bảng `products`.

### 5.5. Yêu cầu kỹ thuật chung

- **Offset Pagination chuẩn:** Trả về đầy đủ `page`, `limit`, `totalItems`, `totalPages`.
- **Tài liệu & Môi trường:** Đầy đủ Swagger Documentation và `docker-compose` để demo.
- **Kiểm thử:** Đạt tối thiểu `70%` unit test coverage cho các service.

---

## 6. Các quyết định kỹ thuật bổ sung

> _Đây không phải tính năng mới, mà là các quy ước kỹ thuật thống nhất để tránh triển khai mỗi người một kiểu._

| Domain         | Vấn đề cần chốt                                                  | Quyết định hệ thống                                                                                                                                                                                                                                                                                                             |
| -------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Auth**       | Lưu refresh token dạng hash; thu hồi khi logout; thời hạn token. | Refresh token lưu dạng hash (`SHA-256`) trong bảng `refresh_token`. Logout sẽ thu hồi và deactivate các `refresh_token`. Thời hạn: Access Token = `15 phút`, Refresh Token = `1 ngày`.                                                                                                                                          |
| **Role**       | Chỉ có `CUSTOMER`, `ADMIN`; `Guest` không phải role.             | Hệ thống sử dụng RBAC, permission đi liền với role. Có 2 role: `CUSTOMER` và `ADMIN` (`Guest` chỉ là trạng thái chưa đăng nhập).                                                                                                                                                                                                |
| **Products**   | Hành vi khi `isActive = false`.                                  | Sản phẩm có `isActive = false` bị ẩn khỏi danh mục tìm kiếm mặc định và không thể đặt mua.                                                                                                                                                                                                                                      |
| **Orders**     | Dữ liệu snapshot của `orderItem`.                                | `orderItem` lưu snapshot `unitPrice`, `productName`, `quantity` tại thời điểm đặt hàng.                                                                                                                                                                                                                                         |
| **Inventory**  | Kiểm tra tồn kho và chống deadlock.                              | Chỉ cho đặt hàng khi tồn kho đủ; nếu bất kỳ item nào không đủ thì rollback toàn bộ transaction. Sort lại danh sách `ids` trước khi gửi xuống DB để tránh deadlock.                                                                                                                                                              |
| **Points**     | Cơ chế trừ điểm thưởng.                                          | Luôn sử dụng **atomic update** với điều kiện số dư đủ.                                                                                                                                                                                                                                                                          |
| **Reviews**    | Giới hạn đánh giá và quyền sở hữu.                               | Một `orderItem` chỉ được đánh giá một lần; review phải thuộc đơn hàng của chính người dùng đó.                                                                                                                                                                                                                                  |
| **Pagination** | Giá trị mặc định và giới hạn phân trang.                         | `page` mặc định = `1`; `limit` mặc định = `20`, tối thiểu = `1`, tối đa = `50` item.                                                                                                                                                                                                                                            |
| **Upload**     | MIME type, dung lượng, số lượng ảnh và cơ chế lưu trữ.           | Lưu ảnh trong Docker volume, DB chỉ lưu URL trả về. Chấp nhận `image/jpeg`, `image/png`, `image/webp`. Mỗi sản phẩm tối thiểu `1` ảnh, tối đa `10` ảnh, mỗi ảnh tối đa `5MB`. Upload ảnh trước qua `/uploads/products`, sau đó truyền mảng URL vào `POST /products` (lưu thêm `key` hoặc `publicId` phục vụ chỉnh sửa sau này). |
| **Categories** | Xóa và ẩn danh mục đang được tham chiếu.                         | Có thể dùng `isActive = false` để ẩn toàn bộ category. Category đang có sản phẩm tham chiếu thì không được phép xóa.                                                                                                                                                                                                            |

---

## 7. Kế hoạch phân chia giai đoạn (Tránh phình scope)

- **Phase 1:** Ưu tiên hoàn thiện toàn bộ các User Story có độ ưu tiên `M`, đảm bảo tài liệu (Swagger) đầy đủ và unit test rõ ràng.
- **Phase 2:** Triển khai tiếp các User Story độ ưu tiên `S-C` (và mở rộng) để hoàn thiện trải nghiệm người dùng.

```

```

```

```
