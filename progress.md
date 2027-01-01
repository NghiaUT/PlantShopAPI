# Project Progress — PlantShop API

> **Mục đích:** Lưu giữ trạng thái triển khai sống (Live Status) và nhật ký xuyên suốt các phiên làm việc. Mọi AI Agent và lập trình viên **bắt buộc đọc file này đầu tiên** trước khi bắt đầu một task mới và **cập nhật ngay sau khi hoàn thành task**.
> **Tham chiếu:** [docs/planning/task.md](./docs/planning/task.md) | [docs/planning/implementation-plan.md](./docs/planning/implementation-plan.md) | [AGENTS.md](./AGENTS.md)

---

## 1. Live Status Dashboard

| Hạng mục                            | Trạng thái hiện tại                                                                                                     |
| :---------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| **Phase hiện tại**                  | Phase 4 — Hoàn thành toàn bộ (`17/17` tasks Phase 4; đã nghiệm thu M4)                                                 |
| **Milestone mục tiêu**              | **Đã đạt M1, M2, M3 và M4 — Agent-Native Web & Standalone MCP**                                                         |
| **Tiến độ Docs & Planning**         | `100%` (Hoàn tất đồng bộ Phase 1–4 trên `PRD.md`, `requirements/`, `architecture/`, `planning/`, `progress.md`, `AGENTS.md`) |
| **Tiến độ Implementation Tasks**    | `50 / 50` (`T-101`..`T-306`, `T-401`..`T-417` hoàn thành)                                                              |
| **Task tiếp theo (Next Unblocked)** | Không còn task tồn đọng (Hoàn tất `50/50` tasks)                                                                       |
| **Blockers / Open Decisions**       | Không có                                                                                                                |
| **Cập nhật lần cuối**               | `2026-12-31`                                                                                                            |

---

## 2. Session Log (Mới nhất lên trên)

### [2026-12-31] — Hoàn thành Task T-417 (`README.md` Phase 4 & MCP Guide, Full Regression Test, Coverage Gate & Fresh Docker Build — Nghiệm thu M4)

- **Task đã xử lý:** `T-417` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Cập nhật `README.md`:** bổ sung danh sách đủ 60 REST endpoints (kèm `GET /llms.txt` và `/uploads/*`), hướng dẫn chạy `mcp-server/` (Docker `:3001` & local), cấu hình JSON cho **Cursor**, **VS Code**, **Antigravity** và **MCP Inspector**, ghi chú rõ hạn chế PAT (`ps_pat_...`) với các OAuth 2.1 DCR connectors, hướng dẫn chạy `frontend/` local `:5173` và tài liệu kiểm thử Phase 4.
- **Kiểm chứng đã chạy:**
  - `plantshop-api` (root): `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass (`0 errors, 0 warnings`); `npm.cmd run test:cov` Pass (`38/38` suites, `1404/1404` tests, `98.91%` Stmts, `93.99%` Branch, `96.07%` Funcs, `98.95%` Lines); `npm.cmd run test:e2e` Pass (`6/6` suites, `56/56` tests, gồm `IT-01`..`IT-07`).
  - `mcp-server/`: `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass (`0 errors, 0 warnings`); `npm.cmd run test:cov` Pass (`12/12` suites, `106/106` tests, `100%` Stmts, `98.05%` Branch, `100%` Funcs, `100%` Lines); `npm.cmd run test:int` Pass (`1/1` suite, `4/4` tests, `IT-08`).
  - `frontend/`: `npm.cmd --prefix frontend run lint` Pass (`0 errors`, 3 pre-existing warnings); `npm.cmd --prefix frontend run build` Pass (`tsc -b && vite build`, `1689` modules transformed).
  - **Fresh Docker Build (Gate C):** 4/4 services `healthy` (`postgres`, `mailpit`, `api`, `mcp-server`); `GET http://localhost:3000/health` (`200`, `{"status":"ok","database":"up"}`), `GET http://localhost:3000/llms.txt` (`200`, `text/plain; charset=utf-8`, `1543` bytes), `GET http://localhost:3001/health` (`200`, `{"status":"ok","service":"plantshop-mcp-server"}`).
- **Bước kế tiếp:** Hoàn tất **Milestone M4 (`50/50` tasks)**; chờ người dùng duyệt kế hoạch atomic commit.

### [2026-12-31] — Hoàn thành Task T-416 (E2E Tests Phase 4 trên PostgreSQL `IT-05`..`IT-07` & MCP Integration Test `IT-08`)

- **Task đã xử lý:** `T-416` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **E2E Tests Phase 4 (`test/phase4-e2e.e2e-spec.ts`, `test/utils/e2e-test-app.helper.ts`):** cập nhật helper loại trừ `GET /llms.txt` khỏi `/api/v1` và `TRUNCATE` đủ 16 bảng; hoàn thiện đầy đủ kịch bản `IT-05` (Default-Deny, Scope, chặn `ADMIN`, rate limit `60 req/phút/token`, audit `403`/`429` không ghi `GET 200`), `IT-06` (`Promise.all` convert `shoppingPlanId` đúng 1 lần, `maxOrdersPerDay = 1`, concurrency đặt đơn + hủy đơn không deadlock), `IT-07` (VNPay/subtotal/points guards, `AGENT_ORDER_PLACED`, cô lập hủy đơn theo token) và `test-plan.md` §4.3 (vòng đời 5 PAT, Web Handoff, Care Plan rules, `GET /llms.txt`).
  - **MCP Integration Test `IT-08` (`mcp-server/src/integration/mcp-e2e.int-spec.ts`, `mcp-server/jest.int.config.cjs`, `mcp-server/jest.config.cjs`, `mcp-server/eslint.config.mjs`):** kiểm thử `@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport` → `mcp-server` → `plantshop-api` thật (Guest tools, chuỗi PAT `create_shopping_plan` → `preview_plan_checkout` → `create_care_plan` → `get_due_care_tasks` → `log_care_action` → `place_cod_order_from_plan`, kiểm tra `agent_audit_logs.mcp_tool` và Guest IP rate limit `30 req/phút/IP`).
  - **Khắc phục Deadlock Audit (`src/modules/agent-audit/agent-audit.service.ts`):** khóa `FOR KEY SHARE` trên `agent_tokens` trước khi insert `agent_audit_logs` (cùng thứ tự `agent_tokens -> users` với `OrdersService`) kèm retry `40P01`.
- **Kiểm chứng đã chạy:**
  - Root (`plantshop-api`): `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass (`0 errors, 0 warnings`); `npm.cmd run test:cov` Pass (`38 passed, 38 total` suites; `1404 passed, 1404 total` tests; `98.91%` Stmts, `93.99%` Branch, `96.07%` Funcs, `98.95%` Lines); `npm.cmd run test:e2e` Pass (`6 passed, 6 total` suites; `56 passed, 56 total` tests).
  - `mcp-server/`: `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass (`0 errors, 0 warnings`); `npm.cmd run test:cov` Pass (`12 passed, 12 total` suites; `106 passed, 106 total` tests; `100%` Stmts, `98.05%` Branch, `100%` Funcs, `100%` Lines); `npm.cmd run test:int` Pass (`1 passed, 1 total` suite; `4 passed, 4 total` tests).
- **Bước kế tiếp:** Triển khai **`T-417`** (Hoàn thiện `README.md`, Full Regression Test, Coverage Gate & Fresh Docker Build — Nghiệm thu M4).

### [2026-12-30] — Hoàn thành Task T-415 (Frontend Phase 4: Agent Hub, Shopping Plans Handoff, Care Plans & `AGENT_ORDER_PLACED`)

- **Task đã xử lý:** `T-415` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Types, API & Error Mapping (`frontend/src/types/api.ts`, `frontend/src/api/agent.ts`, `frontend/src/lib/format.ts`):** bổ sung types/endpoints Phase 4 (`AgentToken`, `AgentAuditLog`, `ShoppingPlan`, `ShoppingPlanCheckoutPreview`, `CarePlan`, `CareLog`, `NotificationType.AGENT_ORDER_PLACED`, `CreateOrderPayload.shoppingPlanId?`) và thông báo lỗi tiếng Việt cho 11 mã lỗi Phase 4.
  - **Handoff qua Giỏ hàng (`frontend/src/context/CartContext.tsx`, `frontend/src/pages/shop/CheckoutPage.tsx`):** mở rộng `plantshop_cart_v1` tương thích ngược V1/V2 với `shoppingPlanId`, hàm `loadPlanItems` & `clearShoppingPlanId`, banner liên kết kế hoạch và truyền `shoppingPlanId` khi `POST /api/v1/orders`.
  - **3 màn hình Phase 4 & Thông báo (`AgentHubPage.tsx`, `ShoppingPlansPage.tsx`, `CarePlansPage.tsx`, `NotificationsPage.tsx`, `App.tsx`, `MainLayout.tsx`):** hoàn thiện `/agent-hub`, `/plans` & `/agent/checkout/:planId`, `/care-plans` và hiển thị `AGENT_ORDER_PLACED` kèm link `/orders/:orderId`.
- **Kiểm chứng đã chạy:**
  - `frontend/`: `npm.cmd run lint` Pass (`0 errors, 3 warnings` có sẵn); `npm.cmd run build` Pass (`tsc -b && vite build`, `✓ 1689 modules transformed`, `✓ built in 4.52s`).
- **Bước kế tiếp:** Triển khai **`T-416`** (E2E/Integration Tests `IT-05`..`IT-08`).

### [2026-12-30] — Hoàn thành Task T-414 (`GET /llms.txt`, `docker-compose.yml` `mcp-server` & Swagger `/docs` Audit)

- **Task đã xử lý:** `T-414` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Discovery `GET /llms.txt` (`src/modules/llms/`, `src/main.ts`, `src/app.module.ts`):** tạo `LlmsModule`, `LlmsController` (`@Public()`, `@BypassEnvelope()`, `@Header('Content-Type', 'text/plain; charset=utf-8')`) và `LlmsService` công bố tổng quan PlantShop, `MCP_PUBLIC_URL`, Guest Mode tools, `${FRONTEND_BASE_URL}/agent-hub`, 3 PAT scopes (`read`, `plan`, `order`), quy tắc an toàn Default-Deny / VNPay Web Handoff / COD opt-in và link `/docs`, `/docs-json`; loại trừ `GET /llms.txt` khỏi global prefix `/api/v1`.
  - **Docker Compose (`docker-compose.yml`):** bổ sung service `mcp-server` (`build: ./mcp-server`, `depends_on: api: condition: service_healthy`, cổng `${MCP_PORT:-3001}`, healthcheck `/health`, truyền `API_BASE_URL`, `FRONTEND_BASE_URL`, `MCP_PORT`, `MCP_GUEST_RATE_LIMIT_PER_MINUTE`).
  - **Swagger `/docs` & OpenAPI Types (`src/main.ts`, `mcp-server/src/generated/openapi.d.ts`):** cập nhật mô tả Swagger Phase 4, rà soát đồng bộ 21 controllers / 60 endpoints và sinh lại `openapi.d.ts` khớp 60 operations (bao gồm `/llms.txt`).
  - **Unit Tests (`llms.service.spec.ts`, `llms.controller.spec.ts`, `agent-audit.interceptor.spec.ts`):** hoàn thiện 7 unit tests cho `LlmsService` & `LlmsController` (`0 it.todo`), cập nhật `LlmsController` vào `EXPECTED_APP_CONTROLLERS` của ma trận Default-Deny.
- **Kiểm chứng đã chạy:**
  - Root (`plantshop-api`): `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass (`0 errors, 0 warnings`); `npm.cmd run test:cov` Pass (`38 passed, 38 total` suites; `1402 passed, 1402 total` tests; `99%` Stmts, `94.11%` Branch, `96.21%` Funcs, `99.05%` Lines).
  - `mcp-server/`: `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass (`0 errors, 0 warnings`); `npm.cmd run test:cov` Pass (`12 passed, 12 total` suites; `104 passed, 104 total` tests; `100%` Stmts, `98.85%` Branch, `100%` Funcs, `100%` Lines).
- **Bước kế tiếp:** Triển khai **`T-415`** (Frontend Phase 4) & **`T-416`** (E2E Tests `IT-05`..`IT-08`).

### [2026-12-30] — Hoàn thành Task T-413 (2 MCP Direct Order Tools & Unit Tests `mcp-server/`)

- **Task đã xử lý:** `T-413` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **OpenAPI Types (`mcp-server/src/generated/openapi.d.ts`):** đồng bộ lại từ Swagger `/docs-json` sau `T-412` (bổ sung `shoppingPlanId`, optional `items`/`receiverName`/`phone`/`address` trên `CreateOrderDto` và `createdByAgentTokenId` trên response đơn hàng).
  - **2 MCP Direct Order Tools (`mcp-server/src/tools/agent-orders.tools.ts`, `mcp-server/src/tools/index.ts`):** đăng ký `place_cod_order_from_plan` (`POST /orders`, chỉ gửi `shoppingPlanId`, `paymentMethod: 'COD'`, `usedPoints?`, gắn `destructiveHint: true`) và `cancel_agent_order` (`PATCH /orders/:id/cancel`, `cancelReason?`, gắn `destructiveHint: true`).
  - **Guardrail Error Mapping (`mcp-server/src/client/plantshop-api.client.ts`):** bổ sung `mapGuardrailErrorToMcpMessage` dịch rõ các mã `AGENT_PAYMENT_METHOD_NOT_ALLOWED`, `AGENT_ORDER_AMOUNT_EXCEEDED`, `AGENT_DAILY_ORDER_LIMIT_EXCEEDED`, `AGENT_POINTS_NOT_ALLOWED` và `AGENT_ORDER_CANCEL_FORBIDDEN` sang hướng dẫn `preview_plan_checkout` / `handoffUrl` hoặc hủy đơn trên Web `/orders`.
  - **Unit Tests (`mcp-server/src/tools/agent-orders.tools.spec.ts`):** phủ đăng ký tool, `destructiveHint: true`, validate schema `zod`, payload `POST /orders` & `PATCH /orders/:id/cancel`, forwarding `Authorization` + `X-MCP-Tool`, và ánh xạ lỗi guardrail/scope/cancel (`0 it.todo`).
- **Kiểm chứng đã chạy:**
  - `mcp-server/`: `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass; `npm.cmd run test:cov` Pass (`12 passed, 12 total` suites; `104 passed, 104 total` tests; `100%` Stmts, `98.85%` Branch, `100%` Funcs, `100%` Lines).
- **Bước kế tiếp:** Triển khai **`T-414`** (`GET /llms.txt`, cập nhật `docker-compose.yml` service `mcp-server` & rà soát Swagger `/docs`).

### [2026-12-30] — Hoàn thành Task T-412 (Agent Direct COD Orders, Cancel theo Token & Event `order.placed_by_agent`)

- **Task đã xử lý:** `T-412` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Event & Entities (`src/common/events/order-placed-by-agent.event.ts`, `order.entity.ts`, `notification.entity.ts`, `notifications.constants.ts`):** định nghĩa `ORDER_PLACED_BY_AGENT_EVENT` (`OrderPlacedByAgentEvent`), ánh xạ `Order.createdByAgentTokenId` (`ON DELETE SET NULL`), mở rộng `NotificationMetadata` và `AGENT_ORDER_PLACED_NOTIFICATION_TITLE`.
  - **DTO & Controller (`create-order.dto.ts`, `order-response.dto.ts`, `orders.controller.ts`):** dùng `@ValidateIf((_obj, v) => v !== undefined)` cho `items`/`receiverName`/`phone`/`address`, thêm `createdByAgentTokenId` vào `OrderListItemResponseDto`, truyền `@CurrentAuthContext()` vào `create` và `cancel`.
  - **Orders & Notifications Services (`orders.service.ts`, `notifications.service.ts`):** triển khai luồng Agent Direct COD (`COD` only, bắt buộc `DRAFT` `shoppingPlanId`, cấm `items`/`shipping*`, khóa `agent_tokens -> users -> shopping_plans -> products ASC`, kiểm tra `maxOrdersPerDay` theo `GMT+7`, `maxOrderSubtotal`, `allowUsePoints`), cô lập hủy đơn theo `created_by_agent_token_id` (`403 AGENT_ORDER_CANCEL_FORBIDDEN`), phát `order.placed_by_agent` sau commit và listener fail-safe tạo thông báo `AGENT_ORDER_PLACED`.
  - **Unit Tests (`orders.service.spec.ts`, `notifications.service.spec.ts`):** hoàn thiện đầy đủ unit tests cho tất cả nhánh `T-412` (`0 it.todo`).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build`: Pass (`0 errors, 0 warnings`).
  - `npm.cmd run test:cov`: Pass (`36 passed, 36 total` suites; `1395 passed, 1395 total` tests; `98.99%` Stmts, `94.1%` Branch, `96.18%` Funcs, `99.04%` Lines).
- **Bước kế tiếp:** Triển khai **`T-413`** (2 MCP Direct Order Tools `place_cod_order_from_plan`, `cancel_agent_order` & Unit Tests `mcp-server/`).

### [2026-12-30] — Hoàn thành Task T-411 (5 MCP Care Tools, Resource `plantshop://care/due` & Prompt `daily-plant-care-briefing` trong `mcp-server/`)

- **Task đã xử lý:** `T-411` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **5 MCP Care Tools (`mcp-server/src/tools/care-plans.tools.ts`, `mcp-server/src/tools/index.ts`):** đăng ký `list_care_plans` (`GET /care-plans`, `readOnlyHint: true`), `get_due_care_tasks` (`GET /care-plans/due`, `readOnlyHint: true`), `create_care_plan` (`POST /care-plans`, `readOnlyHint: false`, kiểm tra XOR `orderItemId`/`productId`), `update_care_plan` (`PATCH /care-plans/:id`, `readOnlyHint: false`, tách `carePlanId` khỏi body) và `log_care_action` (`POST /care-plans/:id/logs`, `readOnlyHint: false`, tách `carePlanId` khỏi body), chuyển tiếp `Authorization` + `X-MCP-Tool`.
  - **MCP Resource & Prompt (`mcp-server/src/resources/stage4-resources.ts`, `mcp-server/src/prompts/stage4-prompts.ts`):** bổ sung Resource `care-due` (`plantshop://care/due`, `GET /care-plans/due`, `application/json`) và Prompt `daily-plant-care-briefing` (gọi `get_due_care_tasks`, giải thích `careTips`, đề xuất `log_care_action` khi người dùng xác nhận).
  - **Unit Tests (`mcp-server/src/tools/care-plans.tools.spec.ts`, `stage4-resources.spec.ts`, `stage4-prompts.spec.ts`):** phủ toàn bộ 5 tools, schema `zod`, XOR `orderItemId`/`productId`, `Authorization` + `X-MCP-Tool`, Resource `plantshop://care/due` và Prompt `daily-plant-care-briefing`.
