# Coverage Matrix per `docs/planning/test-plan.md` (`implement-test-suite`)

Use this file in Step 3 to ensure no test-case group from `test-plan.md` is missed.

---

## 1. Quality Thresholds (Coverage & Integrity)

- **Repo-wide (`package.json` `coverageThreshold.global`):** `lines >= 70%`, `statements >= 70%`.
- **Target module / file under test:**
  - Domain Services / Controllers / DTOs / Entities: target **`>= 85%` lines & statements**.
  - **3 Pure Domain Services & `src/common/utils/*` / decorators:** target **`100%` branches & lines** using table-driven tests (`it.each`).
- **Integrity rule:** Do not modify `collectCoverageFrom`, do not write hollow assertions (`expect(x).toBeDefined()` just for coverage), and do not weaken tests to pass bugs in `src/`.

---

## 2. Standard Unit Test Matrix by Component Group

### 2.1. 3 Pure Domain Services (mandatory table-driven `it.each`, no DB)

1. **`PlantMatchScoringService` (`T-112`, `BR-010`):**
   - Hard filters: only `PLANT`, available (`product.isActive && category.isActive`), `stock > 0`; `hasPets = true` excludes all `isPetFriendly = false` before scoring.
   - Light score (`LOW_LIGHT=1`, `MEDIUM=2`, `BRIGHT=3`): diff `0` -> `60`, diff `1` -> `30`, diff `2` -> `0`.
   - Watering interval score (`|plantDays - userDays|`): `0..1` -> `40`, `2..3` -> `20`, `>= 4` -> `0`.
   - Exclude plants with `matchScore === 0`.
   - Tie-break sort `matchScore DESC, avgRating DESC, createdAt DESC`, capped at `10` items.
   - `reasons` & `warnings`: `hasPets = false` + `isPetFriendly = false` -> use `toxicityNote` if present, fallback `"Không an toàn cho thú cưng"` if `null`.
2. **`OrderPricingService` (`T-113`, `BR-002`..`BR-007`):**
   - Free shipping: `subtotal >= 500_000` (even with `PLANT` `LARGE`) -> `shippingFee = 0`.
   - Base fee: `subtotal < 500_000`, only `SMALL`/`MEDIUM` plants -> `shippingFee = 30_000`.
   - Large plant surcharge: `subtotal < 500_000`, 1 or >= 2 `PLANT` `LARGE` -> `shippingFee = 50_000` (add `+20_000` at most once).
   - `LARGE` pots/soil incur no surcharge: `POT`/`SOIL` size `LARGE` does not add `+20_000` -> `30_000`.
   - P3 Green Points: `usedPoints > Math.floor(subtotal / 10_000)` -> `400 POINTS_EXCEED_LIMIT`; `usedPoints > user.greenPoints` -> `400 POINTS_NOT_ENOUGH`.
   - Standard PRD example: `subtotal = 520_000`, `usedPoints = 50`, `userPoints >= 50` -> `discountAmount = 50_000`, `shippingFee = 0`, `totalAmount = 470_000`, `earnedPoints = 23`.
3. **`OrderStateTransitionGuard` (`T-113`, `BR-022`):**
   - `it.each` table covering **all 18 valid transition rows** (COD & VNPAY, actors `CUSTOMER`, `ADMIN`, `SYSTEM/IPN`, `SYSTEM/CRON`), asserting target status + restore-stock / refund-points / award-points flags.
   - `it.each` table for invalid transitions -> `409 INVALID_ORDER_TRANSITION` (customer canceling `CONFIRMED`/`SHIPPING`/`DELIVERED` or already `PAID` VNPay; Admin confirming `UNPAID` VNPay; skipping `PENDING -> SHIPPING`, `CONFIRMED -> DELIVERED`; `confirm-refund` when not `CANCELLED & REFUND_PENDING`).

### 2.2. Utils & Common Decorators / Pipes

