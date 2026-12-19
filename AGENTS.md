# AGENTS.md — Trung tâm điều phối AI Agent (PlantShop API)

> **Vai trò:** File điều phối trung tâm cho mọi AI Agent khi đọc, thiết kế, lập trình, kiểm thử hoặc cập nhật tài liệu trên repository **PlantShop API**.
> **Nguyên tắc Nguồn chuẩn (Conflict Resolution):** Khi phát hiện bất kỳ điểm chưa thống nhất giữa các tài liệu, thứ tự ưu tiên tuyệt đối là:
> `PRD.md` > `requirements/*.md` > `architecture/*.md` > `planning/*.md` > mã nguồn hiện tại.
> Nếu xung đột ảnh hưởng đến logic nghiệp vụ hoặc hợp đồng API, **dừng lại hỏi người dùng**, tuyệt đối không tự suy đoán.

---

## 1. Bảng tra cứu nhanh ngữ cảnh (Context Router)

| Khi bạn cần biết về... | Hãy đọc file |
| :--- | :--- |
| Trạng thái hiện tại, task vừa xong & task tiếp theo | [progress.md](./progress.md) |
| Danh sách task (`T-101`..`T-306`), dependencies & Acceptance Criteria | [docs/planning/task.md](./docs/planning/task.md) |
| Thứ tự triển khai các Stage & Phase (`P1`–`P3`) | [docs/planning/implementation-plan.md](./docs/planning/implementation-plan.md) |
| Chiến lược kiểm thử, 4 Integration Tests (`IT-01`..`IT-04`) & Exit Criteria | [docs/planning/test-plan.md](./docs/planning/test-plan.md) |
| Yêu cầu sản phẩm gốc & phạm vi V1 | [docs/PRD.md](./docs/PRD.md) |
| Yêu cầu chức năng (`FR-xxx`) & ma trận phân quyền | [docs/requirements/functional-requirements.md](./docs/requirements/functional-requirements.md) |
| Bảo mật, concurrency, hiệu năng & vận hành (`NFR-xxx`) | [docs/requirements/non-functional-requirements.md](./docs/requirements/non-functional-requirements.md) |
| Công thức tiền/điểm, State Machine 18 dòng, mã lỗi (`BR-xxx`) | [docs/requirements/business-rules.md](./docs/requirements/business-rules.md) |
| Kiến trúc Modular Monolith, cấu trúc `src/`, Pure Services, Cron & Events | [docs/architecture/architecture.md](./docs/architecture/architecture.md) |
| Schema 10 bảng, 13 Enum, Constraints, Indexes & Seed | [docs/architecture/data-model.md](./docs/architecture/data-model.md) |
| Chi tiết 41+ endpoints, DTO, Response Envelope & VNPay IPN | [docs/architecture/api-specification.md](./docs/architecture/api-specification.md) |
| 14 quyết định kỹ thuật cố định (`ADR-001`..`ADR-014`) | [docs/architecture/technical-decisions.md](./docs/architecture/technical-decisions.md) |

---

## 2. Quy trình điều phối 4 bước bắt buộc cho mọi Task

Mỗi khi được giao thực hiện một task (ví dụ `T-106`), Agent **bắt buộc** đi qua đúng 4 bước sau:

1. **Đọc ngữ cảnh (Pre-flight):**
   - Đọc [progress.md](./progress.md) để nắm trạng thái hiện tại và các lưu ý từ phiên trước.
   - Kiểm tra task mục tiêu trong [docs/planning/task.md](./docs/planning/task.md): xác nhận toàn bộ `Depends on` đã `[x]` và đọc kỹ `Acceptance Criteria`.
   - Đọc đúng các mục `FR`/`BR`/`NFR`/`ADR` và `data-model`/`api-specification` liên quan tới task đó.
   - Kiểm tra phạm vi: chắc chắn không code bất kỳ tính năng nào thuộc **Out-of-Scope V1** (mục 4 của [implementation-plan.md](./docs/planning/implementation-plan.md)).
2. **Thực thi đúng phạm vi & chuẩn code (Execute):**
   - Chỉ tạo/sửa các file cần thiết cho task đang làm và đúng Phase (`P1` / `P2` / `P3`).
   - Tuân thủ toàn bộ **Coding Conventions & Hard Guardrails** ở mục 4 bên dưới.