- **Kiểm chứng đã chạy:**
  - `mcp-server/`: `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass; `npm.cmd run test:cov` Pass (`11 passed, 11 total` suites; `99 passed, 99 total` tests; `100%` Stmts, `98.78%` Branch, `100%` Funcs, `100%` Lines).
- **Bước kế tiếp:** Triển khai **`T-412`** (Agent Direct COD Orders, Cancel theo Token & `AGENT_ORDER_PLACED`).

### [2026-12-29] — Hoàn thành Task T-409 (Unit Tests `>= 70%` lines & statements trong `mcp-server/` cho Stage 4.3)

- **Task đã xử lý:** `T-409` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Bổ sung 14 unit test cases cho các nhánh biên trong `mcp-server/src/`:**
    - `mcp-server/src/app.spec.ts` (+4): trả HTTP `500` JSON-RPC `-32603` khi `transport.handleRequest` lỗi trước khi gửi headers, không gửi `500` khi `res.headersSent === true`, chuyển tiếp `Authorization` + `X-MCP-Tool` qua `/mcp` `tools/call`, và từ chối bypass rate limit với `Authorization` chỉ chứa khoảng trắng.
    - `mcp-server/src/client/plantshop-api.client.spec.ts` (+3): fallback `Unable to reach PlantShop API` khi `fetch` reject không phải `Error`, các nhánh `normalizeErrorMessage` (`message: []`, top-level `message`, string `error`, blank `statusText`), và `mapApiErrorToMcpMessage` cho `403`/`429` thiếu `errorCode`.
    - `mcp-server/src/middleware/guest-rate-limit.spec.ts` (+2): fallback về `req.ip` khi `x-forwarded-for` rỗng/khoảng trắng và `pruneExpiredEntries` giữ lại entry còn hiệu lực khi `hitsByIp.size > 1000`.
    - `mcp-server/src/tools/catalog.tools.spec.ts` (+3): `formatToolError` với `Error` chuẩn và kiểm tra biên `zod` cho `search_products`, `recommend_plants`.
    - `mcp-server/src/tools/shopping-plans.tools.spec.ts` (+2): kiểm tra biên `zod` cho `create_shopping_plan`, `update_shopping_plan`.
- **Kiểm chứng đã chạy:**
  - `mcp-server/`: `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass; `npm.cmd run test:cov` Pass (`10 passed, 10 total` suites; `90 passed, 90 total` tests; `100%` Stmts, `98.77%` Branch, `100%` Funcs, `100%` Lines).
- **Bước kế tiếp:** Triển khai **`T-411`** (5 MCP Care Tools, Resource & Prompt) và **`T-412`** (Agent Direct COD Orders & `AGENT_ORDER_PLACED`).

### [2026-12-29] — Hoàn thành Task T-408 (Implement MCP Tools, Resources & Prompts giai đoạn 1 trong `mcp-server/`)

- **Task đã xử lý:** `T-408` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Tool Helpers & 14 MCP Tools (`mcp-server/src/tools/`):** triển khai `registerMcpTool` (tránh lỗi TS2589/OOM của `zod-compat`), `buildApiContext`, `formatToolSuccess`, `formatToolError`, `runApiTool` và đăng ký đủ 14 tools thuộc 4 nhóm: Catalog (`list_categories`, `search_products`, `get_product_detail`, `recommend_plants`), Profile & Orders (`get_my_profile`, `list_my_orders`, `get_order_detail`), Wishlist & Notify (`list_wishlist`, `manage_wishlist`, `list_notifications`), Shopping Plans (`list_shopping_plans`, `create_shopping_plan`, `update_shopping_plan`, `preview_plan_checkout`); chuyển tiếp `Authorization` + `X-MCP-Tool` và giữ nguyên ranh giới chưa đăng ký tools của `T-411`/`T-413`.
  - **3 MCP Resources & 2 MCP Prompts (`mcp-server/src/resources/stage4-resources.ts`, `mcp-server/src/prompts/stage4-prompts.ts`):** triển khai `plantshop://categories`, `plantshop://me/summary`, `plantshop://plans/{planId}` cùng 2 prompts `plan-green-space` và `track-orders-and-restock` hướng dẫn rõ tới Agent Hub / `handoffUrl`.
  - **Unit Tests (`mcp-server/src/**/*.spec.ts`):** bổ sung bộ unit tests cho 14 tools, 3 resources và 2 prompts (`0 it.todo` còn lại).