- `vietnamese-text.util`: strip Vietnamese diacritics, `đ`/`Đ -> d`, kebab-case slugify (multiple spaces, special chars), escape `%` and `_` for `ILIKE`.
- `@TransformBoolean()`: `'true' -> true`, `'false' -> false`, preserve booleans, leave invalid values (`'yes'`, `'1'`, `123`) untouched so `@IsBoolean()` throws `400 VALIDATION_ERROR`.
- `crypto.util`: deterministic 64-hex `sha256Hex`; VNPay `HMAC-SHA512` signing & safe verification (timing-attack safe if using `timingSafeEqual`).

### 2.3. Domain Modules (Entity, DTO, Service, Controller, Job)

For every module (`categories`, `uploads`, `products`, `orders`, `payments`, `reviews`, `wishlists`, `notifications`, `auth`, `users`):
- **Entity:** verify key columns, `unique`, `length`, `enum`, `select: false` (sensitive), `BigintTransformer` via `getMetadataArgsStorage()`.
- **DTO:** `plainToInstance` + `validateSync` for both valid and invalid payloads (empty, max length, min/max bounds, invalid enum, query boolean, `PATCH` rejecting `null` on required fields, `productType` field matrix per `BR-009`).
- **Service:**
  - Happy path for every public method.
  - Every `AppException` (`HttpStatus` + `ERROR_CODES.*` + `details` if any), including PG `23505` / `23503` handling.
  - Transaction & concurrency mocks: verify `FOR UPDATE`, `productId ASC` sorting, `affected === 0` branch (no duplicate stock restore / points award), rollback when a later item lacks stock.
  - Events (`product.restocked`): emit **only after commit** when `oldStock === 0 && newStock > 0` and available; do not emit on order cancellation; fail-safe listener (logs error, does not rethrow).
  - Resource isolation: accessing another user's resource returns `404` (not `403`).
- **Controller:** verify `@Public()`, `@Roles(...)`, local guards (`ThrottlerGuard`), and delegation forwarding exact arguments to Service.
- **Cron Jobs:** success path + `catch` branch logging errors without crashing the process.

---

## 3. Integration / E2E Test Scenarios (`test/*.e2e-spec.ts` — WRITE ONLY, DO NOT RUN)

Create/expand only when the target belongs to an Integration/E2E task (`T-118`, `T-209`, `T-304`) or when requested by the user:
- **`IT-01` (P1):** `stock = 1`, 2 concurrent `POST /orders` (`Promise.all`) -> 1 `201`, 1 `409 INSUFFICIENT_STOCK` (`details.productId`), DB `stock = 0`.
- **`IT-02` (P1):** `A.stock = 5, B.stock = 1`, order `[A:2, B:2]` -> `409 INSUFFICIENT_STOCK` (`details.productId = B`), rollback keeps `A=5, B=1`.
- **`IT-03` (P1 + P3):** 2 concurrent `PATCH /admin/orders/:id/status { status: "DELIVERED" }` -> 1 succeeds, 1 `409 INVALID_ORDER_TRANSITION`; P3 awards `green_points` once (`is_points_awarded = true`).
- **`IT-04` (P2):** Repeated VNPay IPN calls (concurrent & sequential) -> first returns raw HTTP `200 { RspCode: "00" }`, subsequent return `200 { RspCode: "02" }`, order remains `PENDING/PAID`.
- **Security & Contract (`test-plan.md` Section 4):** Concurrent Refresh Token (`TOKEN_REUSE_DETECTED`), Logout idempotent vs Reuse, selective Rate Limit `429` (`login`/`register` vs `orders`), Mass Assignment & Boolean Query, Resource Isolation `404`, Upload magic bytes & 5MB & `INVALID_IMAGE_KEY`, VNPay max 2 pending + `RspCode` precedence (`97`->`01`->`04`->`00`->`02`) + late IPN `REFUND_PENDING` + read-only `vnpay-return`, Review rating concurrency, Restock notification vs order cancel, Seed idempotency, Google OAuth pre-hijacking (P3).