3. **Kiểm chứng (Verify):**
   - Chạy kiểm chứng thực tế sau chỉnh sửa cuối cùng: `npm run lint`, `npm run build`, `npm test` / `npm run test:cov`, hoặc `npm run test:e2e` / `docker compose` tùy theo Acceptance Criteria của task.
   - Chỉ báo cáo kết quả đã trực tiếp quan sát được từ output lệnh chạy; không suy diễn hoặc làm giả số liệu coverage.
4. **Cập nhật trạng thái & Bàn giao (Handoff):**
   - Đánh dấu `[x]` cho task vừa hoàn thành trong [docs/planning/task.md](./docs/planning/task.md).
   - Cập nhật bảng **Live Status Dashboard** và thêm một entry mới lên **đầu mục Session Log** trong [progress.md](./progress.md) theo đúng template có sẵn.
   - Đề xuất **Conventional Commit message** (và chờ người dùng duyệt trước khi commit).

---

## 3. Ủy quyền Agent Rules & Workflows

- **Quy tắc Git (Commit, PR, Safety):** Tuân thủ nghiêm ngặt [.agents/rules/git-convention.md](./.agents/rules/git-convention.md). Tuyệt đối không `git add -A` mù quáng, không commit bí mật/credentials, không amend/force-push/push/commit khi chưa có sự đồng ý của người dùng.
- **Workflow Git:** Khi cần phân tích working tree, chia atomic commit, tạo commit message hoặc mô tả PR, kích hoạt và làm theo [.agents/skills/git-workflow/SKILL.md](./.agents/skills/git-workflow/SKILL.md).
- **Workflow Scaffold Task (khi người dùng muốn tự code):** Khi người dùng yêu cầu lên kế hoạch và scaffold khung thư mục/file kèm `TODO` cho task tiếp theo (hoặc một task `T-xxx` cụ thể) để tự điền logic, kích hoạt và làm theo [.agents/skills/scaffold-next-task/SKILL.md](./.agents/skills/scaffold-next-task/SKILL.md).
- **Workflow Validate Task (trước khi đánh dấu `[x]`):** Khi người dùng yêu cầu kiểm định/review codebase với task hiện tại (task được chỉ định hoặc `Task tiếp theo` trên Dashboard của `progress.md`), kích hoạt và làm theo [.agents/skills/validate-current-task/SKILL.md](./.agents/skills/validate-current-task/SKILL.md) (chỉ đọc, không sửa code).
  - **Ranh giới với `/ponytail-audit`:** `validate-current-task` = cổng trước khi đánh `[x]`, đối chiếu code của **một task** với spec (AC/FR/BR/guardrail, coverage). `/ponytail-audit` = soát chất lượng **toàn repo/Stage** (bug, chịu tải, code thừa, tốc độ) không dựa vào spec; người dùng tự chạy khi kết thúc một Stage.
- **Workflow Implement Test Suite (viết bộ test bám sát `test-plan.md`):** Khi người dùng yêu cầu viết/hoàn thiện unit test (`src/**/*.spec.ts`) hoặc integration/e2e test (`test/*.e2e-spec.ts`) cho task hiện tại, module hoặc file chỉ định, kích hoạt và làm theo [.agents/skills/implement-test-suite/SKILL.md](./.agents/skills/implement-test-suite/SKILL.md) (chỉ sửa file test, không sửa `src/`, không tự chạy `test:e2e` hay Docker/PostgreSQL).
- **Workflow Swarm Task Pipeline (tự động hóa trọn gói 1 task hoặc chuỗi task `T-xxx`):** Khi người dùng yêu cầu chạy swarm pipeline (`scaffolder → implementer → tester → validator` + vòng lặp mã lỗi `ERR-<TASK>-*`) cho 1 task cụ thể, `Task tiếp theo`, hoặc chuỗi nhiều task liên tiếp (vd `T-207..T-209`), kích hoạt và làm theo [.agents/skills/swarm-task-pipeline/SKILL.md](./.agents/skills/swarm-task-pipeline/SKILL.md).

---

## 4. Coding Conventions & Hard Guardrails (PlantShop API)

### 4.1. TypeScript & Cấu trúc NestJS
- **Strict TypeScript:** Cấm dùng `any` trừ trường hợp bất khả kháng (phải giải thích lý do rõ ràng); khai báo explicit return type cho các method public trong Service.
- **Naming Convention:**
  - File & thư mục: `kebab-case` (ví dụ: `order-pricing.service.ts`, `transform-boolean.decorator.ts`).
  - Class / Interface / Enum / Type: `PascalCase`.
  - Biến / thuộc tính / method: `camelCase`.
  - Cột & bảng PostgreSQL: `snake_case` thông qua TypeORM `SnakeNamingStrategy`.
