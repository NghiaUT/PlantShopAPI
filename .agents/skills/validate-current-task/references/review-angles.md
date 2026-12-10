# Checklist 6 góc quét (`validate-current-task`)

Mỗi góc là một vòng quét. Chỉ áp dụng các mục liên quan tới task; mục không áp dụng thì bỏ qua (không ghi lỗi). Mức độ gợi ý trong ngoặc là mặc định, có thể nâng/hạ theo tác động thực tế (xem `severity-and-report.md`).

---

## Vòng 1 — `AC`: Acceptance Criteria & API contract

- Đối chiếu **từng gạch đầu dòng** Acceptance Criteria trong `docs/planning/task.md` với code: có cài đặt, đúng hành vi, đúng nhánh lỗi. AC không được đáp ứng → 🔴.
- Endpoint khớp `api-specification.md`: method, path, global prefix `/api/v1`, HTTP status thành công (`200`/`201`), shape response trong envelope, phân trang (`page`, `limit`, `MAX_LIMIT=50`).
- Công thức/quy tắc nghiệp vụ khớp `business-rules.md` (tiền, điểm, phí ship, slug, state machine 18 dòng...). Sai công thức → 🔴.
- Không có tính năng **Out-of-Scope V1** lọt vào (danh sách trong `AGENTS.md` mục 4.5 / `implementation-plan.md` mục 4) → 🔴 nếu có.
- Không làm hỏng hành vi của task trước đó (module bị task gọi/sửa).

## Vòng 2 — `SEC`: Security & phân quyền

- Route đúng `@Public()` / `@Roles(...)` theo ma trận phân quyền `functional-requirements.md`; route Admin thiếu `@Roles(UserRole.ADMIN)` → 🔴.
- Truy cập tài nguyên của user khác (order, orderItem, notification) phải trả **`404`**, không `403`, và query luôn lọc theo `userId` từ `@CurrentUser()` → 🔴 nếu lộ dữ liệu.
- Không lộ `passwordHash`, `emailVerifyTokenHash`, token thô trong response/log; response luôn qua DTO whitelist → 🔴.
- Mass assignment: DTO không cho client gửi `role`, `stock`, `greenPoints`, `orderStatus`, `paymentStatus`... trái spec → 🔴.
- Upload: kiểm tra magic bytes, giới hạn 5MB, tên file UUID, chống path traversal trong `imageKeys` → 🔴.
- Secret/credential hard-code, so sánh chữ ký không an toàn (VNPay HMAC) → 🔴.
- `GET /api/v1/payments/vnpay-ipn` là route duy nhất được bypass envelope/filter.

## Vòng 3 — `CONC`: Concurrency & transaction

- `POST /orders`: `SELECT ... FOR UPDATE` dòng `users`, sort `items` theo `productId ASC`, trừ kho atomic `UPDATE products ... RETURNING` trong cùng transaction → 🔴 nếu thiếu.
- `PATCH /admin/products/:id/stock`: atomic `stock + delta >= 0` (không đọc-rồi-ghi) → 🔴.
- Chuyển trạng thái đơn / IPN / Cron: hoàn kho/điểm hoặc cộng điểm **chỉ khi** `affected === 1` → 🔴.
- Review rating recalc: `FOR UPDATE` dòng `products` trong cùng transaction.
- Event `product.restocked` chỉ phát **sau commit**, khi `oldStock === 0 && newStock > 0` và sản phẩm khả dụng; listener `try/catch` fail-safe; không phát khi hủy đơn.
- Transaction: dùng đúng `EntityManager` của transaction (không lẫn repository ngoài transaction), rollback khi lỗi, không giữ lock khi gọi I/O ngoài.
- Check-then-insert dựa vào unique constraint + bắt PG `23505` thay vì chỉ kiểm tra trước (🟠 nếu chỉ kiểm tra trước).
- Cron job bọc `try/catch`, idempotent.

## Vòng 4 — `VAL`: Validation/DTO & error codes

- `ValidationPipe` global (`whitelist`, `forbidNonWhitelisted`, `transform`) không bị override sai; route param UUID dùng `ParseUUIDPipe`.
- Query boolean dùng `@TransformBoolean()`, **không** `@Type(() => Boolean)` → 🔴 (vi phạm Hard Guardrail).
- Ràng buộc DTO khớp spec: độ dài, min/max (`price` 1.000–50.000.000, qty 1–99, 1–20 dòng, 1–10 `imageKeys`), regex, enum, `@IsOptional` đúng chỗ, `PATCH` chặn `null` vào trường bắt buộc.
- Lỗi nghiệp vụ ném `AppException` với `ERROR_CODES.*` có trong `src/common/constants/error-codes.ts` và khớp bảng 8 `business-rules.md`; sai mã lỗi/HTTP status → 🟠 (🔴 nếu làm sai luồng client bắt buộc theo AC).
- Không dùng `any`; public method của Service có explicit return type (🟡).
- Swagger: `@ApiTags`, `@ApiBearerAuth`, `@ApiOperation`, `@ApiProperty`/`@ApiPropertyOptional`, response type (🟡).

## Vòng 5 — `DATA`: Data model / entity vs migration

- Entity khớp migration và `data-model.md`: tên bảng, kiểu cột, `nullable`, `default`, `length`, `unique`, enum (`PG_ENUM_NAMES`), quan hệ & `ON DELETE` → lệch gây lỗi runtime → 🔴.
- `id` `uuid`, `created_at`/`updated_at` `timestamptz`; tiền đơn giá `integer`, tổng tiền `bigint` + `BigintTransformer`; không `float`/`decimal` cho tiền → 🔴.
- `select: false` cho `passwordHash`, `emailVerifyTokenHash` → 🔴 nếu thiếu.
- `synchronize: false`; thay đổi schema phải có migration (không sửa migration đã chạy nếu không được duyệt) → 🔴.
- Entity mới được đăng ký (`TypeOrmModule.forFeature`) và module được import vào `AppModule`.
- Index cần thiết theo `data-model.md` cho truy vấn của task (🟠 nếu thiếu).

## Vòng 6 — `TEST`: Tests & coverage

- Spec của task tồn tại, không còn `it.todo`/`it.skip`/`describe.skip`/`fit` cho task.
- Test phủ các nhánh AC quan trọng: happy path, từng mã lỗi trong AC, nhánh phân quyền, nhánh concurrency (`affected === 0`). Thiếu test cho nhánh quan trọng → 🟠.
- Pure services (`PlantMatchScoringService`, `OrderPricingService`, `OrderStateTransitionGuard`) không inject `Repository`/`DataSource` và có test table-driven → 🔴 nếu inject DB.
- Assertion có ý nghĩa (không chỉ `toBeDefined()`); mock không che mất logic cần kiểm chứng (🟡/🟠).
- Coverage tổng `lines`/`statements` ≥ 70% từ output `test:cov` thật; không loại file nghiệp vụ khỏi `collectCoverageFrom` → 🔴.
- Integration test `IT-xx` theo `test-plan.md` nếu AC của task yêu cầu.
