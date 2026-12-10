# Ma trận Bao phủ theo `docs/planning/test-plan.md` (`implement-test-suite`)

Dùng file này ở Bước 3 để không bỏ sót nhóm test case nào trong `test-plan.md`.

---

## 1. Ngưỡng chất lượng (Coverage & Integrity)

- **Toàn repo (`package.json` `coverageThreshold.global`):** `lines >= 70%`, `statements >= 70%`.
- **Module / file mục tiêu đang viết test:**
  - Domain Services / Controllers / DTOs / Entities: nhắm **`>= 85%` lines & statements**.
  - **3 Pure Domain Services & `src/common/utils/*` / decorators:** nhắm **`100%` nhánh & dòng** bằng table-driven tests (`it.each`).
- **Quy tắc trung thực:** Không sửa `collectCoverageFrom`, không viết assertion rỗng (`expect(x).toBeDefined()` cho có), không weaken test để pass bug của `src/`.

---

## 2. Ma trận Unit Tests chuẩn theo từng nhóm thành phần

### 2.1. 3 Pure Domain Services (bắt buộc table-driven `it.each`, không DB)

1. **`PlantMatchScoringService` (`T-112`, `BR-010`):**
   - Lọc cứng: chỉ `PLANT`, khả dụng (`product.isActive && category.isActive`), `stock > 0`; `hasPets = true` loại toàn bộ `isPetFriendly = false` trước khi chấm điểm.
   - Điểm ánh sáng (`LOW_LIGHT=1`, `MEDIUM=2`, `BRIGHT=3`): lệch `0` -> `60`, lệch `1` -> `30`, lệch `2` -> `0`.
   - Điểm chu kỳ tưới (`|plantDays - userDays|`): `0..1` -> `40`, `2..3` -> `20`, `>= 4` -> `0`.
   - Loại bỏ cây có `matchScore === 0`.
   - Sắp xếp tie-break `matchScore DESC, avgRating DESC, createdAt DESC`, cắt tối đa `10` phần tử.
   - `reasons` & `warnings`: `hasPets = false` + `isPetFriendly = false` -> dùng `toxicityNote` nếu có, fallback `"Không an toàn cho thú cưng"` nếu `null`.
2. **`OrderPricingService` (`T-113`, `BR-002`..`BR-007`):**
   - Miễn ship: `subtotal >= 500_000` (kể cả khi có `PLANT` `LARGE`) -> `shippingFee = 0`.
   - Phí cơ bản: `subtotal < 500_000`, chỉ có cây `SMALL`/`MEDIUM` -> `shippingFee = 30_000`.
   - Phụ thu cây lớn: `subtotal < 500_000`, có 1 hoặc >= 2 `PLANT` `LARGE` -> `shippingFee = 50_000` (chỉ cộng `+20_000` tối đa 1 lần).
   - Chậu/đất `LARGE` không phụ thu: `POT`/`SOIL` cỡ `LARGE` không cộng `+20_000` -> `30_000`.
   - P3 Green Points: `usedPoints > Math.floor(subtotal / 10_000)` -> `400 POINTS_EXCEED_LIMIT`; `usedPoints > user.greenPoints` -> `400 POINTS_NOT_ENOUGH`.
   - Ví dụ chuẩn PRD: `subtotal = 520_000`, `usedPoints = 50`, `userPoints >= 50` -> `discountAmount = 50_000`, `shippingFee = 0`, `totalAmount = 470_000`, `earnedPoints = 23`.
3. **`OrderStateTransitionGuard` (`T-113`, `BR-022`):**
   - Bảng `it.each` phủ **đủ 18 dòng chuyển đổi hợp lệ** (COD & VNPAY, tác nhân `CUSTOMER`, `ADMIN`, `SYSTEM/IPN`, `SYSTEM/CRON`), kiểm tra trạng thái đích + cờ hoàn kho / hoàn điểm / cộng điểm.
   - Bảng `it.each` các chuyển đổi bất hợp lệ -> `409 INVALID_ORDER_TRANSITION` (khách hủy đơn `CONFIRMED`/`SHIPPING`/`DELIVERED` hoặc VNPay đã `PAID`; Admin duyệt VNPay khi `UNPAID`; nhảy cóc `PENDING -> SHIPPING`, `CONFIRMED -> DELIVERED`; `confirm-refund` khi không phải `CANCELLED & REFUND_PENDING`).

### 2.2. Utils & Common Decorators / Pipes