- **Clean & Reusable Code:** Không nhân đôi logic; giữ hàm ngắn gọn, early return; dùng bảng ánh xạ/enum thay cho chuỗi `if/else` rải rác.

### 4.2. Database & TypeORM Guardrails
- **Cấm `synchronize: true`:** Luôn đặt `synchronize: false`. Mọi thay đổi schema phải thông qua TypeORM Migrations (`InitPhase1Schema`, `AddPhase2Tables`).
- **Khóa chính & Thời gian:** Mọi bảng dùng `id` kiểu `uuid` và `created_at`, `updated_at` kiểu `timestamptz` (UTC). `Asia/Ho_Chi_Minh` (`GMT+7`) chỉ dùng khi format tham số gửi VNPay và hiển thị.
- **Tiền tệ (VND):** Đơn giá dùng `integer` (`1.000`–`50.000.000đ`), tổng tiền đơn dùng `bigint` kèm `BigintTransformer` sang `number`. Tuyệt đối không dùng `float`/`decimal` cho tiền tệ.
- **Dữ liệu nhạy cảm:** `users.password_hash` và `users.email_verify_token_hash` bắt buộc đặt `select: false`.

### 4.3. Validation, API Contract & Swagger
- **Global Pipes:** `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` + `ParseUUIDPipe` cho route params UUID.
- **Query Boolean:** Tuyệt đối **không** dùng `@Type(() => Boolean)` cho query param (`isPetFriendly`, `isActive`). Bắt buộc dùng custom `@TransformBoolean()` (`'true' -> true`, `'false' -> false`).
- **Exception & Error Code:** Mọi lỗi nghiệp vụ phải ném `AppException` dùng hằng số trong `common/constants/error-codes.ts` (khớp bảng 8 của [business-rules.md](./docs/requirements/business-rules.md)). Truy cập đơn hàng / orderItem / notification của user khác trả **`404`**, không trả `403`.
- **Bypass Envelope:** Duy nhất `GET /api/v1/payments/vnpay-ipn` được bypass `TransformResponseInterceptor` và `AllExceptionsFilter` để trả HTTP `200` JSON thô `{ "RspCode", "Message" }`.
- **Swagger Docs:** Mọi Controller và DTO mới bắt buộc có đầy đủ decorators (`@ApiTags`, `@ApiBearerAuth`, `@ApiOperation`, `@ApiProperty` / `@ApiPropertyOptional`) để `/docs` luôn đồng bộ.

### 4.4. Concurrency, Pure Services & Events
- **3 Pure Domain Services (`PlantMatchScoringService`, `OrderPricingService`, `OrderStateTransitionGuard`):** Không được inject TypeORM `Repository` hay `DataSource` để đảm bảo unit test table-driven chạy thuần túy.
- **Chống Deadlock & Race Condition:**
  - `POST /orders`: `SELECT ... FOR UPDATE` dòng `users`, sắp xếp `items` theo `productId` tăng dần, trừ kho bằng atomic `UPDATE products ... RETURNING`.
  - `PATCH /admin/products/:id/stock`: cập nhật nguyên tử `stock + delta >= 0`.
  - Chuyển trạng thái đơn / IPN / Cron: chỉ chạy hoàn kho/điểm hoặc cộng điểm khi `UPDATE` có `affected === 1`.
  - Review rating recalc: `SELECT ... FOR UPDATE` dòng `products` trong cùng transaction.
- **Sự kiện `product.restocked`:** Chỉ phát từ Admin restock **sau khi transaction commit** khi `oldStock === 0 && newStock > 0` và sản phẩm khả dụng; listener phải bọc `try/catch` fail-safe (lỗi chỉ log `ERROR`). Không phát khi hủy đơn.

### 4.5. Testing & Phạm vi V1
- **Coverage Integrity:** Đảm bảo `lines >= 70%` và `statements >= 70%`; **cấm** loại trừ file nghiệp vụ khỏi `collectCoverageFrom` để làm đẹp số liệu.
- **Out-of-Scope V1:** Không tự ý thêm chat, khách hủy đơn sau xác nhận, đổi/trả sau `DELIVERED`, hoàn tiền API VNPay, danh mục đa cấp, lấy lại `paymentUrl`, sửa/xóa review của khách, dọn ảnh mồ côi, quên/đổi mật khẩu, `PATCH /users/me`, Admin dashboard, hoặc endpoint mock IPN trong API.
