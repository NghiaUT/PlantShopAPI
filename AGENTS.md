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
| Danh sách task (`T-101`..`T-417`), dependencies & Acceptance Criteria | [docs/planning/task.md](./docs/planning/task.md) |
| Thứ tự triển khai các Stage & Phase (`P1`–`P4`) | [docs/planning/implementation-plan.md](./docs/planning/implementation-plan.md) |
| Chiến lược kiểm thử, 8 Integration Tests (`IT-01`..`IT-08`) & Exit Criteria | [docs/planning/test-plan.md](./docs/planning/test-plan.md) |
| Yêu cầu sản phẩm gốc & phạm vi V1–P4 | [docs/PRD.md](./docs/PRD.md) |
| Yêu cầu chức năng (`FR-001`..`FR-036`) & ma trận phân quyền | [docs/requirements/functional-requirements.md](./docs/requirements/functional-requirements.md) |
| Bảo mật, concurrency, hiệu năng & vận hành (`NFR-001`..`NFR-021`) | [docs/requirements/non-functional-requirements.md](./docs/requirements/non-functional-requirements.md) |
| Công thức tiền/điểm, State Machine 18 dòng, Agent/Plan/Care, 41 mã lỗi (`BR-001`..`BR-036`) | [docs/requirements/business-rules.md](./docs/requirements/business-rules.md) |
| Kiến trúc Modular Monolith, `src/`, `mcp-server/`, `frontend/`, 4 Pure Services, Cron & Events | [docs/architecture/architecture.md](./docs/architecture/architecture.md) |
| Schema 16 bảng, Enums, Constraints, Indexes, Migrations P1–P4 & Seed | [docs/architecture/data-model.md](./docs/architecture/data-model.md) |
| Chi tiết 60 endpoints, DTO, Response Envelope, `@AgentScope`, MCP Tools/Resources/Prompts & Frontend P4 | [docs/architecture/api-specification.md](./docs/architecture/api-specification.md) |
| 19 quyết định kỹ thuật cố định (`ADR-001`..`ADR-019`) | [docs/architecture/technical-decisions.md](./docs/architecture/technical-decisions.md) |

---

## 2. Quy trình điều phối 4 bước bắt buộc cho mọi Task

Mỗi khi được giao thực hiện một task (ví dụ `T-106`), Agent **bắt buộc** đi qua đúng 4 bước sau:

1. **Đọc ngữ cảnh (Pre-flight):**
   - Đọc [progress.md](./progress.md) để nắm trạng thái hiện tại và các lưu ý từ phiên trước.
   - Kiểm tra task mục tiêu trong [docs/planning/task.md](./docs/planning/task.md): xác nhận toàn bộ `Depends on` đã `[x]` và đọc kỹ `Acceptance Criteria`.
   - Đọc đúng các mục `FR`/`BR`/`NFR`/`ADR` và `data-model`/`api-specification` liên quan tới task đó.
   - Kiểm tra phạm vi: chắc chắn không code bất kỳ tính năng nào thuộc **Out-of-Scope V1 & Phase 4** (mục 4 của [implementation-plan.md](./docs/planning/implementation-plan.md)).
2. **Thực thi đúng phạm vi & chuẩn code (Execute):**
   - Chỉ tạo/sửa các file cần thiết cho task đang làm và đúng Phase (`P1` / `P2` / `P3` / `P4`).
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
- **Cấm `synchronize: true`:** Luôn đặt `synchronize: false`. Mọi thay đổi schema phải thông qua TypeORM Migrations (`InitPhase1Schema`, `AddPhase2Tables`, `AddEmailVerifyTokenIndex`, `AddAgentOrderPlacedNotificationEnum` với `transaction = false`, `AddPhase4AgentNativeTables`).
- **Khóa chính & Thời gian:** Mọi bảng dùng `id` kiểu `uuid` và `created_at`, `updated_at` kiểu `timestamptz` (UTC). `Asia/Ho_Chi_Minh` (`GMT+7`) dùng khi format tham số gửi VNPay, khi hiển thị, và cho ngày lịch nghiệp vụ Phase 4 (`CareScheduleService`, đếm số đơn/ngày của Agent PAT — `ADR-016`).
- **Tiền tệ (VND):** Đơn giá dùng `integer` (`1.000`–`50.000.000đ`), tổng tiền đơn và hạn mức/ngân sách P4 (`max_order_subtotal`, `budget_vnd`) dùng `bigint` kèm `BigintTransformer` sang `number`. Tuyệt đối không dùng `float`/`decimal` cho tiền tệ.
- **Dữ liệu nhạy cảm:** `users.password_hash`, `users.email_verify_token_hash` và `agent_tokens.token_hash` (P4) bắt buộc đặt `select: false`.