- `vietnamese-text.util`: bỏ dấu tiếng Việt, `đ`/`Đ -> d`, slugify kebab-case (nhiều dấu cách, ký tự đặc biệt), escape `%` và `_` cho `ILIKE`.
- `@TransformBoolean()`: `'true' -> true`, `'false' -> false`, giá trị boolean giữ nguyên, giá trị rác (`'yes'`, `'1'`, `123`) giữ nguyên để `@IsBoolean()` ném `400 VALIDATION_ERROR`.
- `crypto.util`: `sha256Hex` deterministic 64 hex; VNPay `HMAC-SHA512` ký & verify an toàn (chống timing attack nếu dùng `timingSafeEqual`).

### 2.3. Domain Modules (Entity, DTO, Service, Controller, Job)

Với mọi module (`categories`, `uploads`, `products`, `orders`, `payments`, `reviews`, `wishlists`, `notifications`, `auth`, `users`):
- **Entity:** kiểm tra cột quan trọng, `unique`, `length`, `enum`, `select: false` (nhạy cảm), `BigintTransformer` qua `getMetadataArgsStorage()`.
- **DTO:** `plainToInstance` + `validateSync` cho cả payload hợp lệ lẫn sai (trống, quá độ dài, ngoài min/max, sai enum, query boolean, `PATCH` chặn `null` vào trường bắt buộc, ma trận trường theo `productType` ở `BR-009`).
- **Service:**
  - Happy path cho từng method public.
  - Mọi `AppException` (`HttpStatus` + `ERROR_CODES.*` + `details` nếu có), bao gồm bắt PG `23505` / `23503`.
  - Transaction & concurrency mock: kiểm tra gọi `FOR UPDATE`, sort `productId ASC`, nhánh `affected === 0` (không hoàn kho/cộng điểm lặp), rollback khi item sau thiếu hàng.
  - Events (`product.restocked`): chỉ phát **sau commit** khi `oldStock === 0 && newStock > 0` và khả dụng; không phát khi hủy đơn; listener fail-safe (log error, không ném ra ngoài).
  - Resource isolation: truy cập tài nguyên user khác trả `404` (không `403`).
- **Controller:** kiểm tra metadata `@Public()`, `@Roles(...)`, guards cục bộ (`ThrottlerGuard`), và delegation truyền đúng tham số sang Service.
- **Cron Jobs:** chạy thành công + nhánh `catch` log error không crash tiến trình.

---

## 3. Kịch bản Integration / E2E Tests (`test/*.e2e-spec.ts` — CHỈ VIẾT, KHÔNG TỰ CHẠY)

Chỉ tạo/mở rộng khi mục tiêu thuộc task Integration/E2E (`T-118`, `T-209`, `T-304`) hoặc người dùng yêu cầu:
- **`IT-01` (P1):** `stock = 1`, 2 `POST /orders` song song (`Promise.all`) -> 1 `201`, 1 `409 INSUFFICIENT_STOCK` (`details.productId`), DB `stock = 0`.
- **`IT-02` (P1):** `A.stock = 5, B.stock = 1`, đặt `[A:2, B:2]` -> `409 INSUFFICIENT_STOCK` (`details.productId = B`), rollback giữ nguyên `A=5, B=1`.
- **`IT-03` (P1 + P3):** 2 `PATCH /admin/orders/:id/status { status: "DELIVERED" }` song song -> 1 thành công, 1 `409 INVALID_ORDER_TRANSITION`; P3 cộng `green_points` đúng 1 lần (`is_points_awarded = true`).
- **`IT-04` (P2):** VNPay IPN gọi lặp (song song & tuần tự) -> lần đầu `200 { RspCode: "00" }` JSON thô, các lần sau `200 { RspCode: "02" }`, đơn giữ `PENDING/PAID`.
- **Security & Contract (`test-plan.md` mục 4):** Concurrent Refresh Token (`TOKEN_REUSE_DETECTED`), Logout idempotent vs Reuse, Rate Limit `429` có chọn lọc (`login`/`register` vs `orders`), Mass Assignment & Boolean Query, Resource Isolation `404`, Upload magic bytes & 5MB & `INVALID_IMAGE_KEY`, VNPay max 2 pending + thứ tự `RspCode` (`97`->`01`->`04`->`00`->`02`) + late IPN `REFUND_PENDING` + `vnpay-return` read-only, Review rating concurrency, Restock notification vs hủy đơn, Seed idempotency, Google OAuth pre-hijacking (P3).