- **Kiểm chứng đã chạy:**
  - `mcp-server/`: `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass; `npm.cmd run test:cov` Pass (`10 passed, 10 total` suites; `76 passed, 76 total` tests; `99.32%` Stmts, `90.18%` Branch, `100%` Funcs, `99.31%` Lines; `100%` Stmts/Lines trên toàn bộ Stage 4.3 `tools/`, `resources/`, `prompts/`)
- **Bước kế tiếp:** Triển khai **`T-409`** (hoàn thiện/đối soát Unit Tests Stage 4.3 `mcp-server/`).

### [2026-12-29] — Hoàn thành Task T-407 (Khởi tạo Standalone `mcp-server/` & CI Job riêng)

- **Task đã xử lý:** `T-407` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Standalone `mcp-server/` (`mcp-server/package.json`, `tsconfig*.json`, `eslint.config.mjs`, `jest.config.cjs`, `Dockerfile`):** khởi tạo package độc lập (không npm workspaces, giữ nguyên root `package.json`), cấu hình `generate:types` (`openapi-typescript` từ `/docs-json`) và sinh `mcp-server/src/generated/openapi.d.ts`.
  - **MCP Streamable HTTP & Middleware (`src/config/env.ts`, `src/middleware/guest-rate-limit.ts`, `src/client/plantshop-api.client.ts`, `src/app.ts`, `src/index.ts`):** triển khai `loadMcpEnv`, Guest IP rate limit `30 req/phút/IP` (bypass khi có `Authorization`), `PlantShopApiClient` chuyển tiếp `Authorization` + `X-MCP-Tool` kèm `mapApiErrorToMcpMessage`, `GET /health` và `POST/GET/DELETE /mcp` qua `StreamableHTTPServerTransport`.
  - **Root Exclusions & CI (`.github/workflows/ci.yml`, `tsconfig*.json`, `eslint.config.mjs`, `.prettierignore`, `.dockerignore`):** loại trừ `mcp-server/` khỏi pipeline root và bổ sung job CI riêng `mcp-server` (`format:check`, `lint`, `build`, `test:cov`).
  - **Unit Tests (`mcp-server/src/**/*.spec.ts`):** bổ sung 45 unit tests cho env, Guest rate limiter, REST client/error mapper và Express `/health` + `/mcp`.
- **Kiểm chứng đã chạy:**
  - `mcp-server/`: `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build` Pass; `npm.cmd run test:cov` Pass (`4 passed, 4 total` suites; `45 passed, 45 total` tests; `98.86%` Stmts, `98.85%` Lines)
  - Root `plantshop-api`: `npm.cmd run format:check`, `npm.cmd run lint`, `npx.cmd tsc --noEmit`, `npm.cmd run build` Pass; `npm.cmd run test:cov` Pass (`36 passed, 36 total` suites; `1367 passed, 1367 total` tests; `99.12%` Stmts, `99.18%` Lines)
  - `npm.cmd run test:e2e` / `docker compose`: Not run (không thuộc AC của `T-407`)
- **Bước kế tiếp:** Triển khai **`T-408`** (Implement MCP Tools, Resources & Prompts giai đoạn 1).

### [2026-12-29] — Hoàn thành Task T-406 (Mở rộng `POST /api/v1/orders` nhận `shoppingPlanId?` chuyển `DRAFT -> CONVERTED` nguyên tử & Unit Tests Stage 4.2)

- **Task đã xử lý:** `T-406` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **DTO & Swagger (`src/modules/orders/dto/create-order.dto.ts`, `src/modules/orders/orders.controller.ts`):** bổ sung trường tùy chọn `shoppingPlanId?: string` (`@ValidateIf((_obj, value: unknown) => value !== undefined)` + `@IsUUID('4')` + `@ApiPropertyOptional`, từ chối `null` và UUID không hợp lệ bằng `400 VALIDATION_ERROR`) và cập nhật Swagger decorators (`@ApiOperation`, `@ApiNotFoundResponse`, `@ApiConflictResponse`) trên `POST /api/v1/orders`.
  - **Atomic Plan Conversion (`src/modules/orders/orders.service.ts`):** mở rộng `OrdersService.createCustomerOrder` trong cùng transaction đặt hàng theo đúng thứ tự khóa chống deadlock `users (FOR UPDATE) -> shopping_plans (FOR UPDATE) -> products (sort productId ASC)` (`FR-032`, `BR-032`, `BR-036`, `ADR-018`, `ADR-019`); kiểm tra sở hữu `404 NOT_FOUND` và trạng thái `DRAFT` (`409 SHOPPING_PLAN_NOT_DRAFT`), giữ nguyên `items` giỏ hàng tự do cho Web JWT, và cập nhật nguyên tử `status = 'CONVERTED', converted_order_id = order.id` (`WHERE id = :planId AND user_id = :userId AND status = 'DRAFT'`, `affected === 1`, rollback nếu khác `1`); giữ sạch ranh giới với luồng Agent PAT Direct COD của `T-412`.
  - **Unit Tests Stage 4.2 (`src/modules/orders/orders.service.spec.ts`):** bổ sung `14` test cases phủ validation `shoppingPlanId` (UUIDv4, omit, invalid/rỗng/non-v4/`null`), thứ tự khóa `users -> shopping_plans -> products ASC`, tự do giỏ hàng Web JWT (COD & VNPAY), `404 NOT_FOUND`, `409 SHOPPING_PLAN_NOT_DRAFT` (`CONVERTED`, `ARCHIVED`, `affected !== 1`) và rollback khi `INSUFFICIENT_STOCK` / `POINTS_NOT_ENOUGH`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (exit code `0` — `36 passed, 36 total` suites; `1367 passed, 1367 total` tests; `99.12%` Stmts, `94.72%` Branch, `96.13%` Funcs, `99.18%` Lines; `modules/orders` đạt `98.87%` Stmts / `98.83%` Lines; `modules/shopping-plans` đạt `98.95%` Stmts / `98.91%` Lines)
  - `npm.cmd run test:e2e` / `docker compose`: Not run (không thuộc AC của `T-406`; `IT-06` chạy ở `T-416`)
- **Bước kế tiếp:** Triển khai Wave 2 — **`T-407`** (Khởi tạo Standalone `mcp-server/`) song song **`T-412`** (Mở rộng `OrdersModule` cho Agent Direct COD & `order.placed_by_agent`).

### [2026-12-29] — Hoàn thành Task T-410 (Implement pure service `CareScheduleService` `GMT+7` & `CarePlansModule` Pull-based + Unit Tests)

- **Task đã xử lý:** `T-410` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Pure GMT+7 Helper & Domain Service (`src/common/utils/gmt7-calendar.util.ts`, `src/modules/care-plans/services/care-schedule.service.ts`):** triển khai helper ngày lịch thuần `Asia/Ho_Chi_Minh` (`GMT+7`) bất biến trước timezone OS/container (`toGmt7CalendarDate`, `addCalendarDays`, `diffCalendarDays`, `getGmt7DayBoundsUtc`) và pure service `CareScheduleService` (0 dependency DB, export từ `CarePlansModule`) tính động `nextWateringDate`, `isDue`, `overdueDays`, `todayGmt7` theo `BR-035`, `NFR-019`, `ADR-016`.
  - **`CarePlansModule` Pull-based (`src/modules/care-plans/`, `src/app.module.ts`):** ánh xạ 1-1 entities `CarePlan` & `CareLog` với `care_plans`/`care_logs` (`AddPhase4AgentNativeTables`), hoàn thiện DTOs + Swagger decorators (`@TransformBoolean()` trên `CarePlansQueryDto.isActive`, `@ValidateIf((_obj, value) => value !== undefined)` chặn `null` trên trường non-nullable ở `CreateCarePlanDto`/`UpdateCarePlanDto`/`CreateCareLogDto`, giữ nullable cho `lightNote`/`lastWateredAt`/`note`), expose đủ 7 endpoints `CUSTOMER`-only với `@AgentScope('read' | 'plan')` ở mức method theo `BR-031`, khai báo route tĩnh `GET /care-plans/due` trước `GET /care-plans/:id`, cô lập sở hữu `404 NOT_FOUND` (`BR-036`), khóa `pessimistic_write` trong 1 transaction trên `POST /care-plans/:id/logs` (chỉ cập nhật `last_watered_at` khi `actionType === 'WATER'` và mới hơn giá trị cũ), không chứa Cron/auto-create/email Out-of-Scope.
  - **Unit Tests (`care-schedule.service.spec.ts`, `care-plans.service.spec.ts`, `agent-audit.interceptor.spec.ts`):** bổ sung table-driven tests biên ngày `GMT+7` phủ đủ 6 nhóm `test-plan.md` §2.4, unit tests toàn bộ 7 endpoints, `ValidationPipe` chặn `null` và cập nhật ma trận reflection `@AgentScope` toàn `AppModule`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (exit code `0` — `36 passed, 36 total` suites; `1353 passed, 1353 total` tests; `99.12%` Stmts, `94.68%` Branch, `96.12%` Funcs, `99.17%` Lines; `modules/care-plans*` & `gmt7-calendar.util.ts` đạt `100%` Stmts / `100%` Lines)
  - `npm.cmd run test:e2e` / `docker compose`: Not run (không thuộc AC của `T-410`)
- **Bước kế tiếp:** Triển khai **`T-406`** — Mở rộng `POST /api/v1/orders` nhận `shoppingPlanId?` (chuyển `DRAFT -> CONVERTED` nguyên tử) & Unit Tests Stage 4.2.

### [2026-12-29] — Hoàn thành Task T-405 (Implement `ShoppingPlansModule`: `POST/GET/PATCH`, `archive` & `checkout-preview` dùng `OrderPricingService`)

- **Task đã xử lý:** `T-405` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **`ShoppingPlansModule` (`src/modules/shopping-plans/`):** triển khai `shopping-plans.constants.ts`, entities `ShoppingPlan` & `ShoppingPlanItem` ánh xạ 1-1 bảng `shopping_plans`/`shopping_plan_items` (`bigintTransformer` trên `budgetVnd`, `shopping_plan_status_enum`, `uq_shopping_plan_items_plan_product`), đầy đủ DTOs + Swagger decorators (`CreateShoppingPlanDto`, `UpdateShoppingPlanDto` chặn `null` trên `title`/`items` & cho phép xóa `spaceProfile`/`budgetVnd`/`notes`, `ShoppingPlansQueryDto`, `CheckoutPreviewQueryDto`, các Response DTOs).
  - **Nghiệp vụ & Controller (`shopping-plans.service.ts`, `shopping-plans.controller.ts`, `src/app.module.ts`):** expose đủ 6 endpoints (`POST/GET /shopping-plans`, `GET/PATCH /shopping-plans/:id`, `PATCH /shopping-plans/:id/archive`, `GET /shopping-plans/:id/checkout-preview`) giới hạn `@Roles(UserRole.CUSTOMER)`, gắn `@AgentScope('read' | 'plan')` ở mức method theo `BR-031`, không tạo endpoint Out-of-Scope `convert-order` (`ADR-018`), cô lập sở hữu `404 NOT_FOUND` (`BR-036`); khóa `pessimistic_write` khi sửa/lưu trữ (`409 SHOPPING_PLAN_NOT_DRAFT`), `archive` idempotent (chặn `CONVERTED`), `checkout-preview` không khóa kho gọi `OrderPricingService` tính giá live, gắn `availabilityStatus` từng dòng & trả `handoffUrl`.
  - **Unit Tests (`shopping-plans.service.spec.ts`, `agent-audit.interceptor.spec.ts`):** bổ sung `35` test cases cho `ShoppingPlansModule` và cập nhật ma trận reflection `@AgentScope` toàn `AppModule`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (exit code `0` — `34 passed, 34 total` suites; `1304 passed, 1304 total` tests; `99.03%` Stmts, `94.8%` Branch, `95.61%` Funcs, `99.09%` Lines; `modules/shopping-plans` đạt `98.95%` Stmts / `98.91%` Lines)
  - `npm.cmd run test:e2e` / `docker compose`: Not run (không thuộc AC của `T-405`)
- **Bước kế tiếp:** Hợp nhất & kiểm định **`T-410`**, sau đó triển khai **`T-406`**.

### [2026-12-29] — Hoàn thành Task T-404 (Implement `AgentAuditModule`, `AgentAuditInterceptor`, `GET /agent-tokens/audit-logs`, gắn `@AgentScope` lên API V1 & Unit Tests Stage 4.1)

- **Task đã xử lý:** `T-404` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **`AgentAuditModule` (`src/modules/agent-audit/`):** triển khai `agent-audit.constants.ts` (giới hạn cột DB, tập method đột biến `POST`/`PATCH`/`DELETE`, mã lỗi `401`/`403`/`429`, helper `WeakMap` actor & `WeakSet` chống double-logging), entity `AgentAuditLog` ánh xạ 1-1 bảng `agent_audit_logs`, `AgentAuditLogsQueryDto`, `AgentAuditLogItemResponseDto` (đủ 12 trường Swagger), `AgentAuditService` (ghi fail-safe `try/catch`, chuẩn hóa/cắt cột + `X-MCP-Tool`, trích xuất `resourceType`/`resourceId` kiểm tra UUID, truy vấn phân trang `createdAt DESC, id DESC` cô lập `userId`) và `AgentAuditController` expose `GET /api/v1/agent-tokens/audit-logs` (`CUSTOMER` JWT-only, không `@AgentScope`, không `ThrottlerGuard`).
  - **Audit Lifecycle Coordination (`src/common/interceptors/agent-audit.interceptor.ts`, `src/common/filters/all-exceptions.filter.ts`, `src/modules/agent-tokens/agent-tokens.service.ts`, `src/app.module.ts`):** đăng ký `AgentAuditModule` trước `AgentTokensModule` và `APP_INTERCEPTOR` theo thứ tự `[TransformResponseInterceptor, AgentAuditInterceptor]`; `AgentAuditInterceptor` bỏ qua VNPay IPN, JWT/`@Public()` và `GET 200`, ghi mutating success + lỗi Pipes/Controller/Service fail-safe; phối hợp `AllExceptionsFilter` + `attachAgentAuditActor` trong `AgentTokensService.authenticatePat` để ghi đủ lỗi Guard `401`/`403`/`429` (khi xác định được `user_id`) trước khi trả JSON mà không ghi trùng và không lộ metadata actor.
  - **Ma trận `@AgentScope` V1 (`src/modules/{users,orders,wishlists,notifications}/*.controller.ts`):** gắn đúng đủ 10 endpoint V1 theo `BR-031` (`5 read`: `GET /users/me`, `GET /orders`, `GET /orders/:id`, `GET /wishlists`, `GET /notifications`; `3 plan`: `POST/DELETE /wishlists/:productId`, `PATCH /notifications/:id/read`; `2 order`: `POST /orders`, `PATCH /orders/:id/cancel`), giữ Default-Deny cho `/auth/*`, `/agent-tokens*`, `POST /reviews`, `/admin/*`, `/uploads/*`, `/payments/*`.
  - **Unit Tests Stage 4.1 (`src/modules/agent-audit/agent-audit.service.spec.ts`, `src/common/interceptors/agent-audit.interceptor.spec.ts`):** bổ sung `109` test cases (`84` + `25`) phủ entity, DTO/Swagger, helpers, fail-safe DB, phối hợp Guards + `AllExceptionsFilter` + chống double-logging và kiểm tra reflection ma trận `@AgentScope` trên toàn bộ 18 controllers đăng ký trong `AppModule`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (exit code `0` — `33 passed, 33 total` suites; `1269 passed, 1269 total` tests; `98.98%` Stmts, `95.26%` Branch, `95.03%` Funcs, `99.05%` Lines; `modules/agent-audit` đạt `99.53%` Stmts / `99.51%` Lines; `agent-audit.interceptor.ts` đạt `100%` Stmts / `100%` Lines)
  - `npm.cmd run test:e2e` / `docker compose`: Not run (không thuộc AC của `T-404`; `IT-05`..`IT-08` chạy ở Stage 4.6 / `T-416`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Hoàn tất trọn vẹn Stage 4.1 (`T-401`..`T-404`); các ràng buộc đặt/hủy đơn COD qua Agent PAT trên `POST /orders` và `PATCH /orders/:id/cancel` thuộc phạm vi `T-412` (Stage 4.5).
- **Bước kế tiếp:** Triển khai **`T-405`** — Implement `ShoppingPlansModule` (`POST/GET/PATCH`, `archive` & `checkout-preview` dùng `OrderPricingService`).

### [2026-12-29] — Hoàn thành Task T-403 (Implement `AgentTokensModule`, `DualAuthGuard`, `AgentScopeGuard` Default-Deny & `AgentRateLimitGuard`)

- **Task đã xử lý:** `T-403` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Error Codes & Auth Context (`src/common/constants/error-codes.ts`, `src/common/decorators/current-user.decorator.ts`, `src/common/decorators/agent-scope.decorator.ts`):** bổ sung đủ 12 mã lỗi Phase 4 (tổng `41` mã lỗi chuẩn `business-rules.md` §8), mở rộng `AuthenticatedRequest` với `AuthContext` (`JWT` | `PAT` không lộ `tokenHash`) + `@CurrentAuthContext()`, và tạo decorator `@AgentScope('read' | 'plan' | 'order')`.
  - **`AgentTokensModule` (`src/modules/agent-tokens/`):** triển khai entity `AgentToken` (`token_hash` `SHA-256` `unique` + `select: false`, `max_order_subtotal` dùng `bigintTransformer`, `scopes` kiểu `text[]`), `CreateAgentTokenDto`, Response DTOs kèm đầy đủ Swagger decorators, `AgentTokensService` (`create` khóa `users` `FOR UPDATE` chống vượt 5 active token & kiểm tra `isEmailVerified`/hạn mức env `BR-030`, sinh raw PAT `ps_pat_<64 hex>` trả 1 lần; `findAllByUser` sắp xếp `createdAt DESC`; `revoke` idempotent atomic + cô lập sở hữu `404`; `authenticatePat` kiểm tra `SHA-256`/hạn/thu hồi/role `CUSTOMER` + cập nhật `last_used_at` non-blocking fail-safe) và `AgentTokensController` (`POST/GET/DELETE /api/v1/agent-tokens` JWT-only & `CUSTOMER`-only, không có `PATCH`, không gắn `@AgentScope` hay `ThrottlerGuard`).
  - **Global Guard Pipeline (`src/common/guards/{jwt-auth,dual-auth,agent-rate-limit,agent-scope}.guard.ts`, `src/app.module.ts`):** thay thế `JwtAuthGuard` toàn cục bằng chuỗi `DualAuthGuard` → `AgentRateLimitGuard` (sliding window `60 req/phút/tokenId` với prune chống leak, trả `429 TOO_MANY_REQUESTS` trước khi `AgentScopeGuard` chặn để ngăn vòng lặp retry trên endpoint cấm) → `AgentScopeGuard` (Default-Deny `403 AGENT_SCOPE_DENIED`) → `RolesGuard`.
  - **Unit Tests (`src/modules/agent-tokens/agent-tokens.service.spec.ts`, `src/common/guards/agent-auth-guards.spec.ts`):** bổ sung `130` test cases (`89` cho entity/DTO/service/controller + `41` cho decorator/guards/thứ tự `APP_GUARD`/retry-loop rate limiting), giữ nguyên `auth-guards.spec.ts` pass 100%.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (exit code `0` — `31 passed, 31 total` suites; `1160 passed, 1160 total` tests; `98.91%` Stmts, `95.4%` Branch, `94.47%` Funcs, `98.99%` Lines; `common/guards/*` đạt `100%` Stmts/Branch/Funcs/Lines; `modules/agent-tokens` đạt `100%` Stmts/Lines trên service/controller/DTO)
  - `npm.cmd run test:e2e` / `docker compose`: Not run (không thuộc AC của `T-403`; `IT-05` chạy ở Stage 4.6 / `T-416`)
- **Quyết định / Lưu ý cho phiên sau:**
  - `AgentRateLimitGuard` được đặt trước `AgentScopeGuard` trong `AppModule` để mọi request mang PAT đã xác thực (kể cả vòng lặp retry vào endpoint bị chặn `403`) đều chịu trần `AGENT_TOKEN_RATE_LIMIT_PER_MINUTE` theo `NFR-016`.
  - Giữ ranh giới sạch với `T-404`: chưa tạo `AgentAuditModule`/`AgentAuditInterceptor`/`GET /agent-tokens/audit-logs` và chưa gắn `@AgentScope` lên các controller V1.
- **Bước kế tiếp:** Triển khai **`T-404`** — Implement `AgentAuditModule` (`AgentAuditInterceptor` + `GET /agent-tokens/audit-logs`), gắn `@AgentScope` lên API V1 & Unit Tests Stage 4.1.

### [2026-12-29] — Hoàn thành Task T-402 (Tạo & chạy 2 Migrations Phase 4: `AddAgentOrderPlacedNotificationEnum` & `AddPhase4AgentNativeTables`)

- **Task đã xử lý:** `T-402` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Enums & TypeORM Transaction Config (`src/common/enums/database.enums.ts`, `src/config/typeorm.config.ts`):** mở rộng `NotificationType.AGENT_ORDER_PLACED`, bổ sung 3 enums Phase 4 (`AgentScope`, `ShoppingPlanStatus`, `CareActionType`) và 2 `PG_ENUM_NAMES` (`SHOPPING_PLAN_STATUS`, `CARE_ACTION_TYPE`; giữ `AgentScope` dạng `text[]`); cấu hình `migrationsTransactionMode: 'each'` trong `buildTypeOrmOptions(...)` để TypeORM 0.3.20 chấp nhận `transaction = false` trên migration P4a mà không ném `ForbiddenTransactionModeOverrideError` trong khi vẫn giữ transaction độc lập cho các migration khác (`ADR-019`).
  - **Migration P4a (`src/database/migrations/1798100000000-AddAgentOrderPlacedNotificationEnum.ts`):** chạy `ALTER TYPE "notification_type_enum" ADD VALUE IF NOT EXISTS 'AGENT_ORDER_PLACED'` với `public readonly transaction = false` và `down()` no-op an toàn (tái chạy `migration:run` hoàn toàn idempotent).
  - **Migration P4b (`src/database/migrations/1798200000000-AddPhase4AgentNativeTables.ts`):** tạo 2 PG ENUM types (`shopping_plan_status_enum`, `care_action_type_enum`), thêm cột `orders.created_by_agent_token_id` (`uuid NULL`, FK `ON DELETE SET NULL`), tạo đủ 6 bảng Phase 4 (`agent_tokens`, `agent_audit_logs`, `shopping_plans`, `shopping_plan_items`, `care_plans`, `care_logs`) kèm toàn bộ `PK`, `FK`, `CHECK`, `UNIQUE`, 6 B-Tree indexes (gồm partial composite index `idx_orders_created_by_agent_token_created_at`) và 6 triggers `trg_<table>_updated_at` tái sử dụng `"set_updated_at"()`; triển khai `down()` đúng thứ tự ngược phụ thuộc khóa ngoại và giữ nguyên `"set_updated_at"()` + `notification_type_enum`.
  - **Unit Tests (`src/database/add-agent-order-placed-notification-enum.migration.spec.ts`, `src/database/add-phase4-agent-native-tables.migration.spec.ts`, `src/database/add-phase2-tables.migration.spec.ts`):** hoàn thiện 24 test cases mới cho P4a/P4b + `buildTypeOrmOptions` và cập nhật 1 assertion `NotificationType` ở spec P2 (tổng `36` migration tests).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (exit code `0` — `29 passed, 29 total` suites; `1030 passed, 1030 total` tests; `98.81%` Stmts, `94.95%` Branch, `94.3%` Funcs, `98.9%` Lines; `database.enums.ts` & `typeorm.config.ts` đạt `100%` Stmts/Lines)
  - Live PostgreSQL Migrations (`migration:show` → `migration:run` → `migration:show` → 2× `migration:revert` → `migration:show` → `migration:run` → `migration:show`): Pass toàn bộ (exit code `0`, DB để lại ở trạng thái 5/5 `[X]`, đã xác minh 6 bảng, cột `orders.created_by_agent_token_id`, 3 ENUMs, 6 indexes, 6 triggers và toàn bộ constraints trên PostgreSQL thật)
  - `npm.cmd run test:e2e` / `docker compose`: Not run (không thuộc AC của `T-402`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Schema Phase 4 đã áp dụng sạch trên PostgreSQL local (5/5 migrations `[X]`), sẵn sàng triển khai entities và modules Stage 4.1 (`T-403`..`T-404`).
- **Bước kế tiếp:** Triển khai **`T-403`** — Implement `AgentTokensModule`, `DualAuthGuard`, `AgentScopeGuard` (Default-Deny) & `AgentRateLimitGuard`.

### [2026-12-29] — Hoàn thành Task T-401 (Đưa `frontend/` vào git & bổ sung biến môi trường Phase 4)

- **Task đã xử lý:** `T-401` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - **Cô lập & vệ sinh git cho `frontend/` (`NFR-021`, `ADR-017`):** dọn các artifact build sót ngoài `dist/`, xác nhận `58` file nguồn/cấu hình sạch sẵn sàng track trong git (`frontend/node_modules/`, `frontend/dist/`, `frontend/.env`, `*.tsbuildinfo` đã bị ignore bởi `frontend/.gitignore`); bổ sung exclude/ignore `frontend` trong `tsconfig.json`, `tsconfig.build.json`, `eslint.config.mjs`, `.prettierignore` và `.dockerignore` để không ảnh hưởng tooling/Docker build của `plantshop-api`.
  - **Biến môi trường Phase 4 (`.env.example`, `src/config/env.validation.ts`):** khai báo đầy đủ 7 biến Core API Phase 4 (`FRONTEND_BASE_URL`, `MCP_PUBLIC_URL`, `AGENT_TOKEN_RATE_LIMIT_PER_MINUTE`, `AGENT_DEFAULT_MAX_ORDERS_PER_DAY`, `AGENT_HARD_MAX_ORDERS_PER_DAY`, `AGENT_DEFAULT_MAX_ORDER_SUBTOTAL`, `AGENT_HARD_MAX_ORDER_SUBTOTAL`) kèm giá trị mặc định, validate URL HTTP/HTTPS (`require_tld: false`), cận dưới `>= 1` / `>= 1000`, lọc `''`/`undefined` và ràng buộc liên biến `default <= hard` (`BR-030`, `NFR-016`); đồng bộ thêm `MCP_PORT=3001` và `MCP_GUEST_RATE_LIMIT_PER_MINUTE=30` trong `.env.example` theo `PRD.md §9`.
  - **Unit Tests (`src/config/env.validation.spec.ts`):** bổ sung `58` test case cho nhóm biến Phase 4 (tổng `67` test trong suite), bao phủ mặc định, fallback `''`/`undefined`, overrides hợp lệ (HTTPS, Docker hostname, biên `default === hard`, cận dưới), URL/số không hợp lệ, vi phạm liên biến `BR-030` và kiểm tra `.env.example` chạy out-of-the-box.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (exit code `0` — `27 passed, 27 total` suites; `1006 passed, 1006 total` tests; `98.77%` Stmts, `94.68%` Branch, `93.98%` Funcs, `98.86%` Lines; `src/config/env.validation.ts` đạt `100%` Stmts / `100%` Lines)
  - `npm.cmd run test:e2e` / `docker compose`: Not run (không thuộc AC của `T-401`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Giữ nguyên nguyên tắc không tự `git add`/`git commit`; người dùng duyệt và stage thư mục `frontend/` cùng bộ thay đổi `T-401` khi tạo commit.
- **Bước kế tiếp:** Triển khai **`T-402`** — Tạo & chạy 2 Migrations Phase 4 (`AddAgentOrderPlacedNotificationEnum` với `transaction = false` & `AddPhase4AgentNativeTables`).

### [2026-12-29] — Thiết kế & đồng bộ toàn bộ tài liệu Phase 4 (Agent-Native Web & Standalone MCP Server)

- **Task đã xử lý:** Cập nhật hệ thống tài liệu nguồn chuẩn cho Phase 4 (`US-20`..`US-24`, `FR-029`..`FR-036`, `NFR-016`..`NFR-021`, `BR-029`..`BR-036`, `ADR-015`..`ADR-019`, `T-401`..`T-417`, `IT-05`..`IT-08`; chưa sửa mã nguồn ứng dụng)
- **Thay đổi chính:**
  - **Nguồn chuẩn & Yêu cầu (`docs/PRD.md`, `docs/requirements/`):** bổ sung 5 User Stories (`US-20`..`US-24`), 8 Functional Requirements (`FR-029`..`FR-036`), 6 NFRs (`NFR-016`..`NFR-021`), 8 Business Rules (`BR-029`..`BR-036`) và 12 mã lỗi mới (tổng `41` mã lỗi). Chốt ranh giới Out-of-Scope Phase 4 (cắt WebMCP, `/.well-known/mcp.json`, OAuth 2.1, VNPay direct order qua agent, in-web chatbot, Admin MCP tools, proactive Care Cron, `PATCH /agent-tokens/:id`, audit cho `GET 200`, endpoint `convert-order` và trang checkout riêng).
  - **Kiến trúc, Dữ liệu & Hợp đồng API (`docs/architecture/`):** thêm `ADR-015`..`ADR-019` (PAT Default-Deny 3 scopes `read`/`plan`/`order` + per-token rate limit `60 req/m`; ngày lịch `GMT+7` + pure service `CareScheduleService`; standalone `mcp-server/` + `openapi-typescript` + `GET /llms.txt`; handoff qua `CartContext` & `POST /orders { shoppingPlanId }`; thứ tự khóa `agent_tokens -> users -> shopping_plans -> products` & migration riêng `transaction = false` cho `NotificationType.AGENT_ORDER_PLACED`). Cập nhật `data-model.md` (16 bảng, 2 migrations P4), `architecture.md` (pipeline Dual Auth + 4 services Docker + `frontend/`), `api-specification.md` (60 REST endpoints, ma trận `@AgentScope`, 21 MCP Tools / 4 Resources / 3 Prompts và đặc tả 3 trang `frontend/`).
  - **Kế hoạch & Kiểm thử (`docs/planning/`, `AGENTS.md`, `progress.md`):** bổ sung lộ trình 6 chặng Phase 4 (`4.1`..`4.6`, không ấn định ngày mốc), 17 implementation tasks (`T-401`..`T-417`), table-driven test `CareScheduleService` và 4 kịch bản Integration/E2E (`IT-05`..`IT-08`, gồm MCP SDK Client Integration).
- **Quyết định / Lưu ý cho phiên sau:**
  - `frontend/` đã được đưa lại vào workspace (đang untracked `?? frontend/`) và sẽ được đưa vào git ở task đầu tiên **`T-401`** (chạy local cổng `5173`, chưa đóng container Docker).
  - Hiện đang ở nhánh `feat/mcp-server-implement`; chờ người dùng duyệt trước khi commit bộ cập nhật docs Phase 4.
- **Bước kế tiếp:** Duyệt commit bộ docs Phase 4, sau đó triển khai tuần tự từ **`T-401`**.

### [2026-12-23] — Khắc phục 7 phát hiện từ `/ponytail-audit` hậu M3 (Concurrency, Auth, DB Index & E2E Env)

- **Task đã xử lý:** Audit hậu M3 trên các commit sau `6def537` (`#1`–`#7`; không đổi danh sách task trong `docs/planning/task.md`)
- **Thay đổi chính:**
  - **Chống deadlock AB-BA (`users` → `products`):** đổi thứ tự gọi `refundOrderUsedPoints` trước `restoreOrderItemsStock` ở cả 4 luồng hủy/hết hạn/IPN thất bại (`src/modules/orders/orders.service.ts`, `src/modules/payments/payments.service.ts`, `src/modules/orders/jobs/vnpay-order-expiry.job.ts`) và bổ sung assertion `invocationCallOrder` trong các file `.spec.ts` tương ứng.
  - **Auth hardening (`src/modules/auth/`):** gắn `@UseGuards(ThrottlerGuard)` + `@ApiTooManyRequestsResponse` trên `POST /api/v1/auth/verify-email/request`; cache `OAuth2Client` theo `GOOGLE_CLIENT_ID` trong `GoogleTokenVerifierService` để giữ JWKS cache; cache `nodemailer` `Transporter` theo `(host, port)` kèm timeout (`5s/5s/10s`) và `onModuleDestroy()` trong `EmailVerificationMailerService`; xử lý race đăng nhập Google lần đầu bằng retry 1 lần ngoài transaction đã rollback khi gặp PG `23505` trong `AuthService.loginWithGoogle`; cập nhật & bổ sung unit tests trong `src/modules/auth/auth.service.spec.ts`.
  - **DB index:** thêm migration `src/database/migrations/1798000000000-AddEmailVerifyTokenIndex.ts` tạo partial B-Tree index `idx_users_email_verify_token_hash` (`WHERE "email_verify_token_hash" IS NOT NULL`) và unit test `src/database/add-email-verify-token-index.migration.spec.ts`.
  - **E2E env precedence:** sửa `test/utils/e2e-test-app.helper.ts` nạp tuần tự `.env.test.local` rồi `.env` không `override: true` để giữ thứ tự `shell/CI > .env.test.local > .env`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd test`: Pass (`27 passed, 27 total` suites; `948 passed, 948 total` tests)
  - `npm.cmd run migration:run` / `npm.cmd run test:e2e`: Not run (chưa chạy trên PostgreSQL thật)
- **Quyết định / Lưu ý cho phiên sau:**
  - Cần chạy `npm run migration:run` (hoặc `docker compose up --build`) trên PostgreSQL thật để áp dụng migration `AddEmailVerifyTokenIndex1798000000000`.
  - Giữ lại hạng mục Nice-to-have `#8` (`order-points.util.ts` wrappers) không thay đổi theo yêu cầu người dùng.
- **Bước kế tiếp:** Duyệt và thực hiện các atomic commits cho 7 bản sửa lỗi và cập nhật `progress.md`.

### [2026-12-23] — Hoàn thành Task T-306 (Full Regression Test, Coverage Gate & Fresh Docker Build — Nghiệm thu M3)

- **Task đã xử lý:** `T-306` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - Hoàn tất cổng kiểm định & nghiệm thu cuối **M3 (Phase 1–3)**: không cần chỉnh sửa mã nguồn hay cấu hình Docker (`Dockerfile`, `docker-compose.yml`, `docker-entrypoint.sh`, `package.json`, `nest-cli.json` đều sạch và khớp `NFR-014`/`NFR-015`).
  - Rà soát 6 góc độ (`AC`, `SEC`, `CONC`, `VAL`, `DATA`, `TEST`) & các Hard Guardrails (`synchronize: false`, `select: false`, `0` `@Type(() => Boolean)`, `@BypassEnvelope()` duy nhất trên `vnpay-ipn`, 3 Pure Services không inject DB, `0` marker `TODO`/`it.todo` còn sót): **0 lỗi**.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`26 passed, 26 total` suites; `944 passed, 944 total` tests; `48.838 s`; `98.79%` Stmts, `94.7%` Branch, `93.83%` Funcs, `98.88%` Lines — đạt ngưỡng `>= 70%`, không loại trừ file nghiệp vụ)
  - `npm.cmd run test:e2e`: Pass (`5 passed, 5 total` suites; `43 passed, 43 total` tests; `21.029 s` trên PostgreSQL thật, gồm `IT-01`..`IT-04`)
  - `docker compose down -v && docker compose up -d --build`: Pass (3 containers `postgres`, `mailpit`, `api` đều `healthy`; auto-migrate `InitPhase1Schema` + `AddPhase2Tables` & auto-seed sạch; `GET /health` `200`, `GET /docs-json` `200`, Mailpit `:8025` `200`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Chốt nghiệm thu **M3** — hoàn thành `33 / 33` implementation tasks của **PlantShop API V1**.
- **Bước kế tiếp:** Duyệt commit các thay đổi chưa commit (`T-304`, `T-305`, `T-306`) theo Conventional Commits.

### [2026-12-23] — Hoàn thành Task T-305 (Hoàn thiện `README.md`, `.env.example` & rà soát Swagger `/docs` — `NFR-015`)

- **Task đã xử lý:** `T-305` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `README.md`: cập nhật toàn diện cho đủ 3 Phase (`P1`–`P3`), thống nhất danh sách `42` API endpoints (+ static `GET /uploads/*`) thuộc 9 nhóm, bảng biến môi trường đầy đủ khớp `src/config/env.validation.ts` / `.env.example` / `docker-compose.yml` / `scripts/vnpay-mock-ipn.ts`, hướng dẫn Docker 1 chạm 3 services (`postgres`, `mailpit`, `api` + Mailpit UI `http://localhost:8025`), tài khoản mẫu Admin/Customer khớp `seed.data.ts`, mục 4.6 hướng dẫn test VNPay bằng CLI `npm run vnpay:mock-ipn -- <orderId> [success|fail]` và mục 4.7 thống kê test (`26` unit suites / `944` tests; `5` E2E suites / `43` tests).
  - `.env.example`: giữ nguyên đủ 19 biến môi trường được validate kèm giá trị sandbox chạy ngay out-of-the-box, bổ sung chú thích rõ `JWT_ACCESS_SECRET !== JWT_REFRESH_SECRET`, Docker Compose overrides, `GOOGLE_CLIENT_ID` tùy chọn và các biến override tùy chọn (`POSTGRES_*`, `API_BASE_URL`).
  - `src/main.ts`, `src/modules/health/health.controller.ts`, `src/modules/auth/auth.controller.ts`, `src/modules/orders/orders.controller.ts`, `src/modules/payments/payments.controller.ts`: hoàn thiện tài liệu Swagger `/docs` (mô tả tổng thể P1–P3, `@ApiOkResponse`/`@ApiServiceUnavailableResponse` cho `/health`, `@ApiBadRequestResponse` cho auth endpoints, mô tả Green Points & mã lỗi `POINTS_EXCEED_LIMIT`/`POINTS_NOT_ENOUGH` trên `POST /orders`, và `@ApiQuery` cho `vnpay-return`/`vnpay-ipn` giữ nguyên runtime `VnpayRawQuery`).
  - `src/config/env.validation.spec.ts`: bổ sung 1 unit test xác nhận `.env.example` parse và pass `validateEnv(...)` out-of-the-box với đầy đủ cấu hình Phase 1–3.
- **Kiểm chứng đã chạy:**
  - `npx.cmd prettier --check README.md`: Pass (exit code `0`)
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`26 passed, 26 total` suites; `944 passed, 944 total` tests; `98.79%` Stmts, `94.7%` Branch, `93.83%` Funcs, `98.88%` Lines — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Not run (full regression & fresh Docker build thuộc `T-306`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Tài liệu `README.md`, `.env.example` và Swagger `/docs` đã đồng bộ 100% với mã nguồn P1–P3 (`42` API endpoints + static `/uploads/*`).
- **Bước kế tiếp:** Thực hiện **`T-306`** (Full Regression Test, Coverage Gate & Fresh Docker Build — Nghiệm thu M3).

### [2026-12-23] — Hoàn thành Task T-304 (Viết Unit Tests & Integration Tests P3 — `NFR-014`)

- **Task đã xử lý:** `T-304` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `test/utils/e2e-test-app.helper.ts`: mở rộng `CreateTestUserInput` & `createTestUser` hỗ trợ `password?: string | null`, `googleId`, `emailVerifyTokenHash`, `emailVerifyExpiresAt` (tương thích ngược 100%).
  - `src/modules/orders/utils/order-points.util.spec.ts`: bổ sung 12 unit tests (`it.each`) cho `refundOrderUsedPoints` và `awardOrderEarnedPoints` (`points <= 0`, atomic `UPDATE` khi `affected === 1`, ném `404 NOT_FOUND` khi `affected` là `0`/`undefined`).
  - `test/phase3-e2e.e2e-spec.ts`: bổ sung 14 E2E tests trên PostgreSQL thật bao phủ Green Points (ví dụ chuẩn `520k`/`50` điểm, `POINTS_EXCEED_LIMIT`/`POINTS_NOT_ENOUGH`, hoàn điểm khi Customer/Admin/VNPay IPN hủy, cộng điểm 1 lần khi `DELIVERED`, concurrency `Promise.all` trừ điểm), Google OAuth 2.0 (`GOOGLE_EMAIL_NOT_VERIFIED`, tạo mới & login lại theo `google_id`, chống pre-hijacking + thu hồi `refresh_tokens`, liên kết & `409 GOOGLE_ACCOUNT_CONFLICT`), Email Verification (gửi link SHA-256 24h, không lộ hash qua `/users/me`, chặn `ADMIN` `403`, verify idempotent `200`, token sai/hết hạn `400 INVALID_VERIFY_TOKEN`, chưa verify vẫn đặt hàng `201`) và Swagger `/docs-json` đủ 3 paths P3 + `CreateOrderDto.usedPoints`.
- **Kiểm chứng đã chạy:**
  - `npx.cmd prettier --check test/utils/e2e-test-app.helper.ts src/modules/orders/utils/order-points.util.spec.ts test/phase3-e2e.e2e-spec.ts`: Pass (exit code `0`)
  - `npx.cmd eslint test/utils/e2e-test-app.helper.ts src/modules/orders/utils/order-points.util.spec.ts test/phase3-e2e.e2e-spec.ts`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`26 passed, 26 total` suites; `943 passed, 943 total` tests; `98.71%` Stmts, `94.7%` Branch, `93.27%` Funcs, `98.8%` Lines — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e`: Pass (`5 passed, 5 total` suites; `43 passed, 43 total` tests; `30.35 s`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Toàn bộ bộ regression E2E Phase 1–3 (`43/43` tests) và Unit Tests (`943/943` tests) đều pass sạch trên PostgreSQL thật.
- **Bước kế tiếp:** Thực hiện **`T-305`** (Hoàn thiện `README.md`, `.env.example` & rà soát Swagger `/docs`).

### [2026-12-23] — Hoàn thành Task T-303 (Tích hợp `mailpit` vào Docker Compose & Implement Email Verification — `US-09`)

- **Task đã xử lý:** `T-303` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `package.json` & `package-lock.json`: cài đặt `nodemailer` (`^11.1.0`) và `@types/nodemailer` (`^8.0.2`).
  - `docker-compose.yml`: bổ sung service `mailpit` (`axllent/mailpit:latest`, ports `1025:1025` & `8025:8025`), thêm `depends_on` (`mailpit: service_started`) và biến môi trường `SMTP_HOST=mailpit`, `SMTP_PORT=1025` cho service `api`.
  - `src/modules/auth/dto/verify-email-query.dto.ts`, `src/modules/auth/dto/auth-response.dto.ts` & `src/modules/auth/services/email-verification-mailer.service.ts`: tạo `VerifyEmailQueryDto`, `RequestVerifyEmailResponseDto`, `VerifyEmailResponseDto` và `EmailVerificationMailerService.sendVerificationEmail` gửi mail xác thực qua SMTP (`nodemailer`), kiểm tra cấu hình `SMTP_HOST`/`SMTP_PORT`, escape HTML và bọc lỗi SMTP thành `500 INTERNAL_SERVER_ERROR` kèm log server-side (`NFR-001`, `NFR-015`).
  - `src/modules/auth/auth.service.ts`, `src/modules/auth/auth.controller.ts` & `src/modules/auth/auth.module.ts`: bổ sung `POST /api/v1/auth/verify-email/request` (`200 OK`, `@Roles(UserRole.CUSTOMER)`, không gắn `ThrottlerGuard`) sinh token 32-byte hex lưu SHA-256 hash + hạn 24h gửi link qua Mailpit, và `GET /api/v1/auth/verify-email?token=` (`200 OK`, `@Public()`, idempotent — đặt `isEmailVerified = true`, `emailVerifyExpiresAt = null`, `400 INVALID_VERIFY_TOKEN` khi token sai/hết hạn); không chặn đặt hàng khi `isEmailVerified = false`.
  - `src/modules/auth/auth.service.spec.ts`: bổ sung 20 unit tests bao phủ `VerifyEmailQueryDto`, `EmailVerificationMailerService` (7 case cấu hình SMTP, HTML escaping, bọc lỗi transport), `AuthService.requestEmailVerification`/`verifyEmail` (idempotent + các nhánh lỗi) và metadata/delegation của `AuthController`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`25 passed, 25 total` suites; `931 passed, 931 total` tests; `98.63%` Stmts, `94.47%` Branch, `93.25%` Funcs, `98.72%` Lines — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e`: Not run (P3 E2E thuộc `T-304`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Giữ lại `email_verify_token_hash` (`select: false`) và xóa `email_verify_expires_at = null` sau khi xác thực thành công để `GET /api/v1/auth/verify-email?token=` (`@Public()`) hoạt động idempotent mà không cần thêm cột/migration ở Phase 3.
- **Bước kế tiếp:** Duyệt commit `T-303`, sau đó thực hiện **`T-304`** (Viết Unit Tests & Integration Tests P3).

### [2026-12-22] — Hoàn thành Task T-302 (Google OAuth 2.0 — `POST /auth/google` — `US-08`)

- **Task đã xử lý:** `T-302` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `package.json` & `package-lock.json`: sử dụng `google-auth-library` (`^11.4.1`).
  - `src/modules/auth/dto/google-login.dto.ts` & `src/modules/auth/services/google-token-verifier.service.ts`: tạo `GoogleLoginDto` (`idToken` `@IsString()`, `@IsNotEmpty()`) và `GoogleTokenVerifierService.verifyIdToken` xác thực `idToken` qua `OAuth2Client` với `GOOGLE_CLIENT_ID` (`500 INTERNAL_SERVER_ERROR` nếu thiếu cấu hình, `401 UNAUTHORIZED` nếu token không hợp lệ).
  - `src/modules/auth/auth.service.ts`, `src/modules/auth/auth.controller.ts` & `src/modules/auth/auth.module.ts`: thêm `@Public() @Post('google')` (`200 OK`, không gắn `ThrottlerGuard`) và `AuthService.loginWithGoogle` kiểm tra `emailVerified` (`401 GOOGLE_EMAIL_NOT_VERIFIED`), tìm theo `googleId = sub`, khóa `users` bằng `pessimistic_write` và xử lý đủ 3 nhánh theo `email` trong 1 transaction (chống pre-hijacking `BR-027` / `ADR-014` khi `isEmailVerified = false`, `409 GOOGLE_ACCOUNT_CONFLICT` khi trùng `googleId` khác hoặc race `23505`).
  - `src/modules/auth/auth.service.spec.ts`: bổ sung 17 unit tests cho `GoogleLoginDto`, `GoogleTokenVerifierService`, `AuthService.loginWithGoogle` (3 nhánh + pre-hijacking + race `23505` + chuẩn hóa email/fullName) và `AuthController.loginWithGoogle`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`25 passed, 25 total` suites; `911 passed, 911 total` tests; `98.59%` Stmts, `94.3%` Branch, `93.12%` Funcs, `98.68%` Lines — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e`: Not run (P3 E2E thuộc `T-304`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Giữ `verifyIdToken` ngoài DB transaction để không giữ lock khi gọi Google OAuth; E2E/integration test cho `T-302` sẽ thực hiện ở `T-304`.
- **Bước kế tiếp:** Duyệt commit `T-302`, sau đó thực hiện **`T-303`** (Tích hợp `mailpit` vào Docker Compose & Implement Email Verification — `US-09`).

### [2026-12-22] — Hoàn thành Task T-301 (Kích hoạt Green Points — US-14 trong OrdersModule)

- **Task đã xử lý:** `T-301` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/orders/utils/order-points.util.ts`: tạo helper dùng chung `refundOrderUsedPoints` & `awardOrderEarnedPoints` (atomic `UPDATE users SET green_points = "green_points" + :points WHERE id = :userId`, `affected === 1`).
  - `src/modules/orders/dto/create-order.dto.ts` & `src/modules/orders/orders.service.ts`: gỡ chặn `usedPoints > 0` của Phase 1–2, cập nhật Swagger description, truyền `usedPoints` vào `OrderPricingService.calculate(...)` (`400 POINTS_EXCEED_LIMIT` / `400 POINTS_NOT_ENOUGH`), triển khai `deductUserGreenPoints` nguyên tử trong transaction sau `SELECT ... FOR UPDATE` dòng `users`, nối `refundOrderUsedPoints` khi khách/Admin hủy đơn và `awardOrderEarnedPoints` đúng 1 lần khi `SHIPPING -> DELIVERED` (`WHERE is_points_awarded = false`, `affected === 1`).
  - `src/modules/payments/payments.service.ts` & `src/modules/orders/jobs/vnpay-order-expiry.job.ts`: nối `refundOrderUsedPoints` khi VNPay IPN thất bại hoặc Cron hủy đơn quá hạn; đồng thời sửa `.orderBy('order.payment_expires_at', 'ASC')` thành `.orderBy('order.paymentExpiresAt', 'ASC')` trong `VnpayOrderExpiryJob` để tránh lỗi TypeORM `databaseName` khi kết hợp `leftJoinAndSelect` + `take`.
  - `src/modules/orders/orders.service.spec.ts`, `src/modules/payments/payments.service.spec.ts`, `src/modules/orders/jobs/vnpay-order-expiry.job.spec.ts` & `test/orders-concurrency.e2e-spec.ts`: bổ sung unit tests cho tiêu/hoàn/tích điểm (gồm ví dụ chuẩn `520k`/`50` điểm), cập nhật assertion `order.paymentExpiresAt` và mở rộng `IT-03` kiểm chứng `users.green_points` cộng đúng 1 lần trên PostgreSQL thật.
- **Kiểm chứng đã chạy:**
  - `npx.cmd prettier --check <9 changed ts files>`: Pass (exit code `0`)
  - `npx.cmd eslint <9 changed ts files>`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`25 passed, 25 total` suites; `894 passed, 894 total` tests; `98.56%` Stmts, `94.22%` Branch, `92.98%` Funcs, `98.64%` Lines — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e`: Pass (`4 passed, 4 total` suites; `29 passed, 29 total` tests; `17.78 s` trên PostgreSQL thật, gồm `IT-03` mở rộng)
- **Quyết định / Lưu ý cho phiên sau:**
  - `Green Points` (`US-14`) đã hoạt động đầy đủ xuyên suốt tạo đơn, hủy đơn (4 kịch bản) và giao hàng `DELIVERED`; giữ nguyên `order.paymentExpiresAt` (camelCase entity property) cho `.orderBy(...)` khi dùng `leftJoinAndSelect` + `take`.
- **Bước kế tiếp:** Duyệt commit `T-301`, sau đó thực hiện **`T-302`** (Implement Google OAuth 2.0 — `POST /auth/google` — `US-08`).

### [2026-12-21] — Pre-Phase 3 Audit & Hardening (#1, #2, #3, #4, #6, #7, #8, #9, #11)

- **Task đã xử lý:** Pre-Phase 3 Audit & Hardening (không đổi trạng thái task trong `docs/planning/task.md`, giữ nguyên `27/33`)
- **Thay đổi chính:**
  - `#1` (`src/modules/payments/payments.service.ts`, `payments.service.spec.ts`, `test/phase2-e2e.e2e-spec.ts`): khóa dòng `orders` bằng `SELECT ... FOR UPDATE` (`pessimistic_write`, không join `relations`) bên trong transaction của `handleVnpayIpn` trước khi gọi `resolveTransition(...)`, chỉ nạp `OrderItem` khi cần hoàn kho; bổ sung E2E test đua song song `PATCH /orders/:id/cancel` vs `GET /payments/vnpay-ipn` đảm bảo ipn luôn 200 còn `cancel` sẽ 200 hoặc 409.
  - `#2` (`.env.example`, `src/config/env.validation.ts`, `env.validation.spec.ts`): yêu cầu 4 biến `VNP_*` bắt buộc lúc boot kèm giá trị sandbox mẫu trong `.env.example`, cập nhật comment và bộ unit test validation.
  - `#3` (`src/database/seeds/seed.ts`, `seed.spec.ts`): chuyển `seedUsers`, `seedCategories`, `seedProductsAndImages` sang cơ chế insert-if-missing (giữ nguyên `greenPoints`, mật khẩu, danh mục và sản phẩm hiện có khi chạy lại; chỉ reset sạch khi truyền `--reset`).
  - `#4` (`src/main.ts`, `src/common/utils/vnpay.util.ts`, `vnpay.util.spec.ts`, `src/modules/orders/orders.service.ts`, `orders.service.spec.ts`, `scripts/vnpay-mock-ipn.ts`): bật `app.set('trust proxy', 1)` để deploy sau proxy thành công & `app.enableShutdownHooks()`, gom `formatVnpayDateGmt7`, `normalizeVnpayIpAddr` (chuẩn hóa IPv4 cho `vnp_IpAddr`), `signVnpayParams`, `buildMockVnpayIpnParams` hỗ trợ tạo ipn params cho mock-ipn.
  - `#5` (`src/modules/products/products.service.ts`, `products.service.spec.ts`, `src/modules/wishlists/wishlists.service.ts`, `wishlists.service.spec.ts`): thêm `fetchPrimaryThumbnailMap` (chỉ bằng 1 query `ROW_NUMBER()`), bỏ `leftJoinAndSelect('product.images', 'image')` và chỉ `.select(...)` các cột danh sách cần thiết ở `findAllAdmin`, `findAllPublic`, phụ kiện `findOnePublic` và `WishlistsService.findAllByUser`.
  - `#6` (`src/modules/orders/orders.constants.ts`, `jobs/vnpay-order-expiry.job.ts`, `jobs/vnpay-order-expiry.job.spec.ts`): giới hạn batch `VNPAY_EXPIRY_BATCH_SIZE = 100` (`ORDER BY payment_expires_at ASC`) và thêm cờ `isRunning` chống chạy chồng.
  - `#7` (`src/modules/orders/utils/order-stock.util.ts`): gom `sortOrderItemsByProductId` và `restoreOrderItemsStock` dùng chung cho `OrdersService`, `PaymentsService` và `VnpayOrderExpiryJob` (tránh lệch pha thực thi).
  - `#8` (`src/modules/notifications/notifications.module.ts`, `notifications.service.ts`, `notifications.service.spec.ts`): gỡ `Wishlist` repository thừa khỏi `NotificationsModule`/`NotificationsService`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`25 passed, 25 total` suites; `887 passed, 887 total` tests; `98.66%` Stmts, `98.75%` Lines, `94.4%` Branch, `92.85%` Funcs)
  - `npm.cmd run test:e2e`: Pass (`4 passed, 4 total` suites; `29 passed, 29 total` tests; `18.883 s`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Giữ 4 biến `VNP_*` bắt buộc khi boot kèm giá trị sandbox mẫu trong `.env.example`; giữ `AUTO_SEED=true` trong `docker-compose.yml` với `seed.ts` insert-if-missing; luôn bật `app.set('trust proxy', 1)` và `app.enableShutdownHooks()` trong `src/main.ts`; dùng batch `100` + cờ `isRunning` cho `VnpayOrderExpiryJob`.
  - Các hạng mục ngoài phạm vi duyệt (chuỗi notification placeholder tại `handleProductRestocked`, giữ lại `scripts/dev-sample-data.ts`, Tạo đơn VNPay chạy thêm 1 câu UPDATE thừa ngay sau INSERT `orders.service.ts`, Phép tính thừa (rawAvg * 100) / 100 khi cập nhật điểm đánh giá sản phẩm `reviews.service.ts`) được giữ nguyên theo yêu cầu.
- **Bước kế tiếp:** Duyệt commit các thay đổi audit/hardening, sau đó thực hiện **`T-301`** (Kích hoạt `Green Points` (`US-14`) trong `OrdersModule`).

### [2026-12-19] — Hoàn thành Task T-209 (Unit Tests P2 + Integration Test `IT-04` & Nghiệm thu M2)

- **Task đã xử lý:** `T-209` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `test/utils/e2e-test-app.helper.ts`: cập nhật `resetTestDatabase` để `TRUNCATE` đầy đủ 10 bảng Phase 1 + Phase 2 (`notifications`, `wishlists`, `reviews`, `order_items`, `orders`, `product_images`, `products`, `categories`, `refresh_tokens`, `users`).
  - `test/phase2-e2e.e2e-spec.ts`: hoàn thiện toàn bộ `11` E2E test cases Phase 2 trên PostgreSQL thật, bao gồm `IT-04` (VNPay IPN lặp tuần tự & song song `00` -> `02`), giới hạn tối đa 2 đơn `VNPAY` `PENDING/UNPAID` (`409 TOO_MANY_PENDING_PAYMENTS`), thứ tự ưu tiên `RspCode` (`97 -> 01 -> 04 -> 00 -> 02`) JSON thô HTTP 200, Late IPN (`REFUND_PENDING`) & Admin `confirm-refund` (`REFUNDED`), `vnpay-return`, `Promise.all` 2 review tính `avgRating = 4.5` & resource isolation `404`, restock `0 -> 5` phát `BACK_IN_STOCK` vs hủy đơn `0 -> 2` không phát event (`BR-017`), và kiểm tra Swagger `/docs-json` đủ 11 paths Phase 2.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`24 passed, 24 total` suites; `872 passed, 872 total` tests; `98.52%` Stmts, `98.6%` Lines, `93.77%` Branch — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e`: Pass (`4 passed, 4 total` suites; `28 passed, 28 total` tests; `20.86 s`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Nghiệm thu Milestone `M2` đạt (`IT-04` pass, unit + E2E P1/P2 pass, coverage `98.6%` Lines). Sẵn sàng bắt đầu Phase 3 (`T-301` Kích hoạt `Green Points`).
- **Bước kế tiếp:** Thực hiện **`T-301`** (Kích hoạt `Green Points` (`US-14`) trong `OrdersModule`).

### [2026-12-19] — Hoàn thành Task T-208 (Implement `VnpayOrderExpiryJob` & CLI `vnpay:mock-ipn` — `US-07`)

- **Task đã xử lý:** `T-208` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/orders/jobs/vnpay-order-expiry.job.ts` & `src/modules/orders/orders.module.ts`: triển khai `VnpayOrderExpiryJob` (`@Cron('*/5 * * * *')`) truy vấn qua index `(payment_method, order_status, payment_status, payment_expires_at)` các đơn `VNPAY` `PENDING/UNPAID` quá `paymentExpiresAt + 5 phút`, dùng `OrderStateTransitionGuard` (`SYSTEM_CRON`, `EXPIRE_PAYMENT`), cập nhật nguyên tử `CANCELLED/EXPIRED` (`SYSTEM`, `PAYMENT_EXPIRED`, `affected === 1`), hoàn kho theo `productId ASC` không phát `product.restocked` (`BR-017`), và bọc `try/catch` fail-safe cho cả vòng quét lẫn từng đơn.
  - `package.json` & `scripts/vnpay-mock-ipn.ts`: thêm script `vnpay:mock-ipn` và triển khai CLI đọc tham số `<orderId> [success|fail]`, truy vấn đơn `VNPAY` từ PostgreSQL, ký `HMAC-SHA512` (`GMT+7`) và gọi `GET /api/v1/payments/vnpay-ipn`.
  - `src/modules/orders/jobs/vnpay-order-expiry.job.spec.ts`: hoàn thiện `9` unit tests cho metadata `@Cron`, query quá hạn + early return, atomic transition + hoàn kho theo `productId ASC`, không phát `product.restocked`, `affected !== 1`, guard `null` và fail-safe logging.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npx.cmd tsc --noEmit`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`24 passed, 24 total` suites; `872 passed, 872 total` tests; `98.52%` Stmts, `98.6%` Lines, `93.77%` Branch — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - `VnpayOrderExpiryJob` và CLI `vnpay:mock-ipn` đã sẵn sàng, mở khóa `T-209` (Unit Tests P2 + Integration Test `IT-04` & Nghiệm thu M2).
- **Bước kế tiếp:** Thực hiện **`T-209`** (Viết Unit Tests P2 + Integration Test `IT-04` & Nghiệm thu M2 — `NFR-014`).

### [2026-12-19] — Hoàn thành Task T-207 (Implement `PaymentsModule` — `vnpay-ipn` & `vnpay-return` — `US-07`)

- **Task đã xử lý:** `T-207` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/payments/payments.constants.ts` & `dto/vnpay-response.dto.ts`: định nghĩa `VNPAY_SUCCESS_CODE`, `VNPAY_IPN_RESPONSES` (`00`, `01`, `02`, `04`, `97`, `99`) và `VnpayIpnResponseDto`, `VnpayReturnResponseDto` kèm Swagger decorators.
  - `src/modules/payments/payments.service.ts`: triển khai `verifyVnpaySignature` (HMAC-SHA512 + `timingSafeEqual`, loại `vnp_SecureHash`/`vnp_SecureHashType`, chặn array params), `handleVnpayIpn` (đúng thứ tự 6 bước `BR-023`, `OrderStateTransitionGuard` #8/#9/#16, atomic `UPDATE` kiểm tra `affected === 1`, hoàn kho theo `productId ASC` không phát `product.restocked`, log `ERROR` khi IPN đến muộn chuyển `REFUND_PENDING`, `try/catch` trả `99`) và `handleVnpayReturn` (chỉ verify chữ ký + đọc trạng thái đơn, không sửa DB).
  - `src/modules/payments/payments.controller.ts`, `payments.module.ts` & `src/app.module.ts`: expose `GET /api/v1/payments/vnpay-return` (`@Public()`) và `GET /api/v1/payments/vnpay-ipn` (`@Public()`, `@BypassEnvelope()`, `@HttpCode(200)`); đăng ký `PaymentsModule` trong `AppModule`.
  - `src/modules/payments/payments.service.spec.ts`: hoàn thiện `22` unit tests cho `verifyVnpaySignature`, `handleVnpayIpn`, `handleVnpayReturn`, `PaymentsController` và bypass `TransformResponseInterceptor` / `AllExceptionsFilter`.
- **Kiểm chứng đã chạy:**
  - `npx.cmd prettier --check <7 changed ts files>`: Pass (exit code `0`)
  - `npx.cmd eslint <7 changed ts files>`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`23 passed, 23 total` suites; `863 passed, 863 total` tests; `98.53%` Stmts, `98.62%` Lines, `94.54%` Branch — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - `PaymentsModule` (`vnpay-ipn` & `vnpay-return`) đã sẵn sàng, mở khóa `T-208` (`VnpayOrderExpiryJob` & CLI `vnpay:mock-ipn`).
- **Bước kế tiếp:** Thực hiện **`T-208`** (Implement `VnpayOrderExpiryJob` & CLI `vnpay:mock-ipn` — `FR-023`, `NFR-015`).

### [2026-12-19] — Hoàn thành Task T-206 (Mở rộng `OrdersModule` cho `VNPAY` & `confirm-refund` — `US-07`, `US-17`)

- **Task đã xử lý:** `T-206` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/common/utils/crypto.util.ts` & `src/common/utils/crypto.util.spec.ts`: triển khai `hmacSha512Hex(secret, data)` bằng `node:crypto` và bổ sung `7` unit tests table-driven (`sha256Hex`, `hmacSha512Hex`).
  - `src/modules/orders/orders.constants.ts`, `dto/create-order.dto.ts`, `dto/order-response.dto.ts`: thêm hằng số `VNPAY_EXPIRE_MINUTES = 15`, `VNPAY_CANCEL_GRACE_MINUTES = 5`, `VNPAY_MAX_PENDING_ORDERS = 2`; mở rộng Swagger cho `paymentMethod` và thêm `paymentUrl?: string` trên `CreateOrderResponseDto`.
  - `src/modules/orders/orders.service.ts`: mở khóa nhánh `VNPAY` trong `createCustomerOrder` (sau `SELECT ... FOR UPDATE` dòng `users`, đếm tối đa `2` đơn `VNPAY` `PENDING/UNPAID` trả `409 TOO_MANY_PENDING_PAYMENTS`, sinh `vnpTxnRef` 32 ký tự hex & `paymentExpiresAt = createdAt + 15 phút`, build `paymentUrl` ký `HMAC-SHA512` theo múi giờ `GMT+7` trả duy nhất 1 lần); triển khai `confirmRefundByAdmin` dùng `OrderStateTransitionGuard` (`CONFIRM_REFUND`) và atomic `UPDATE ... WHERE` (`affected === 1`) chuyển `CANCELLED/REFUND_PENDING -> CANCELLED/REFUNDED`.
  - `src/modules/orders/orders.controller.ts` & `admin-orders.controller.ts`: truyền `@Ip() clientIp` ở `POST /orders` và thêm `PATCH /api/v1/admin/orders/:id/confirm-refund` (`@Roles(UserRole.ADMIN)`, `AppParseUUIDPipe`, Swagger đầy đủ).
  - `src/modules/orders/orders.service.spec.ts`: hoàn thiện `19` unit tests mới cho luồng tạo đơn `VNPAY`, `confirmRefundByAdmin` và controller metadata.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`22 passed, 22 total` suites; `841 passed, 841 total` tests; `98.53%` Stmts, `98.63%` Lines, `95.32%` Branch — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - `OrdersModule` đã sẵn sàng cho `VNPAY` và `confirm-refund`, mở khóa `T-207` (`PaymentsModule`: `vnpay-ipn` & `vnpay-return`).
- **Bước kế tiếp:** Thực hiện **`T-207`** (Implement `PaymentsModule` — `FR-021`, `FR-022`, `BR-023`, `BR-024`).

### [2026-12-16] — Hoàn thành Task T-205 (`NotificationsModule` & Event `product.restocked` — `US-11`)

- **Task đã xử lý:** `T-205` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - Cài `@nestjs/event-emitter` (`^12.0.3`), đăng ký `EventEmitterModule.forRoot()` và `NotificationsModule` trong `src/app.module.ts`.
  - `src/common/events/product-restocked.event.ts`: khai báo hằng số `PRODUCT_RESTOCKED_EVENT = 'product.restocked'` và kiểu payload `ProductRestockedEvent` dùng chung tách rời `ProductsModule` và `NotificationsModule`.
  - `src/modules/notifications/`: tạo `notifications.constants.ts`, entity `Notification` (ánh xạ bảng `notifications`, `notification_type_enum`, `jsonb metadata`, `is_read`, FK `user_id ON DELETE CASCADE`), `NotificationResponseDto`/`NotificationMetadataDto`, `NotificationsService` (`findAllByUser` phân trang sắp `createdAt DESC, id DESC`; `markAsRead` cô lập `{ id, userId }` trả `404 NOT_FOUND` & idempotent; listener `@OnEvent(PRODUCT_RESTOCKED_EVENT, { async: true })` fail-safe `try/catch` truy vấn `wishlists` theo `productId`, giữ nguyên wishlist và bulk-insert `BACK_IN_STOCK` với `metadata = { productId }`), `NotificationsController` (`@Roles(UserRole.CUSTOMER)`, `AppParseUUIDPipe`, đầy đủ Swagger, không `ThrottlerGuard`) và `NotificationsModule`.
  - `src/modules/products/products.service.ts`: tiêm `EventEmitter2` vào `ProductsService`, mở rộng `adjustStock` phát `product.restocked` **sau khi `UPDATE ... RETURNING` commit** khi `oldStock === 0 && newStock > 0` và sản phẩm khả dụng (`product.isActive && category.isActive`), bọc `try/catch` fail-safe kèm log stack lỗi; giữ nguyên `OrdersService` không phát sự kiện khi hủy đơn (`BR-017`).
  - `src/modules/notifications/notifications.service.spec.ts` & `src/modules/products/products.service.spec.ts`: hoàn thiện `17` unit tests cho `NotificationsModule` và `8` unit tests cho nhánh phát/không phát/fail-safe `product.restocked` trong `ProductsService.adjustStock`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`21 passed, 21 total` suites; `813 passed, 813 total` tests; `98.59%` Stmts, `98.7%` Lines, `95.51%` Branch — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Pass
- **Quyết định / Lưu ý cho phiên sau:**
  - Hoàn tất toàn bộ Stage 2.3 (`T-204`..`T-205` — Wishlists & Notifications); chuyển sang Stage 2.4 (`T-206`..`T-209` — VNPay Sandbox, IPN, Return, Expiry Cron & CLI).
- **Bước kế tiếp:** Thực hiện **`T-206`** (Mở rộng `OrdersModule` cho `VNPAY` & `confirm-refund`).

### [2026-12-16] — Hoàn thành Task T-204 (`WishlistsModule` — `US-11`)

- **Task đã xử lý:** `T-204` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/wishlists/`: tạo entity `Wishlist` (ánh xạ bảng `wishlists`, `uq_wishlists_user_product`, `idx_wishlists_product_id`, `ON DELETE CASCADE`), DTOs (`WishlistItemResponseDto` tái sử dụng `PublicProductListItemResponseDto` kèm `isAvailable`, `AddWishlistResponseDto`, `RemoveWishlistResponseDto`), `WishlistsService` (`findAllByUser` phân trang trả cả sản phẩm ẩn kèm `isAvailable` và không `addOrderBy image.sortOrder`, `add` kiểm tra sản phẩm khả dụng ném `400 PRODUCT_NOT_AVAILABLE` kèm `details: { productId }` + chèn atomic `.orIgnore()` idempotent, `remove` xóa cô lập theo `userId` idempotent), `WishlistsController` (`@Roles(UserRole.CUSTOMER)`, `@HttpCode(200)` trên `POST :productId`, `AppParseUUIDPipe`, đầy đủ Swagger, không gắn `ThrottlerGuard`) và `WishlistsModule` (import `ProductsModule`, export `WishlistsService`).
  - `src/app.module.ts`: đăng ký `WishlistsModule`.
  - `src/modules/wishlists/wishlists.service.spec.ts`: hoàn thiện `25` unit tests phủ Entity metadata, `WishlistsService` và `WishlistsController` (`wishlists.service.ts`, `wishlists.controller.ts`, `wishlist.entity.ts` đạt `100%` Stmts/Branch/Funcs/Lines).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`20 passed, 20 total` suites; `788 passed, 788 total` tests; `98.56%` Stmts, `98.68%` Lines, `95.68%` Branch — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - `WishlistsModule` đã sẵn sàng và mở khóa `T-205` (`NotificationsModule` & sự kiện `product.restocked` qua `@nestjs/event-emitter`).
- **Bước kế tiếp:** Thực hiện **`T-205`** (Implement `NotificationsModule` & Event `product.restocked` — `US-11`).

### [2026-12-16] — Hoàn thành Task T-203 (Cờ `isReviewed` trên `GET /orders/:id`)

- **Task đã xử lý:** `T-203` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/orders/dto/order-response.dto.ts`: bổ sung `@ApiPropertyOptional() isReviewed?: boolean` trên `OrderItemResponseDto` (`FR-017`).
  - `src/modules/orders/orders.module.ts`: đăng ký `Review` vào `TypeOrmModule.forFeature([Order, OrderItem, Review])`.
  - `src/modules/orders/orders.service.ts`: tiêm `@InjectRepository(Review)`, cập nhật `findOneByCustomer` truy vấn batch 1 lần theo `In(orderItemIds)` (xử lý an toàn `order.items ?? []`, tính cả review `HIDDEN` theo `UNIQUE(order_item_id)` của `BR-012`) và truyền `reviewedOrderItemIds?: ReadonlySet<string>` vào `toOrderDetailDto` / `toOrderItemDto` để chỉ `GET /api/v1/orders/:id` trả thêm `isReviewed: boolean`.
  - `src/modules/orders/orders.service.spec.ts`: cập nhật `createServiceHarness()` với `reviewRepository` mock và hoàn thiện `5` unit tests cho `isReviewed` (`false` khi chưa đánh giá, `true`/`false` trộn lẫn, `true` khi `HIDDEN`, không query khi `items` rỗng, không gắn `isReviewed` ở các endpoint khác).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`19 passed, 19 total` suites; `763 passed, 763 total` tests; `98.56%` Stmts, `98.68%` Lines, `95.65%` Branch — đạt ngưỡng `>= 70%`; `orders.service.ts` đạt `100%` Stmts/Lines)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - Hoàn tất toàn bộ Stage 2.2 (`T-202`..`T-203`); chuyển sang Stage 2.3 (`T-204` `WishlistsModule` → `T-205` `NotificationsModule`).
- **Bước kế tiếp:** Thực hiện **`T-204`** (Implement `WishlistsModule` — `US-11`).

### [2026-12-16] — Hoàn thành Task T-202 (`ReviewsModule` — `US-13`, `US-18`)

- **Task đã xử lý:** `T-202` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/reviews/`: tạo `reviews.constants.ts`, entity `Review` (ánh xạ bảng `reviews` với `UNIQUE(order_item_id)`, `jsonb tags`, `review_status_enum`), DTOs (`CreateReviewDto` chặn `productId`, `AdminReviewsQueryDto`, `UpdateReviewStatusDto`, `review-response.dto.ts`), `ReviewsService` (`findPublicByProduct` kiểm tra sản phẩm khả dụng & chỉ lộ `author.fullName`, `create` trong 1 transaction kiểm tra sở hữu `404 ORDER_ITEM_NOT_FOUND` + `DELIVERED` `409` + khóa `products` `FOR UPDATE` + bắt PG `23505` + tính lại `avgRating`/`ratingCount`, `findAllAdmin` lọc `status`/`productId`, `updateStatusByAdmin` idempotent + atomic `UPDATE ... RETURNING` alias camelCase), 3 controllers (`ProductReviewsController` `@Public()`, `ReviewsController` `@Roles(CUSTOMER)`, `AdminReviewsController` `@Roles(ADMIN)` đầy đủ Swagger, không gắn `ThrottlerGuard`) và `ReviewsModule`.
  - `src/app.module.ts`: đăng ký `ReviewsModule`.
  - `src/modules/reviews/reviews.service.spec.ts`: hoàn thiện `40` unit tests phủ Entity metadata, DTO validation (gồm mass assignment `productId`), toàn bộ nhánh nghiệp vụ/concurrency của `ReviewsService` và metadata/delegation của 3 controllers (`modules/reviews` đạt `100%` Stmts/Branch/Funcs/Lines).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`19 passed, 19 total` suites; `758 passed, 758 total` tests; `98.55%` Stmts, `98.68%` Lines, `95.61%` Branch — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy (kiểm thử E2E concurrency rating thực hiện ở `T-209`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Hoàn tất lõi `ReviewsModule` (`US-13`, `US-18`), mở khóa `T-203` (bổ sung cờ `isReviewed` trên `GET /orders/:id`).
- **Bước kế tiếp:** Thực hiện **`T-203`** (Bổ sung cờ `isReviewed` trên `GET /orders/:id`).

### [2026-12-16] — Hoàn thành Task T-201 (Migration P2 `AddPhase2Tables`)

- **Task đã xử lý:** `T-201` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/common/enums/database.enums.ts`: bổ sung 3 Enum Phase 2 (`ReviewTag`, `ReviewStatus`, `NotificationType`) và 2 tên PostgreSQL ENUM (`PG_ENUM_NAMES.REVIEW_STATUS`, `PG_ENUM_NAMES.NOTIFICATION_TYPE`).
  - `src/database/migrations/1797385200000-AddPhase2Tables.ts`: triển khai migration `AddPhase2Tables` tạo 2 PG ENUM types (`review_status_enum`, `notification_type_enum`), 3 bảng (`reviews` kèm `CHECK (rating 1..5)` & `UNIQUE(order_item_id)`, `wishlists` kèm `UNIQUE(user_id, product_id)`, `notifications`), 3 B-Tree indexes (`idx_reviews_product_status_created_at`, `idx_notifications_user_created_at`, `idx_wishlists_product_id`), gắn trigger `set_updated_at()` và `down()` giữ nguyên hàm `set_updated_at()`.
  - `src/database/add-phase2-tables.migration.spec.ts`: hoàn thiện `12` unit tests phủ toàn bộ enum Phase 2, câu lệnh SQL `up()` và `down()` (đặt ngoài `src/database/migrations/` để tránh TypeORM glob load nhầm file spec).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`18 passed, 18 total` suites; `718 passed, 718 total` tests; `98.73%` Stmts, `98.89%` Lines, `95.39%` Branch)
  - `npm.cmd run migration:run` trên PostgreSQL thật: Pass
- **Quyết định / Lưu ý cho phiên sau:**
  - Đã có đủ schema 10 bảng (7 bảng P1 + 3 bảng P2) và 13 Enum chuẩn trong `database.enums.ts`; mở khóa `T-202` (`ReviewsModule`), `T-204` (`WishlistsModule`), `T-206` (`OrdersModule` VNPay).
- **Bước kế tiếp:** Thực hiện **`T-202`** (Implement `ReviewsModule` — `US-13`, `US-18`).

### [2026-12-16] — Nghiệm thu cuối M1 (Docker Compose, E2E & Audit `T-108`..`T-118`)

- **Task đã xử lý:** Nghiệm thu cuối Phase 1 / M1 (`T-108`..`T-118`) trước khi chuyển sang Phase 2 (`M2`)
- **Kiểm chứng đã chạy (người dùng xác nhận):**
  - `docker compose down -v && docker compose up --build`: Pass (khởi động sạch, auto-migrate, auto-seed, pass `/health` & Swagger `/docs`)
  - `npm run test:e2e`: Pass trên PostgreSQL thật
  - Audit chất lượng toàn bộ `T-108`..`T-118`: Đạt, không còn blocker
- **Quyết định / Lưu ý cho phiên sau:**
  - Chốt hoàn tất 100% cổng nghiệm thu **M1 (Phase 1 — Core MVP)**; sẵn sàng bước vào **Phase 2 (M2)**.
- **Bước kế tiếp:** Thực hiện **`T-201`** (Tạo & chạy Migration P2 `AddPhase2Tables`: `reviews`, `wishlists`, `notifications`).

### [2026-12-15] — Hoàn thành Task T-118 (Integration Tests P1 & Nghiệm thu M1)

- **Task đã xử lý:** `T-118` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `test/jest-e2e.json`: sửa đường dẫn transformer thành `<rootDir>/nestjs-esm-transformer.js`.
  - `test/utils/e2e-test-app.helper.ts`: xây dựng harness E2E đồng bộ `src/main.ts` (`helmet`, `/api/v1`, `/uploads/`, Swagger `/docs`, `createGlobalValidationPipe`), `httpRequest` CommonJS-safe cho `supertest`, `resetTestDatabase`, `loginUser`, `createAccessToken` và các factory tạo dữ liệu test (`createTestUser`, `createTestCategory`, `createTestProduct`).
  - `test/orders-concurrency.e2e-spec.ts`: `5` E2E tests trên PostgreSQL thật (`IT-01` tranh chấp tồn kho cuối cùng, `IT-02` sắp `productId ASC` đảm bảo kích hoạt rollback thật khi item thứ 2 thiếu hàng, `IT-03` Admin chuyển `DELIVERED` song song, chống deadlock `[A, B]` vs `[B, A]`, cô lập đơn hàng `404`).
  - `test/auth-security.e2e-spec.ts`: `9` E2E tests (concurrent refresh token & reuse detection, logout idempotent vs reuse, rate limit chọn lọc `429` trong app cô lập, mass assignment, query boolean `?isPetFriendly=false`, upload security magic bytes / > 5MB / `INVALID_IMAGE_KEY`).
  - `test/m1-acceptance.e2e-spec.ts`: `3` E2E tests nghiệm thu M1 (`GET /health`, OpenAPI `GET /docs-json` đủ 22 paths Phase 1, idempotency của `runSeed` trên PostgreSQL thật).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`17 passed, 17 total` suites; `705 passed, 705 total` tests; `98.72%` Stmts, `98.88%` Lines, `95.13%` Branch)
  - `npm.cmd run test:e2e`: Pass (`3 passed, 3 total` suites; `17 passed, 17 total` tests; `14.419 s` trên PostgreSQL thật)
  - `docker compose down -v && docker compose up --build`: Chưa chạy trong phiên này (đã nghiệm thu `/health` & `/docs-json` qua `test:e2e`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Hoàn tất 100% **Phase 1 — Core MVP** (`T-101`..`T-118`).
  - Mở khóa toàn bộ nhánh Phase 2 bắt đầu từ Migration P2 (`T-201`).
- **Bước kế tiếp:** Thực hiện **`T-201`** (Tạo & chạy Migration P2 `AddPhase2Tables`: `reviews`, `wishlists`, `notifications`).

### [2026-12-15] — Hoàn thành Task T-117 (Unit Tests P1)

- **Task đã xử lý:** `T-117` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/health/health.controller.spec.ts` (mới): 4 unit tests phủ route `health` ở cấp class, `@Public()` (bypass `JwtAuthGuard`), ủy quyền đúng 1 lần cho `HealthService.check()`, và nhánh `503` khi DB mất kết nối → `health.controller.ts` từ `0%` lên `100%` Stmts/Branch/Funcs/Lines.
  - `src/database/seeds/seed.ts` (`seedUsers`): cache hash bcrypt theo `passwordPlain` và tính **trước** khi mở transaction → mỗi lần seed chỉ hash 1 lần thay vì 3 lần, không giữ kết nối DB trong lúc bcrypt chạy.
  - `src/database/seeds/seed.spec.ts`: `jest.setTimeout(30_000)` cho suite seed (hash password + copy 130 ảnh 34 MB) — chốt dứt điểm lỗi flaky `Exceeded timeout of 5000 ms` đã ghi nhận ở phiên `T-116`.
  - Không phải tạo spec mới cho các phần còn lại của AC: 16 spec hiện có đã phủ 3 pure services (`PlantMatchScoring` §2.1, `OrderPricing` §2.2, `OrderStateTransitionGuard` §2.3), utils (`vietnamese-text`, `crypto`), `@TransformBoolean` và 6 module services.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (exit code `0`) — `17 passed, 17 total` suites; `705 passed, 705 total` tests; `98.72%` Stmts, `98.88%` Lines, `95.13%` Branch (đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy (`IT-01`..`IT-03` thực hiện ở `T-118`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Không còn blocker: `/health` đã có test và suite seed đã hết flaky.
  - `database/seeds/**` vẫn bị loại khỏi `collectCoverageFrom` (chỉ là tooling, cùng nhóm `migrations/`) nên con số `98.72%` chưa bao gồm `seed.ts`.
  - `T-118` là task cuối Phase 1: cần PostgreSQL/Docker thật để chạy `IT-01`..`IT-03` (`Promise.all`), kiểm tra Swagger `/docs` và `docker compose up --build` + `GET /health`.
- **Bước kế tiếp:** Thực hiện **`T-118`** (Viết Integration Tests P1 — `IT-01`..`IT-03` & Nghiệm thu M1).

### [2026-12-15] — Hoàn thành Task T-116 (`Seed Data` idempotent)

- **Task đã xử lý:** `T-116` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/database/seeds/seed.ts`: CLI seed idempotent — `resetSeedTables` (`--reset`), `copySeedAssets` (copy 130 ảnh vào `${UPLOAD_DIR}/products/<uuid>.<ext>`, validate `PRODUCT_IMAGE_KEY_REGEX`), `seedUsers` / `seedCategories` (upsert trong transaction, cập nhật lại `passwordHash` + `greenPoints` cho user mẫu đã tồn tại), `seedProductsAndImages` (upsert theo ID cố định, **không** ghi đè `stock`/`price` và không xoá ảnh Admin đã sửa), `seedDeliveredOrders` (3 đơn `DELIVERED/PAID` COD cho Customer 1, trả về số đơn thực chèn) và `runSeed` điều phối.
  - `src/database/seeds/seed.data.ts`: 3 user (1 Admin, 2 Customer; Customer 1 có `greenPoints = 63` khớp 19+32+12 điểm của 3 đơn), 5 danh mục, 40 sản phẩm (30 `PLANT`, 4 `POT`, 3 `SOIL_FERTILIZER`, 3 `MEDICINE`), 130 ảnh mẫu, 3 đơn `DELIVERED`; `makeSeedUuid` sinh UUID cố định để chạy lặp idempotent.
  - `src/database/seeds/seed.constants.ts` & `seed.spec.ts`: hằng số/kiểu seed và `14` unit tests (đủ số lượng data, `targetKey` + file nguồn tồn tại, tổng tiền đơn khớp `OrderPricingService`, copy assets lặp, `runSeed` 2 lần không nhân đôi, cập nhật `passwordHash`/`greenPoints`, giữ nguyên `stock`/`price`/ảnh Admin, `TRUNCATE` chỉ khi `--reset`).
  - `package.json` (`"seed": "node dist/database/seeds/seed.js"`), `nest-cli.json` (copy `database/seeds/assets/*.{jpg,png,webp}` vào `dist`), `docker-entrypoint.sh` (`npm run seed` khi `AUTO_SEED=true`), `docker-compose.yml` (`AUTO_SEED=true` cho service `api`), `README.md` (§4.3/§4.4/§4.5: `npm run build` trước migration/seed, `--reset`, tài khoản mẫu).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`; `dist/database/seeds/assets/` có 130 file)
  - `npm.cmd run test:cov`: **Fail** (exit code `1`) — `15 passed, 1 failed` suites; `700 passed, 1 failed / 701` tests; `98.16%` Stmts, `98.4%` Lines (đạt ngưỡng `>= 70%`). Lỗi duy nhất: `seed.spec.ts:371` (`T-1`) `Exceeded timeout of 5000 ms` khi chạy cả suite; chạy riêng `seed.spec.ts` thì `14 passed, 14 total` (11.2s)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy (`IT-01`..`IT-03` thực hiện ở `T-118`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Hoàn tất Stage 1.7 phần Seed Data; mở khóa `T-117` (Unit Tests P1) và `T-118` (Integration Tests + Nghiệm thu M1).
  - `src/database/seeds/assets/` (130 ảnh, ~34.7 MB) được commit vào Git; cân nhắc Git LFS nếu repo phình to.
- **Bước kế tiếp:** Thực hiện **`T-117`** (Viết Unit Tests P1 — `>= 70%` lines & statements).

### [2026-12-14] — Hoàn thành Task T-115 (`OrdersModule` Admin)

- **Task đã xử lý:** `T-115` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/orders/dto/`: tạo `AdminOrdersQueryDto` (lọc `orderStatus`, `paymentStatus`, `paymentMethod` kế thừa `PaginationQueryDto`) và `UpdateOrderStatusDto` (bắt buộc `cancelReason` khi `status = CANCELLED`, chặn mass assignment `paymentStatus`).
  - `src/modules/orders/orders.service.ts`: triển khai `findAllAdmin`, `findOneAdmin`, `updateStatusByAdmin` (atomic `UPDATE ... WHERE` theo `OrderStateTransitionGuard` với `affected === 1`, hoàn kho sort `productId ASC` không phát `product.restocked`, `DELIVERED` chuyển COD sang `PAID` & đặt `isPointsAwarded = true`), và tách helper dùng chung `sortItems`, `restoreStockProduct`.
  - `src/modules/orders/admin-orders.controller.ts` & `orders.module.ts`: tạo `AdminOrdersController` (`@Roles(UserRole.ADMIN)`, `AppParseUUIDPipe`, không gắn `ThrottlerGuard`, đầy đủ Swagger) và đăng ký vào `OrdersModule`.
  - `src/modules/orders/orders.service.spec.ts`: bổ sung `56` unit tests phủ Admin DTOs, `findAllAdmin`, `findOneAdmin`, `updateStatusByAdmin` (COD/VNPay State Machine, `affected === 0`, hoàn kho, `cancelReason`) và `AdminOrdersController` (`orders.service.ts` & `admin-orders.controller.ts` đạt `100%` Stmts/Lines).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`15 passed, 15 total` suites; `687 passed, 687 total` tests; `97.93%` Stmts, `98.17%` Lines — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy (`IT-03` thực hiện ở `T-118`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Hoàn tất toàn bộ Stage 1.6 (`T-113`..`T-115`); mở khóa `T-116` (Seed Data) và `T-117` (Unit Tests P1).
- **Bước kế tiếp:** Thực hiện **`T-116`** (Xây dựng Seed Data idempotent — `npm run seed`, `seed/assets/`, `AUTO_SEED=true`).

### [2026-12-14] — Hoàn thành Task T-114 (`OrdersModule` Customer COD)

- **Task đã xử lý:** `T-114` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/common/utils/create-pagination-meta.util.ts` & `src/modules/products/products.service.ts`: tách helper dùng chung `createPaginationMeta` cho phân trang.
  - `src/modules/orders/`: mở rộng `orders.constants.ts` (hằng số validation đơn hàng & `VIETNAM_PHONE_REGEX`), tạo entities `Order` (4 cột tổng tiền `bigint` kèm `bigintTransformer`) & `OrderItem` (snapshot), tạo DTOs (`CreateOrderDto`, `CustomerOrdersQueryDto`, `CancelOrderDto`, `order-response.dto.ts`), triển khai `OrdersService` (`createCustomerOrder` với 1 transaction khóa `users` `FOR UPDATE`, sort `productId ASC`, atomic `UPDATE products ... RETURNING` kèm phân biệt `PRODUCT_NOT_AVAILABLE`/`INSUFFICIENT_STOCK` có `details.productId`, lưu snapshot; `findAllByCustomer`; `findOneByCustomer` cô lập `404`; `cancelByCustomer` atomic `affected === 1` hoàn kho không phát `product.restocked`), tạo `OrdersController` (`@Roles(UserRole.CUSTOMER)`, không gắn `ThrottlerGuard`, đầy đủ Swagger), đăng ký `OrdersModule` vào `src/app.module.ts`.
  - `src/modules/orders/orders.service.spec.ts`: hoàn thiện `80` unit tests phủ Entity metadata, DTO validation (gồm mass assignment & regex SĐT VN), `OrdersService` và `OrdersController` (`orders.service.ts` đạt `98.94%` Stmts / `98.92%` Lines, `orders.controller.ts` đạt `100%`).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`15 passed, 15 total` suites; `631 passed, 631 total` tests; `97.78%` Stmts, `98.01%` Lines — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - `OrdersModule` đã sẵn sàng cho `T-115` bổ sung `AdminOrdersController`, Admin DTOs và các method quản trị đơn hàng trên `OrdersService`.
- **Bước kế tiếp:** Thực hiện **`T-115`** (Implement `OrdersModule` Admin — `GET /admin/orders*`, `PATCH /admin/orders/:id/status`).

### [2026-12-14] — Hoàn thành Task T-113 (Pure Services `OrderPricingService` & `OrderStateTransitionGuard`)

- **Task đã xử lý:** `T-113` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/orders/orders.constants.ts`: khai báo hằng số phí vận chuyển (`500_000`, `30_000`, `20_000`), hệ số Green Points (`1_000`, `10_000`, `20_000`) và `SYSTEM_CANCEL_REASONS` (`PAYMENT_FAILED`, `PAYMENT_EXPIRED`).
  - `src/modules/orders/services/order-pricing.service.ts`: triển khai pure domain service không inject DB (`calculateSubtotal`, `calculateShippingFee`, `calculateMaxUsedPoints`, `calculateEarnedPoints`, `calculate`) theo `BR-002`..`BR-007` (số nguyên VND an toàn, miễn ship `>= 500k` trước khi trừ điểm, phụ thu `+20k` tối đa 1 lần cho `PLANT && LARGE`, sẵn hook Green Points `POINTS_EXCEED_LIMIT` / `POINTS_NOT_ENOUGH`).
  - `src/modules/orders/services/order-state-transition.guard.ts`: triển khai pure domain service không inject DB (`resolveTransition`, `assertTransition`, `mapAdminTargetStatusToAction`) với bảng rule map data-driven phủ đủ 18 dòng State Machine `COD` & `VNPAY` (`BR-022`), trả `whereGuard` và clone `effects` cho atomic `UPDATE` (`affected === 1`), ném `409 INVALID_ORDER_TRANSITION` khi chuyển đổi không hợp lệ.
  - `src/modules/orders/services/order-pricing.service.spec.ts` & `order-state-transition.guard.spec.ts`: hoàn thiện `56` + `109` (`165`) table-driven unit tests phủ toàn bộ `test-plan.md` §2.2 & §2.3 (`order-pricing.service.ts` đạt `100%`, `order-state-transition.guard.ts` đạt `98.14%` Stmts / `98.07%` Lines).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`14 passed, 14 total` suites; `551 passed, 551 total` tests; `97.87%` Stmts, `98.03%` Lines — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - `OrderPricingService` và `OrderStateTransitionGuard` sẽ được đăng ký vào `OrdersModule` ở `T-114`; mọi tác động phụ `effects` chỉ được chạy khi câu lệnh `UPDATE` trả về `affected === 1` và `restoreStock` không phát sự kiện `product.restocked` (`BR-017`).
- **Bước kế tiếp:** Thực hiện **`T-114`** (Implement `OrdersModule` Customer COD — `POST/GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/cancel`).

### [2026-12-11] — Hoàn thành Task T-112 (Pure Service `PlantMatchScoringService` & `POST /products/recommend`)

- **Task đã xử lý:** `T-112` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/products/products.constants.ts`: bổ sung `RECOMMENDED_PLANTS_LIMIT = 10` và `DEFAULT_PET_WARNING_MESSAGE = 'Không an toàn cho thú cưng'`.
  - `src/modules/products/dto/`: tạo `RecommendPlantsDto` (`lightRequirement`, `hasPets`, `wateringIntervalDays` 1..30) và bổ sung `RecommendedPlantResponseDto` (kế thừa `PublicProductListItemResponseDto`, thêm `wateringIntervalDays`, `matchScore`, `reasons`, `warnings`) trong `product-response.dto.ts`.
  - `src/modules/products/services/plant-match-scoring.service.ts`: tạo pure domain service không inject DB (`scorePlant`, `compareMatches`, `rankPlants`) áp dụng lọc cứng `BR-010`, chấm điểm ánh sáng (`60`/`30`/`0`) + chu kỳ tưới (`40`/`20`/`0`), loại `matchScore === 0`, tie-break `matchScore DESC, avgRating DESC, createdAt DESC`, cắt tối đa `10` cây kèm `reasons` và `warnings`.
  - `src/modules/products/products.service.ts`, `products.controller.ts` & `products.module.ts`: tách helper `createActiveProductQb()`, triển khai `recommendPlants`, thêm endpoint `@Public() @Post('recommend') @HttpCode(HttpStatus.OK)` đầy đủ Swagger và đăng ký `PlantMatchScoringService` vào `ProductsModule`.
  - `src/modules/products/services/plant-match-scoring.service.spec.ts` & `src/modules/products/products.service.spec.ts`: bổ sung `35` table-driven unit tests cho `PlantMatchScoringService` (`100%` Stmts/Branches/Funcs/Lines) và `16` unit tests cho `RecommendPlantsDto`, `ProductsService.recommendPlants`, `ProductsController.recommend`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`12 passed, 12 total` suites; `384 passed, 384 total` tests; `97.78%` Stmts, `97.95%` Lines — đạt ngưỡng `>= 70%`; `plant-match-scoring.service.ts` đạt `100%`; `modules/products` đạt `99.2%` Stmts / `99.14%` Lines)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - Hoàn tất toàn bộ Stage 1.5 (`T-110`..`T-112`).
- **Bước kế tiếp:** Thực hiện **`T-113`** (Implement pure services `OrderPricingService` & `OrderStateTransitionGuard`).

### [2026-12-11] — Hoàn thành Task T-111 (`ProductsModule` Public Search, Filter & Detail + Phụ kiện `US-12`)

- **Task đã xử lý:** `T-111` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/products/products.constants.ts`: bổ sung `RECOMMENDED_ACCESSORIES_LIMIT = 4` và enum `ProductSortOption` (`newest`, `price_asc`, `price_desc`, `rating_desc`).
  - `src/modules/products/dto/`: tạo `PublicProductsQueryDto` (dùng `@TransformBoolean()` cho `isPetFriendly`, `@TransformString()` cho `q`, validate khoảng `PRODUCT_PRICE_MIN..PRODUCT_PRICE_MAX` và bỏ qua chuỗi rỗng `''` cho `minPrice`/`maxPrice`), bổ sung `PublicProductListItemResponseDto`, `RecommendedAccessoriesResponseDto`, `PublicProductDetailResponseDto` trong `product-response.dto.ts`.
  - `src/modules/products/products.service.ts`, `products.controller.ts` & `products.module.ts`: triển khai `findAllPublic`, `findOnePublic` (gợi ý song song tối đa 4 `POT` & 4 `SOIL_FERTILIZER` khả dụng có `stock > 0`, trả `{ pots: [], soils: [] }` cho non-`PLANT`), `toPublicListItemDto`, `toPublicDetailDto`; bỏ `.addOrderBy('image.sortOrder', 'ASC')` khỏi các query phân trang `.take()` (`findAllPublic`, `potsQuery`, `soilsQuery`, `findAllAdmin`) để tránh lỗi `SELECT DISTINCT` của TypeORM `0.3.20`; tạo `ProductsController` (`@Public()` + `AppParseUUIDPipe` + Swagger) và đăng ký trong `ProductsModule`.
  - `src/modules/products/products.service.spec.ts`: bổ sung `115` unit tests cho `T-111` (phủ toàn bộ ma trận DTO `PublicProductsQueryDto`, `findAllPublic`, `findOnePublic`, `recommendedAccessories`, `ProductsController` và kiểm chứng không `orderBy` `image.sortOrder` trên query phân trang).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`11 passed, 11 total` suites; `333 passed, 333 total` tests; `97.69%` Stmts, `97.87%` Lines — đạt ngưỡng `>= 70%`; `modules/products` đạt `99.15%` Stmts / `99.1%` Lines)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - Không thêm `.addOrderBy('image.sortOrder', 'ASC')` vào các TypeORM `SelectQueryBuilder` có `.leftJoinAndSelect` + `.take()`; chọn thumbnail/sắp xếp ảnh ở tầng DTO mapper.
- **Bước kế tiếp:** Thực hiện **`T-112`** (Implement pure service `PlantMatchScoringService` & `POST /products/recommend`).

### [2026-12-10] — Hoàn thành Task T-110 (`ProductsModule` Admin CRUD & Stock Delta)

- **Task đã xử lý:** `T-110` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/common/`: thêm `@TransformString()` (`src/common/decorators/transform-string.decorator.ts`, áp dụng chuẩn hóa trim trên các DTO Auth/Categories/Products) và bổ sung `escapeIlikePattern` trong `src/common/utils/vietnamese-text.util.ts` kèm unit tests.
  - `src/modules/products/`: tạo `products.constants.ts`, entities `Product` & `ProductImage`, DTOs (`AdminProductsQueryDto` dùng `@TransformBoolean()`, `CreateProductDto`, `UpdateProductDto` chặn `stock`/`productType` & `null` ở trường core, `AdjustProductStockDto`, `ProductResponseDto`), helper `utils/product-attributes.util.ts` (ma trận `BR-009` + `buildProductSearchText`), `ProductsService` (Admin list/detail, create với `stock=0` & kiểm tra `imageKeys` trên volume, update dùng `repository.update` tránh lost update `stock`/`avgRating`/`ratingCount`, bắt PG `23503` → `404`, `adjustStock` atomic `stock + delta >= 0`), `AdminProductsController` (`@Roles(UserRole.ADMIN)` + `AppParseUUIDPipe` + Swagger đầy đủ), `ProductsModule` (export `ProductsService`), và bộ unit tests (`product-attributes.util.spec.ts`, `products.service.spec.ts`).
  - `src/app.module.ts`: đăng ký `ProductsModule`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`11 passed, 11 total` suites; `218 passed, 218 total` tests; `97.39%` Stmts, `97.58%` Lines — đạt ngưỡng `>= 70%`; `modules/products/**` đạt `98.73%` Stmts / `98.63%` Lines)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - `escapeIlikePattern` đã sẵn sàng trong `src/common/utils/vietnamese-text.util.ts` để `T-111` tái sử dụng trực tiếp cho `GET /api/v1/products?q=`.
  - Hook sự kiện `product.restocked` trong `ProductsService.adjustStock()` sẽ kích hoạt ở Phase 2 (`T-205`).
- **Bước kế tiếp:** Thực hiện **`T-111`** (Implement `ProductsModule` Public Search, Filter & Detail + Phụ kiện `US-12`).

### [2026-12-10] — Hoàn thành Task T-109 (`UploadsModule` & Static `/uploads/*`)

- **Task đã xử lý:** `T-109` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/modules/uploads/`: Tạo `uploads.constants.ts` (`MAX_PRODUCT_IMAGE_SIZE_BYTES = 5MB`, `PRODUCT_IMAGE_KEY_REGEX`), `utils/image-magic-bytes.util.ts` (`detectAllowedImageExtension` kiểm tra magic bytes JPEG/PNG/WebP), `dto/upload-product-image-response.dto.ts`, `uploads.service.ts` (`saveProductImage` với `randomUUID()` + `flag: 'wx'`, `buildPublicUrl`, `isValidProductImageKey`, `productImageExists`), `uploads.controller.ts` (`POST /api/v1/uploads/products`, `@Roles(UserRole.ADMIN)`, `FileInterceptor` 5MB, Swagger `multipart/form-data`), `uploads.module.ts` (export `UploadsService`), và 33 unit tests trong `uploads.service.spec.ts`.
  - `src/app.module.ts` & `.prettierignore`: Đăng ký `UploadsModule`; bổ sung `!src/modules/uploads/` trong `.prettierignore` để Prettier không bỏ qua thư mục module.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`9 passed, 9 total` suites; `155 passed, 155 total` tests; `96.79%` Stmts, `96.82%` Lines — đạt ngưỡng `>= 70%`; `modules/uploads/**` đạt `100%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - `UploadsModule` đã export `UploadsService` (`isValidProductImageKey`, `productImageExists`, `buildPublicUrl`) để `ProductsModule` (`T-110`, `T-111`) tái sử dụng trực tiếp.
- **Bước kế tiếp:** Thực hiện **`T-110`** (Implement `ProductsModule` Admin CRUD & Stock Delta).

### [2026-12-10] — Hoàn thành Task T-108 (`CategoriesModule` Public & Admin CRUD + `vietnamese-text.util`)

- **Task đã xử lý:** `T-108` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/common/utils/vietnamese-text.util.ts` & `vietnamese-text.util.spec.ts`: Thêm `normalizeVietnameseText` (bỏ dấu, `đ`/`Đ -> d`, trim/gom khoảng trắng) và `slugifyVietnamese` (kebab-case không dấu) kèm 11 table-driven unit tests.
  - `src/modules/categories/`: Tạo `Category` entity, `CreateCategoryDto`, `UpdateCategoryDto`, `CategoryResponseDto`/`AdminCategoryResponseDto`/`DeleteCategoryResponseDto`, `CategoriesService` (Public list active không phân trang, Admin CRUD đầy đủ, bắt PG `23505` → `409 CATEGORY_SLUG_EXISTS`, PG `23503` → `409 CATEGORY_IN_USE`), `CategoriesController` (`@Public()`), `AdminCategoriesController` (`@Roles(UserRole.ADMIN)` + `AppParseUUIDPipe`), `CategoriesModule`, và 27 unit tests trong `categories.service.spec.ts`.
  - `src/app.module.ts`: Đăng ký `CategoriesModule`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, `0 errors, 0 warnings`)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`8 passed, 8 total` suites; `122 passed, 122 total` tests; `96.46%` Stmts, `96.49%` Lines — đạt ngưỡng `>= 70%`)
  - `npm.cmd run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - `CategoriesModule` đã export `CategoriesService` (`findById`) để `ProductsModule` (`T-110`) tái sử dụng kiểm tra `categoryId`.
  - `vietnamese-text.util.ts` sẽ bổ sung `escapeIlikePattern` ở `T-111`.
- **Bước kế tiếp:** Thực hiện **`T-109`** (Implement `UploadsModule` & Static `/uploads/*`).

### [2026-12-08] — Audit & Siết chặt bảo mật Auth/Env sau T-107 (`/ponytail-audit`)

- **Task đã xử lý:** Security & Quality Audit sau Stage 1.3 (`T-105`..`T-107`, trước khi bước vào `T-108`)
- **Thay đổi chính:**
  - `src/common/guards/jwt-auth.guard.ts` & `src/common/guards/auth-guards.spec.ts`: Kiểm tra hợp lệ `sub`, `email`, `role` (`UserRole`) sau `verifyAsync` để chặn token sai cấu trúc hoặc refresh token lọt vào guard; bổ sung 4 test case table-driven.
  - `src/config/env.validation.ts` & `src/config/env.validation.spec.ts`: Chặn khởi động khi `JWT_ACCESS_SECRET === JWT_REFRESH_SECRET` và kiểm tra định dạng duration (`@Matches(/^\d+(ms|s|m|h|d|w|y)?$/)`) cho `JWT_ACCESS_EXPIRES` / `JWT_REFRESH_EXPIRES`; bổ sung unit test tương ứng.
  - `src/modules/auth/dto/login.dto.ts`, `src/modules/auth/auth.service.ts`, `src/modules/auth/auth.service.spec.ts`: Thêm `@MaxLength(72)` cho `LoginDto.password` (chặn bcrypt cắt chuỗi > 72 byte) và `@MaxLength(255)` cho `LoginDto.email`; bỏ chuẩn hóa email lặp ở `AuthService.register`; cập nhật & bổ sung unit test.
  - `src/modules/users/users.controller.ts` & `src/modules/users/users.service.spec.ts`: Bỏ kiểm tra `if (!currentUser?.sub)` thừa và unused imports trong `UsersController.getMe`, đồng bộ unit test.
  - `scripts/dev-sample-data.ts`, `package.json`, `Dockerfile`, `src/app.module.ts`: Dùng `bcrypt.hashSync('PlantShop@123', 10)` và tái sử dụng `sha256Hex` từ `src/common/utils/crypto.util.ts`; mở rộng `lint`/`lint:fix` cho `scripts/**/*.ts`; xóa `# TODO(T-102)` trong `Dockerfile` và bỏ `autoLoadEntities: true` trùng lặp trong `AppModule`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint` (`src`, `test`, `scripts`): Pass (exit code `0`, 0 errors, 0 warnings)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`6 passed, 6 total` suites; `84 passed, 84 total` tests; `95.71%` Stmts, `95.74%` Lines — đạt ngưỡng `>= 70%`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Tài khoản mẫu từ `npm run dev:sample-data` hiện dùng mật khẩu `PlantShop@123` để đăng nhập thử `POST /api/v1/auth/login` (Admin/Customer) trước khi có Seed chính thức ở `T-116`.
  - Integration/E2E tests trên PostgreSQL thật (`IT-01` concurrent refresh, `429` rate limit, `RefreshTokenCleanupJob` SQL) giữ nguyên kế hoạch triển khai ở `T-118`.
- **Bước kế tiếp:** Thực hiện **`T-108`** (Implement `CategoriesModule` — Public & Admin CRUD).

### [2026-12-08] — Hoàn thành Task T-107 (Refresh Token Atomic Rotation, Reuse Detection, Logout & Cleanup Cron)

- **Task đã xử lý:** `T-107` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - Cài `@nestjs/schedule` và đăng ký `ScheduleModule.forRoot()` trong `src/app.module.ts`.
  - `src/modules/auth/`: tạo `dto/refresh-token.dto.ts`, bổ sung `RefreshResponseDto` & `LogoutResponseDto` trong `dto/auth-response.dto.ts`, triển khai `AuthService.refresh()` (1 transaction atomic `UPDATE ... SET revoked_at = NOW() ... RETURNING id, user_id`, guard `!userId`/`!user`, reuse detection thu hồi toàn bộ phiên user và commit trước khi ném `401 TOKEN_REUSE_DETECTED`) và `AuthService.logout()` (hard-delete idempotent theo `SHA-256`).
  - `src/modules/auth/auth.controller.ts` & `auth.module.ts`: thêm `POST /api/v1/auth/refresh` và `POST /api/v1/auth/logout` (`@Public()`, `@HttpCode(200)`, không gắn `ThrottlerGuard`); đăng ký `RefreshTokenCleanupJob`.
  - `src/modules/auth/jobs/refresh-token-cleanup.job.ts`: tạo Cron `0 3 * * *` xóa token quá hạn `> 7 ngày` kèm `try/catch` fail-safe.
  - `src/modules/auth/auth.service.spec.ts`: hoàn thiện toàn bộ unit test cho `refresh`, `logout`, `AuthController` delegation và `RefreshTokenCleanupJob`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, 0 errors, 0 warnings)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`6 passed, 6 total` suites; `78 passed, 78 total` tests; `95.7%` Stmts, `95.73%` Lines — đạt ngưỡng `>= 70%`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Dùng `.returning('id, user_id')` dạng chuỗi trong `UpdateQueryBuilder` (vì TypeORM `0.3.20` dạng mảng map theo `propertyPath` `userId`, sẽ âm thầm bỏ qua `'user_id'`), kèm guard `!userId` tránh `where: { id: undefined }`.
  - Kiểm thử concurrency `Promise.all` trên PostgreSQL thật cho `POST /auth/refresh` sẽ thực hiện ở `T-118`.
- **Bước kế tiếp:** Thực hiện **`T-108`** (Implement `CategoriesModule` — Public & Admin CRUD).

### [2026-12-08] — Hoàn thành Task T-106 (`AuthModule` cơ bản, Stateless JWT/Roles Guards & Local Rate Limit)

- **Task đã xử lý:** `T-106` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - Cài `@nestjs/jwt`, `@nestjs/throttler`, `bcryptjs` (pure JS, không dùng `passport` vì Google OAuth P3 dùng `idToken`).
  - `src/common/`: thêm `@Public()`, `@Roles()`, `@TransformEmail()`, `sha256Hex()`, `JwtAuthGuard` (stateless, không query DB), `RolesGuard`, và `src/common/guards/auth-guards.spec.ts`.
  - `src/modules/auth/`: tạo `RefreshToken` entity, `RegisterDto`, `LoginDto`, `RegisterResponseDto`, `LoginResponseDto`, `AuthService` (`register`, `login`, `issueTokenPair` với `jti` duy nhất + lưu `SHA-256`), `AuthController` (`@Public()` + `@UseGuards(ThrottlerGuard)` cục bộ trên `register`/`login`), `AuthModule`, và `auth.service.spec.ts`.
  - `src/modules/users/`, `src/modules/health/`, `src/app.module.ts`: thêm `UsersService.createCustomer` (bắt PG `23505` → `409 EMAIL_ALREADY_EXISTS`), gắn `@Roles(CUSTOMER, ADMIN)` trên `GET /users/me`, gắn `@Public()` trên `GET /health`, đăng ký `ThrottlerModule` (`10 req/phút`), `AuthModule` và `APP_GUARD` (`JwtAuthGuard` → `RolesGuard`).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, 0 errors, 0 warnings)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`6 passed, 6 total` suites; `71 passed, 71 total` tests; `95.21%` Stmts, `95.21%` Lines — đạt ngưỡng `>= 70%`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Không dùng `passport`; dùng `bcryptjs` pure JS để tương thích sạch với `node:22-alpine`.
  - Các kịch bản E2E/Integration cho Auth (Rate Limit `429`, Mass Assignment, Concurrent Refresh Token) sẽ viết cùng bộ Integration Tests P1 ở `T-118` sau khi hoàn tất `T-107`.
- **Bước kế tiếp:** Thực hiện **`T-107`** (Implement Refresh Token Atomic Rotation, Reuse Detection, Logout & Cleanup Cron).

### [2026-12-08] — Hoàn thành Task T-105 (`UsersModule`: `User` entity & `GET /users/me`)

- **Task đã xử lý:** `T-105` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - `src/common/decorators/current-user.decorator.ts`: Tạo `JwtUserPayload`, `AuthenticatedRequest`, hàm thuần `extractCurrentUser` và `@CurrentUser()`.
  - `src/modules/users/`: Tạo `entities/user.entity.ts` (`select: false` cho `passwordHash` và `emailVerifyTokenHash`), `dto/user-profile-response.dto.ts` (7 trường công khai), `users.service.ts` (`getProfile`, `findById`, `findByEmail`, `findByEmailWithPassword`, `toProfileDto`), `users.controller.ts` (`GET /api/v1/users/me`), `users.module.ts`, và `users.service.spec.ts`.
  - `src/app.module.ts`: Đăng ký `UsersModule`.
  - Hỗ trợ dev/Swagger: thêm `scripts/dev-sample-data.ts` (`npm run dev:sample-data`) để test sớm service và bật plugin `@nestjs/swagger` trong `nest-cli.json`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, 0 errors, 0 warnings)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd run test:cov`: Pass (`4 passed, 4 total` suites; `39 passed, 39 total` tests; `89.02%` Stmts, `89.42%` Lines — đạt ngưỡng `>= 70%`; `users.service.ts` đạt `100%`)
- **Quyết định / Lưu ý cho phiên sau:**
  - `GET /api/v1/users/me` hiện kiểm tra `currentUser?.sub` và trả `401 UNAUTHORIZED` nếu chưa có `request.user`; cần gắn `JwtAuthGuard` ở `T-106`.
  - Plugin `@nestjs/swagger` trong `nest-cli.json` tự quét metadata DTO/Entity khi build, luôn dùng DTO cho `@ApiOkResponse` để tránh lộ trường nhạy cảm.
- **Bước kế tiếp:** Thực hiện **`T-106`** (Implement `AuthModule` cơ bản — `register`, `login`, Guards, local Rate Limit).

### [2026-12-07] — Audit & Xử lý 12 điểm nợ kỹ thuật nền tảng (/ponytail-audit) + Unit Tests Common/Config/Health

- **Task đã xử lý:** Technical Debt Cleanup sau `T-101`..`T-104` (trước khi bước vào `T-105`)
- **Thay đổi chính:**
  - `src/common/filters/all-exceptions.filter.ts`: Giữ nguyên mã HTTP cho các lỗi `4xx`, ánh xạ `413` về `400 FILE_TOO_LARGE`, giữ message gốc cho `400` JSON parse error, log `ERROR` cho mọi `>= 500`, và chuẩn hóa bypass VNPay IPN chịu được trailing slash (`isVnpayIpnPath`).
  - `src/common/decorators/bypass-envelope.decorator.ts` & `src/common/interceptors/transform-response.interceptor.ts`: Thêm `VNPAY_IPN_PATH` / `isVnpayIpnPath`, đọc `response.statusCode` bên trong `map()`.
  - `src/modules/health/health.service.ts`: Ném `ServiceUnavailableException` (`503`) khi `DataSource` chưa khởi tạo hoặc `SELECT 1` lỗi.
  - `src/config/env.validation.ts`: Lọc chuỗi rỗng `''` cho các biến tùy chọn trong `.env` và thêm `@IsOptional()` cho `PORT`.
  - `src/common/pipes/parse-uuid.pipe.ts`: Bỏ khóa cứng `version: '4'` (nhận cả UUID seed) và trích đúng `metadata.data` cho `details[].field`.
  - `src/database/migrations/1765114800000-InitPhase1Schema.ts`: Bổ sung trigger PostgreSQL `set_updated_at()` (`BEFORE UPDATE`) trên toàn bộ 7 bảng P1.
  - `src/config/typeorm.config.ts` & `src/database/data-source.ts`: Tách `AppDataSource` CLI ra khỏi `typeorm.config.ts` để tránh side-effect nạp `.env` khi import `AppModule`.
  - `src/main.ts` & `package.json`: Gỡ `cors` + `@types/cors`, dùng `app.enableCors()` chuẩn (`*` hoặc danh sách origin đã trim/lọc rỗng).
  - `docker-compose.yml` & `Dockerfile`: Dùng `$${POSTGRES_USER}` / `$${POSTGRES_DB}` động trong `pg_isready` và `DATABASE_URL`; tối ưu Stage 1 `Dockerfile` bằng `npm prune --omit=dev`.
  - `src/common/transformers/bigint.transformer.ts` & `src/common/dto/pagination-query.dto.ts`: Dùng `ValueTransformer` của TypeORM, kiểm tra `Number.isSafeInteger` trong `to()` và bỏ dấu `?` ở `page`/`limit` (vẫn giữ `@IsOptional()`).
  - `tsconfig.json`, `package.json`, `test/jest-e2e.json`, `test/nestjs-esm-transformer.js`: Thêm `"types": ["node", "jest"]` cho TypeScript 6, `--runInBand` cho `test:e2e`, loại trừ file bootstrap/module/migration/seed khỏi `collectCoverageFrom`, và xử lý ESM của NestJS 12 trong Jest; viết 3 bộ unit test (`env.validation.spec.ts`, `common-foundation.spec.ts`, `health.service.spec.ts`).
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, 0 errors, 0 warnings)
  - `npm.cmd run build`: Pass (exit code `0`, đã kiểm tra `dist/database/data-source.js`)
  - `npm.cmd run test:cov`: Pass (`3 passed, 3 total` suites; `29 passed, 29 total` tests; `75.09%` Stmts, `74%` Lines — đạt ngưỡng `>= 70%`)
- **Quyết định / Lưu ý cho phiên sau:**
  - Nếu volume `pg_data` local đã chạy bản migration `InitPhase1Schema` cũ trước khi có trigger `set_updated_at()`, cần chạy `docker compose down -v && docker compose up --build` để áp dụng lại schema sạch.
- **Bước kế tiếp:** Thực hiện **`T-105`** (Implement `UsersModule` — `User` entity & `GET /users/me`).

### [2026-12-07] — Hoàn thành Task T-104 (TypeORM Config & Migration P1 InitPhase1Schema) & Nghiệm thu runtime T-102

- **Task đã xử lý:** `T-104`, `T-102` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - Cài đặt `@nestjs/typeorm`, `typeorm@^0.3.20`, `pg`, `typeorm-naming-strategies`, `dotenv`, `@types/pg` (cùng `cors`, `@types/cors`) và bổ sung các script `typeorm`, `migration:run`, `migration:revert`, `migration:show` trỏ tới `dist/config/typeorm.config.js` trong `package.json`.
  - Tạo `src/common/enums/database.enums.ts` (10 Enum Phase 1 + `PG_ENUM_NAMES`).
  - Tạo `src/config/typeorm.config.ts` (`SnakeNamingStrategy`, `synchronize: false`, `buildTypeOrmOptions`, `AppDataSource` duy nhất cho TypeORM CLI).
  - Triển khai `src/database/migrations/1765114800000-InitPhase1Schema.ts`: 10 PostgreSQL ENUM types, 7 bảng P1 (`users`, `refresh_tokens`, `categories`, `products`, `product_images`, `orders`, `order_items`) kèm cột nullable/default cho P2–P3, ràng buộc `PK`/`UNIQUE`/`CHECK`/`FK (ON DELETE RESTRICT/CASCADE)` và 6 B-Tree indexes (bao gồm `idx_orders_vnpay_expiry`).
  - Gắn `TypeOrmModule.forRootAsync` trong `src/app.module.ts`, cập nhật `src/modules/health/health.service.ts` chạy `SELECT 1` qua `@Optional() @InjectDataSource()` (ném `ServiceUnavailableException` khi DB lỗi), và tạm comment `npm run seed` trong `docker-entrypoint.sh` chờ `T-116`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, 0 errors)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd test -- --passWithNoTests`: Pass (exit code `0`, `No tests found`)
  - `docker compose` & `GET /health`: Người dùng đã chạy Docker Compose và kiểm chứng `migration:run` + endpoint `/health` thành công (nghiệm thu hoàn tất `T-102` và `T-104`).
- **Quyết định / Lưu ý cho phiên sau:**
  - Nhớ mở lại dòng `npm run seed` trong `docker-entrypoint.sh` khi triển khai `T-116`.
- **Bước kế tiếp:** Thực hiện **`T-105`** (Implement `UsersModule` — `User` entity & `GET /users/me`).

### [2026-12-07] — Hoàn thành Task T-103 (Common Infrastructure, Swagger /docs & GET /health)

- **Task đã xử lý:** `T-103` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - Cài `helmet`, `@nestjs/swagger`, `cors`, `@types/cors`.
  - Hoàn thiện `src/common/`: `constants/{error-codes.ts (29 mã lỗi),pagination.constants.ts}`, `dto/pagination-query.dto.ts`, `decorators/{transform-boolean.decorator.ts,bypass-envelope.decorator.ts}`, `exceptions/app.exception.ts`, `pipes/{validation.pipe.ts,parse-uuid.pipe.ts}`, `transformers/bigint.transformer.ts`, `interceptors/transform-response.interceptor.ts`, `filters/all-exceptions.filter.ts`.
  - Hoàn thiện `src/modules/health/{health.controller.ts,health.service.ts,health.module.ts}`, đăng ký `APP_INTERCEPTOR` / `APP_FILTER` trong `src/app.module.ts` và cấu hình `helmet`, CORS, `/api/v1` (exclude `GET /health`), `/uploads/*`, Swagger `/docs` (có `addBearerAuth()`) trong `src/main.ts`.
  - Tái sử dụng `@TransformBoolean()` và chuẩn hóa format thông báo lỗi trong `src/config/env.validation.ts`.
  - Audit & sửa lỗi trước commit: sửa `bigintTransformer.from` (parse `Number` trước khi `isSafeInteger`), thêm `return;` ở nhánh bypass `vnpay-ipn` của `AllExceptionsFilter`, sửa đường dẫn Swagger từ `/api` sang `/docs` + `.addBearerAuth()`, và xử lý sạch 7 lỗi ESLint.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`, 0 errors)
  - `npm.cmd run build`: Pass (exit code `0`)
  - `npm.cmd test -- --passWithNoTests`: Pass (exit code `0`, `No tests found`)
  - Smoke test runtime (`dist/main.js`): `bigintTransformer` OK; `GET /health` trả `200` envelope; `GET /docs-json` trả `200` OpenAPI 3.0.0 có `bearer`; `GET /api/v1/non-existent` trả `404 NOT_FOUND` ẩn stack trace; `AllExceptionsFilter` bypass `/api/v1/payments/vnpay-ipn` trả `200 { RspCode: '99' }`.
- **Quyết định / Lưu ý cho phiên sau:**
  - `T-102` đã commit file Docker (`b91b67b`), giữ `[ ]` trong `task.md` để nghiệm thu chạy thật `docker compose up --build` ngay sau khi hoàn thành `T-104` (`migration:run` + `SELECT 1` trên `HealthService`).
- **Bước kế tiếp:** Thực hiện **`T-104`** (Cấu hình TypeORM `SnakeNamingStrategy`, `synchronize: false` & Migration P1 `InitPhase1Schema`).

### [2026-12-04] — Hoàn thành Task T-101 (Khởi tạo NestJS, TypeScript, ESLint/Prettier & env.validation)

- **Task đã xử lý:** `T-101` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có)
- **Thay đổi chính:**
  - Cấu hình dự án: `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `nest-cli.json`, `.prettierrc`, `.prettierignore`, `eslint.config.mjs`, `test/jest-e2e.json`, `.env.example` (đủ biến P1–P3), cập nhật `.gitignore`.
  - Mã nguồn đã hoàn thiện: `src/config/env.validation.ts` (`EnvironmentVariables`, `formatValidationErrors`, `validateEnv`), `src/app.module.ts`, `src/main.ts`.
- **Kiểm chứng đã chạy:**
  - `npm.cmd run format:check`: Pass (exit code `0`)
  - `npm.cmd run lint`: Pass (exit code `0`)
  - `npm.cmd run build`: Pass (exit code `0`, đã tạo `dist/main.js`)
  - `npm.cmd test -- --passWithNoTests`: Pass (exit code `0`, `No tests found`)
  - `validateEnv` (`dist/config/env.validation.js`): Pass (báo lỗi rõ khi thiếu biến bắt buộc; parse `PORT=3000` thành `number` và `AUTO_SEED='false'` thành `boolean false`).
  - `npm run test:e2e` / `docker compose`: Chưa chạy
- **Quyết định / Lưu ý cho phiên sau:**
  - Trên Windows PowerShell, `npm.ps1` bị chặn ExecutionPolicy nên cần dùng `npm.cmd` (hoặc bật ExecutionPolicy phù hợp).
- **Bước kế tiếp:** Thực hiện **`T-102`** (`docker-compose.yml` & `Dockerfile`) hoặc **`T-103`** (Common Infrastructure, Swagger `/docs` & `GET /health`).

### [2026-12-04] — Hoàn tất bộ tài liệu Requirements, Architecture, Planning & Governance

- **Task đã xử lý:** Khởi tạo toàn bộ khung tài liệu chuẩn trước khi code (Pre-implementation Docs).
- **Thay đổi chính:**
  - `docs/requirements/`: `functional-requirements.md` (`FR-001`..`FR-028`), `non-functional-requirements.md` (`NFR-001`..`NFR-015`), `business-rules.md` (`BR-001`..`BR-028` + Error Code Registry).
  - `docs/architecture/`: `architecture.md` (11 domain modules + 3 pure services + transaction/event/cron boundaries), `data-model.md` (ERD 10 bảng + 13 Enum + indexes), `api-specification.md` (41 endpoints + `/docs` + `/uploads/*`), `technical-decisions.md` (`ADR-001`..`ADR-014`).
  - `docs/planning/`: `implementation-plan.md`, `task.md` (`T-101`..`T-306`), `test-plan.md` (`IT-01`..`IT-04` + table-driven unit tests).
  - Root governance: `README.md`, `progress.md`, `AGENTS.md`.
- **Kiểm chứng đã chạy:** Đối chiếu chéo toàn bộ tài liệu với `docs/PRD.md` (không có tính năng Out-of-Scope V1 lọt vào thiết kế).
- **Lưu ý cho phiên sau:** Dự án chưa khởi tạo mã nguồn (`package.json`, `src/`, `Dockerfile`). Bắt đầu code từ `T-101` → `T-102` → `T-103`.
- **Bước kế tiếp:** Thực hiện **`T-101`** (Khởi tạo NestJS project, `.env.example` & `env.validation.ts`).

---

## 3. Template cập nhật cho các phiên sau (Copy & Dán lên đầu mục 2)

```markdown
### [YYYY-MM-DD] — <Tiêu đề ngắn gọn của phiên làm việc>

- **Task đã xử lý:** `T-xxx` (đã đánh dấu `[x]` trong `docs/planning/task.md` chưa: Có/Không)
- **Thay đổi chính:**
  - <Module / File đã tạo hoặc sửa>
- **Kiểm chứng đã chạy:**
  - `npm run lint`: <Pass / Fail / Chưa chạy>
  - `npm run build`: <Pass / Fail / Chưa chạy>
  - `npm test` / `npm run test:cov`: <Kết quả thực tế, % coverage nếu có>
  - `npm run test:e2e` / `docker compose`: <Kết quả thực tế nếu có>
- **Quyết định / Lưu ý cho phiên sau:**
  - <Vấn đề tồn đọng, lưu ý kỹ thuật hoặc blocker nếu có>
- **Bước kế tiếp:** Thực hiện **`T-yyy`** (<Tên ngắn gọn của task tiếp theo>).
```