### 4.3. Validation, API Contract, Agent Auth & Swagger
- **Global Pipes:** `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` + `ParseUUIDPipe` cho route params UUID.
- **Query Boolean:** Tuyệt đối **không** dùng `@Type(() => Boolean)` cho query param (`isPetFriendly`, `isActive`). Bắt buộc dùng custom `@TransformBoolean()` (`'true' -> true`, `'false' -> false`).
- **Exception & Error Code:** Mọi lỗi nghiệp vụ phải ném `AppException` dùng hằng số trong `common/constants/error-codes.ts` (khớp mục 8 của [business-rules.md](./docs/requirements/business-rules.md)). Truy cập đơn hàng / orderItem / notification / agentToken / shoppingPlan / carePlan của user khác trả **`404`**, không trả `403`.
- **Agent PAT Default-Deny (P4):** Mọi route không gắn `@AgentScope('read' | 'plan' | 'order')` tự động từ chối Agent PAT (`403 AGENT_SCOPE_DENIED`). Chặn tuyệt đối `ADMIN` tạo/dùng PAT; rate limit `60 req/phút/token` tại core API; audit chỉ ghi mutating (`POST`/`PATCH`/`DELETE`) và lỗi `401`/`403`/`429` (fail-safe, đọc `X-MCP-Tool`).
- **Bypass Envelope:** `GET /api/v1/payments/vnpay-ipn` bypass cả `TransformResponseInterceptor` và `AllExceptionsFilter` để trả HTTP `200` JSON thô `{ "RspCode", "Message" }`; `GET /llms.txt` (P4) bypass prefix `/api/v1` và `TransformResponseInterceptor` để trả `text/plain`.
- **Swagger Docs & OpenAPI Typegen:** Mọi Controller và DTO mới bắt buộc có đầy đủ decorators (`@ApiTags`, `@ApiBearerAuth`, `@ApiOperation`, `@ApiProperty` / `@ApiPropertyOptional`) để `/docs` và `/docs-json` (nguồn sinh `mcp-server/src/generated/openapi.d.ts` bằng `openapi-typescript`) luôn đồng bộ.

### 4.4. Concurrency, Pure Services & Events
- **4 Pure Domain Services (`PlantMatchScoringService`, `OrderPricingService`, `OrderStateTransitionGuard`, `CareScheduleService`):** Không được inject TypeORM `Repository` hay `DataSource` để đảm bảo unit test table-driven chạy thuần túy.
- **Chống Deadlock & Race Condition:**
  - `POST /orders` (JWT & Agent PAT): khóa theo thứ tự cố định **`agent_tokens` (`FOR UPDATE`, khi dùng PAT) → `users` (`FOR UPDATE`) → `shopping_plans` (`FOR UPDATE`, khi có `shoppingPlanId`) → sắp xếp `items` theo `productId` tăng dần** và trừ kho bằng atomic `UPDATE products ... RETURNING`.
  - Hoàn kho/điểm khi hủy giữ thứ tự `users` → `products` (chống AB-BA deadlock).
  - `PATCH /admin/products/:id/stock`: cập nhật nguyên tử `stock + delta >= 0`.
  - Chuyển trạng thái đơn / IPN / Cron: chỉ chạy hoàn kho/điểm hoặc cộng điểm khi `UPDATE` có `affected === 1`.
  - Review rating recalc: `SELECT ... FOR UPDATE` dòng `products` trong cùng transaction.
- **Sự kiện nội bộ (`@nestjs/event-emitter`):**
  - `product.restocked`: chỉ phát từ Admin restock **sau khi transaction commit** khi `oldStock === 0 && newStock > 0` và sản phẩm khả dụng (không phát khi hủy đơn).
  - `order.placed_by_agent` (P4): chỉ phát từ `POST /orders` **sau khi transaction đặt đơn bởi Agent PAT commit** để tạo thông báo `AGENT_ORDER_PLACED`.
  - Mọi listener phải bọc `try/catch` fail-safe (lỗi chỉ log `ERROR`).

### 4.5. Testing & Phạm vi V1 / Phase 4
- **Coverage Integrity:** Đảm bảo `lines >= 70%` và `statements >= 70%` trên cả `plantshop-api` và `mcp-server/` (P4); **cấm** loại trừ file nghiệp vụ khỏi `collectCoverageFrom` để làm đẹp số liệu.
- **Standalone `mcp-server/` & `frontend/` (P4):** `mcp-server/` có `package.json`/TS/ESLint/Jest/`Dockerfile`/CI job riêng (không npm workspaces). `frontend/` quản lý trong git từ `T-401`, chạy local cổng `5173` (chưa đóng container Docker ở P4).
- **Out-of-Scope V1:** Không tự ý thêm chat, khách hủy đơn sau xác nhận, đổi/trả sau `DELIVERED`, hoàn tiền API VNPay, danh mục đa cấp, lấy lại `paymentUrl`, sửa/xóa review của khách, dọn ảnh mồ côi, quên/đổi mật khẩu, `PATCH /users/me`, Admin dashboard, hoặc endpoint mock IPN trong API.
- **Out-of-Scope Phase 4:** Không tự ý thêm WebMCP (`navigator.modelContext`), `/.well-known/mcp.json`, OAuth 2.1, đặt đơn `VNPAY` trực tiếp qua Agent, chatbot AI nhúng trên web, Admin MCP tools, proactive Care Plan Cron / auto-create trên `DELIVERED` / email nhắc tưới, `PATCH /agent-tokens/:id`, audit cho `GET 200`, `POST /shopping-plans/:id/convert-order` hay trang checkout riêng.
