# PlantShop API — Hệ thống E-Commerce Cây Cảnh & Agent-Native MCP

[![CI](https://img.shields.io/github/actions/workflow/status/NghiaUT/PlantShopAPI/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](https://github.com/NghiaUT/PlantShopAPI/actions/workflows/ci.yml)
[![Video Demo](https://img.shields.io/badge/YouTube-Video%20Demo-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://youtu.be/gMIEGtdRBE8?si=merdsFjU2r8MnzpP)
[![Milestones](<https://img.shields.io/badge/Milestones-M1--M4%20(50%2F50%20Tasks)-2E7D32?style=for-the-badge&logo=checkmarx&logoColor=white>)](#-2-t%E1%BB%95ng-quan-s%E1%BA%A3n-ph%E1%BA%A9m-ph%C3%A2n-k%E1%BB%B3--ph%E1%BA%A1m-vi-%C4%91%E1%BB%93ng-b%E1%BB%99-prd)
[![Test Coverage](https://img.shields.io/badge/Coverage-98.97%25%20API%20%7C%20100%25%20MCP-00897B?style=for-the-badge&logo=jest&logoColor=white)](#-69-l%E1%BB%87nh-ki%E1%BB%83m-th%E1%BB%AD--ch%E1%BA%A5t-l%C6%B0%E1%BB%A3ng-m%C3%A3-ngu%E1%BB%93n)

![NestJS](https://img.shields.io/badge/NestJS_12-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js_22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![TypeORM](https://img.shields.io/badge/TypeORM_0.3-FE0803?style=for-the-badge&logo=typeorm&logoColor=white)
![Swagger](https://img.shields.io/badge/OpenAPI_3.0-85EA2D?style=for-the-badge&logo=swagger&logoColor=black)
![JWT & OAuth 2.0](https://img.shields.io/badge/JWT_%26_OAuth_2.0-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white)

![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP-111827?style=for-the-badge&logo=modelcontextprotocol&logoColor=white)
![Express](https://img.shields.io/badge/Express_5-000000?style=for-the-badge&logo=express&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-3E67B1?style=for-the-badge&logo=zod&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite_6-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![React Router](https://img.shields.io/badge/React_Router_v7-CA4245?style=for-the-badge&logo=reactrouter&logoColor=white)
![Docker Compose](https://img.shields.io/badge/Docker_Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![Jest](https://img.shields.io/badge/Jest_30-C21325?style=for-the-badge&logo=jest&logoColor=white)

Backend RESTful API, Standalone MCP Server và Giao diện Web cho nền tảng thương mại điện tử cây cảnh (**PlantShop**). Hệ thống bao phủ đầy đủ các luồng thương mại điện tử hiện đại: xác thực JWT + Atomic Refresh Rotation, Google OAuth 2.0 (`US-08`), xác thực email qua Mailpit (`US-09`), quản lý danh mục/sản phẩm & tìm kiếm tiếng Việt không dấu, upload ảnh kiểm tra magic bytes, **thuật toán gợi ý cây theo điều kiện không gian sống** (`US-10`), **gợi ý phụ kiện chậu/đất đi kèm** (`US-12`), đơn hàng **COD & VNPay Sandbox** (IPN idempotent + Expiry Cron), **Green Points** (`US-14`), **Đánh giá sản phẩm** (`US-13`, `US-18`), **Wishlist & Thông báo có hàng lại** (`US-11`), và **Phase 4 — Agent-Native Web & Standalone MCP** (`GET /llms.txt`, Agent PAT `ps_pat_...` + `@AgentScope` Default-Deny, Shopping Plans + Web Handoff, Care Plans `GMT+7`, `mcp-server/` Streamable HTTP và `frontend/` React) — hoàn tất **`50/50` tasks** xuyên suốt **M1–M4**.

---

## Video Demo

[![PlantShop Video Demo](https://img.youtube.com/vi/gMIEGtdRBE8/hqdefault.jpg)](https://youtu.be/gMIEGtdRBE8?si=merdsFjU2r8MnzpP)

> Xem video demo tổng quan hệ thống PlantShop (Backend API, Frontend React & Standalone MCP Server): [https://youtu.be/gMIEGtdRBE8](https://youtu.be/gMIEGtdRBE8?si=merdsFjU2r8MnzpP)

---

## 1. Tech Stack

- **Backend API (`plantshop-api`):** NestJS 12 (TypeScript strict), TypeORM 0.3 (`synchronize: false`, `SnakeNamingStrategy`) + PostgreSQL 16
- **Xác thực & Bảo mật:** JWT (`@nestjs/jwt`, `bcryptjs`), Atomic Refresh Token Rotation (SHA-256 + reuse detection), Google OAuth 2.0 (`google-auth-library`), Email Verification (`nodemailer` + Mailpit SMTP), **Agent PAT (`ps_pat_...`, SHA-256, `@AgentScope` Default-Deny, `60 req/phút/token`, `agent_audit_logs`)**, `helmet`, `@nestjs/throttler` (`10 req/phút/IP` cho `login`/`register`), `class-validator` / `class-transformer`
- **Thanh toán & Điểm thưởng:** VNPay Sandbox HMAC-SHA512 + Idempotent IPN (`GET /api/v1/payments/vnpay-ipn` bypass envelope/filter) + CLI `vnpay:mock-ipn`, Green Points (`US-14`)
- **Sự kiện & Tác vụ định kỳ:** `@nestjs/event-emitter` (`product.restocked` phát sau commit cho Wishlist Back-in-Stock Notifications; `order.placed_by_agent` phát sau commit tạo thông báo `AGENT_ORDER_PLACED`), `@nestjs/schedule` (cron dọn refresh token hết hạn `0 3 * * *` & tự động hủy đơn VNPay quá hạn `*/5 * * * *`)
- **Upload & Lưu trữ ảnh:** Multer (kiểm tra magic bytes JPEG/PNG/WebP, giới hạn `5MB`, lưu trên Docker Volume, phục vụ qua `/uploads/*`)
- **Standalone MCP Server (`mcp-server/`):** `@modelcontextprotocol/sdk` (Streamable HTTP tại `/mcp`), `express`, `zod`, `openapi-typescript` (sinh types tự động từ `/docs-json`), IP rate limit Guest `30 req/phút/IP`
- **Giao diện Web (`frontend/`):** React 19, Vite 6, Tailwind CSS v4, React Router v7 (chạy local cổng `5173`, chưa đóng container Docker ở Phase 4)
- **Tài liệu & Khám phá API:** Swagger / OpenAPI 3.0 tại `/docs` (OpenAPI JSON tại `/docs-json`) và `GET /llms.txt` (`text/plain`, bypass `/api/v1` & envelope)
- **Đóng gói, CI & Kiểm thử:** Docker Compose (`postgres`, `mailpit`, `api`, `mcp-server`), GitHub Actions CI 3 nhánh (`ci` API, `mcp-server`, và `e2e` PostgreSQL 16 kèm `e2e-filter` tự bỏ qua khi PR/push chỉ sửa `docs/**`, `*.md`, `frontend/**`), Jest + Supertest: API `38` unit suites (`1.404` tests, `98.95%` lines), `mcp-server/` `12` unit suites (`106` tests, `100%` lines), `6` E2E suites (`57` tests gồm `IT-01`..`IT-07` + recommend plant) và `1` MCP integration suite (`4` tests, `IT-08`)

---

## 2. Tổng quan Sản phẩm, Phân kỳ & Phạm vi (Đồng bộ PRD)

### 2.1. Phân kỳ triển khai (`50/50` tasks — Đạt M1–M4)

| Giai đoạn                                              | Mục tiêu                                                                                                                                                                                                                                                                 | Mốc bàn giao        | Trạng thái                                       |
| :----------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------ | :----------------------------------------------- |
| **Phase 1 — Core MVP (`M`)**                           | Hạ tầng NestJS + Docker, Auth (JWT + Atomic Refresh Rotation), Categories, Uploads, Products + Search không dấu, Gợi ý cây (`US-10`) & phụ kiện (`US-12`), Orders COD + State Machine, Seed Data, Unit Test `>= 70%` + Integration Test P1 (`IT-01`..`IT-03`).           | **M1 (17/12/2026)** | **Hoàn thành (`18/18` tasks: `T-101`..`T-118`)** |
| **Phase 2 — Trải nghiệm & Thanh toán (`S`)**           | Reviews (`US-13`, `US-18`), Wishlist & Back-in-Stock Notifications (`US-11`), VNPay Sandbox, IPN idempotent (`IT-04`), Expiry Cron & CLI `vnpay:mock-ipn` (`US-07`).                                                                                                     | **M2 (24/12/2026)** | **Hoàn thành (`9/9` tasks: `T-201`..`T-209`)**   |
| **Phase 3 — Mở rộng (`C`)**                            | Green Points (`US-14`), Google OAuth 2.0 (`US-08`), Email Verification + Mailpit (`US-09`), hoàn thiện tài liệu/Swagger & nghiệm thu M3.                                                                                                                                 | **M3 (31/12/2026)** | **Hoàn thành (`6/6` tasks: `T-301`..`T-306`)**   |
| **Phase 4 — Agent-Native Web & Standalone MCP (`P4`)** | `GET /llms.txt`, Agent PAT (`ps_pat_...`) + `@AgentScope` + Audit Logs, Shopping Plans + Web Handoff (`CartContext`), Care Plans (`GMT+7`) + Check-in logs, Standalone `mcp-server/` (21 tools, 4 resources, 3 prompts), Frontend React (`frontend/`), `IT-05`..`IT-08`. | **M4**              | **Hoàn thành (`17/17` tasks: `T-401`..`T-417`)** |

### 2.2. Vai trò & Ranh giới Out-of-Scope (theo [docs/PRD.md](./docs/PRD.md))

- **Phân quyền RBAC:** Cơ sở dữ liệu có đúng **2 Role** là `CUSTOMER` và `ADMIN` (`Guest` là trạng thái chưa đăng nhập). Tài khoản `ADMIN` chỉ được tạo qua seed (không có API tạo Admin), bị chặn tạo/dùng Agent PAT (`403 FORBIDDEN`) và nếu muốn mua hàng phải dùng tài khoản `CUSTOMER` riêng.
- **Out-of-Scope V1:** Không chat trực tiếp trong hệ thống; không tự hủy đơn sau khi Admin xác nhận hoặc đổi/trả sau `DELIVERED`; không hoàn tiền tự động qua API VNPay; không danh mục đa cấp; không lấy lại `paymentUrl` (chỉ trả 1 lần ở `POST /orders`); không sửa/xóa review của khách; không job dọn ảnh mồ côi; không quên/đổi mật khẩu, `PATCH /users/me`, dashboard Admin hay endpoint mock IPN trong API.
- **Out-of-Scope Phase 4:** Không WebMCP (`navigator.modelContext`) hay `/.well-known/mcp.json`; không OAuth 2.1 DCR cho MCP (chỉ dùng Scoped PAT Bearer); không cho Agent đặt trực tiếp đơn `VNPAY` (VNPay luôn phải qua Web); không chatbot AI nhúng trên web; không MCP Tools cho `ADMIN`; không Cron nhắc tưới hay tự tạo Care Plan khi `DELIVERED`; không `PATCH /agent-tokens/:id` (token bất biến); không audit log cho `GET 200`; không endpoint `POST /shopping-plans/:id/convert-order` hay trang checkout riêng.

### 2.3. Toàn bộ Endpoints V1 + Phase 4 (`60` API endpoints trên `/docs` & `/llms.txt` + static `/uploads/*`)

| Nhóm                               |  Số lượng  | Endpoints                                                                                                                                                                                                                                       |
| :--------------------------------- | :--------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **System & Discovery**             |     2      | `GET /health` _(bypass `/api/v1`)_, `GET /llms.txt` _(P4, Public, `text/plain`, bypass `/api/v1` & envelope)_                                                                                                                                   |
| **Auth & Users**                   |     8      | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/google`, `POST /api/v1/auth/verify-email/request`, `GET /api/v1/auth/verify-email`, `GET /api/v1/users/me` |
| **Categories**                     |     5      | `GET /api/v1/categories`, `GET/POST /api/v1/admin/categories`, `PATCH/DELETE /api/v1/admin/categories/:id`                                                                                                                                      |
| **Uploads**                        | 1 + static | `POST /api/v1/uploads/products`, `GET /uploads/*` _(static, bypass `/api/v1`)_                                                                                                                                                                  |
| **Products & Recommendations**     |     8      | `GET /api/v1/products`, `GET /api/v1/products/:id`, `POST /api/v1/products/recommend`, `GET/POST /api/v1/admin/products`, `GET/PATCH /api/v1/admin/products/:id`, `PATCH /api/v1/admin/products/:id/stock`                                      |
| **Orders**                         |     8      | `POST/GET /api/v1/orders`, `GET /api/v1/orders/:id`, `PATCH /api/v1/orders/:id/cancel`, `GET /api/v1/admin/orders`, `GET /api/v1/admin/orders/:id`, `PATCH /api/v1/admin/orders/:id/status`, `PATCH /api/v1/admin/orders/:id/confirm-refund`    |
| **Payments (VNPay)**               |     2      | `GET /api/v1/payments/vnpay-return`, `GET /api/v1/payments/vnpay-ipn` _(bypass envelope & filter, luôn trả HTTP `200` JSON thô)_                                                                                                                |
| **Reviews**                        |     4      | `GET /api/v1/products/:id/reviews`, `POST /api/v1/reviews`, `GET /api/v1/admin/reviews`, `PATCH /api/v1/admin/reviews/:id/status`                                                                                                               |
| **Wishlists & Notifications**      |     5      | `GET /api/v1/wishlists`, `POST/DELETE /api/v1/wishlists/:productId`, `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`                                                                                                        |
| **Agent Tokens & Audit Logs (P4)** |     4      | `POST /api/v1/agent-tokens`, `GET /api/v1/agent-tokens`, `DELETE /api/v1/agent-tokens/:id`, `GET /api/v1/agent-tokens/audit-logs` _(CUSTOMER JWT-only)_                                                                                         |
| **Shopping Plans (P4)**            |     6      | `POST /api/v1/shopping-plans`, `GET /api/v1/shopping-plans`, `GET /api/v1/shopping-plans/:id`, `PATCH /api/v1/shopping-plans/:id`, `PATCH /api/v1/shopping-plans/:id/archive`, `GET /api/v1/shopping-plans/:id/checkout-preview`                |
| **Care Plans (P4)**                |     7      | `POST /api/v1/care-plans`, `GET /api/v1/care-plans`, `GET /api/v1/care-plans/due`, `GET /api/v1/care-plans/:id`, `PATCH /api/v1/care-plans/:id`, `DELETE /api/v1/care-plans/:id`, `POST /api/v1/care-plans/:id/logs`                            |

---

## 3. Sơ đồ tài liệu dự án (Documentation Map)

| Tài liệu                                                                                               | Vai trò                                                                                                           |
| :----------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| [docs/PRD.md](./docs/PRD.md)                                                                           | Tài liệu yêu cầu sản phẩm gốc (**Source of Truth cao nhất**)                                                      |
| [docs/requirements/functional-requirements.md](./docs/requirements/functional-requirements.md)         | `36` yêu cầu chức năng (`FR-001`..`FR-036`), ma trận phân quyền, `@AgentScope` & truy vết `US-01`..`US-24`        |
| [docs/requirements/non-functional-requirements.md](./docs/requirements/non-functional-requirements.md) | `21` nhóm yêu cầu phi chức năng (`NFR-001`..`NFR-021`): bảo mật, concurrency, testing, MCP, vận hành              |
| [docs/requirements/business-rules.md](./docs/requirements/business-rules.md)                           | `36` quy tắc nghiệp vụ (`BR-001`..`BR-036`), State Machine 18 dòng, Agent/Plan/Care, bảng `RspCode` & `41` mã lỗi |
| [docs/architecture/architecture.md](./docs/architecture/architecture.md)                               | Kiến trúc Modular Monolith, cấu trúc `src/`, `mcp-server/`, `frontend/`, 4 Pure Services, Cron & Events           |
| [docs/architecture/data-model.md](./docs/architecture/data-model.md)                                   | ERD `16` bảng, Enum, ràng buộc PostgreSQL, Indexing, Migrations P1–P4 & Seed specification                        |
| [docs/architecture/api-specification.md](./docs/architecture/api-specification.md)                     | Hợp đồng `60` REST endpoints, Unified Response Envelope, `@AgentScope`, MCP Tools/Resources/Prompts & Frontend P4 |
| [docs/architecture/technical-decisions.md](./docs/architecture/technical-decisions.md)                 | `19` Architecture Decision Records (`ADR-001`..`ADR-019`)                                                         |
| [docs/planning/implementation-plan.md](./docs/planning/implementation-plan.md)                         | Lộ trình triển khai các Stage & Phase (`P1`–`P4`)                                                                 |
| [docs/planning/task.md](./docs/planning/task.md)                                                       | Danh sách `50` task (`T-101`..`T-417`), dependencies & acceptance criteria                                        |
| [docs/planning/test-plan.md](./docs/planning/test-plan.md)                                             | Chiến lược kiểm thử Unit, Integration concurrency (`IT-01`..`IT-08`) & Exit Criteria (`M1`–`M4`)                  |
| [progress.md](./progress.md)                                                                           | Theo dõi tiến độ & nhật ký xuyên suốt các phiên làm việc                                                          |
| [AGENTS.md](./AGENTS.md)                                                                               | Trung tâm điều phối AI Agent, Coding Conventions & Guardrails                                                     |

---

## 4. Standalone MCP Server & Agent-Native Capabilities

Dịch vụ [`mcp-server/`](./mcp-server) là một Node.js/TypeScript server độc lập giao tiếp theo chuẩn **Model Context Protocol (Streamable HTTP)** tại `/mcp` (kèm `GET /health`), đồng bộ kiểu dữ liệu REST tự động từ `/docs-json` qua `openapi-typescript`.

- **Discovery (`GET /llms.txt`):** Trả `text/plain` (bypass `/api/v1` và envelope) công bố `MCP_PUBLIC_URL`, đường dẫn tạo PAT (`/agent-hub`), 3 scopes và nguyên tắc an toàn.
- **Bảo mật Scoped PAT (`ps_pat_...`):** Chỉ `CUSTOMER` được tạo tối đa `5` token hoạt động tại `/agent-hub` (hạn `7`/`30`/`90` ngày, bất biến). Mọi route không gắn `@AgentScope` bị chặn mặc định (`403 AGENT_SCOPE_DENIED`); giới hạn `60 req/phút/token`; audit log ghi các thao tác `POST`/`PATCH`/`DELETE` và lỗi `401`/`403`/`429` kèm `X-MCP-Tool`. Riêng scope `order` yêu cầu tài khoản đã xác thực email, địa chỉ nhận hàng cố định và trần hạn mức ngày/giá trị.

### 4.1. Danh mục MCP Tools (`21`), Resources (`4`) & Prompts (`3`)

#### 21 MCP Tools theo nhóm

| Nhóm                  |       Scope / Auth       | Tools & Công dụng ngắn gọn                                                                                                                                                                                   |
| :-------------------- | :----------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Catalog**           | Guest (`30 req/phút/IP`) | `list_categories` (danh mục active), `search_products` (lọc/tìm kiếm sản phẩm), `get_product_detail` (chi tiết cây & chậu/đất gợi ý), `recommend_plants` (chấm điểm cây theo ánh sáng, thú cưng, lịch tưới). |
| **Profile & Orders**  |          `read`          | `get_my_profile` (hồ sơ & Green Points), `list_my_orders` (lịch sử đơn), `get_order_detail` (chi tiết đơn & trạng thái đánh giá).                                                                            |
| **Wishlist & Notify** |     `read` / `plan`      | `list_wishlist` (xem danh sách yêu thích), `manage_wishlist` (thêm/xóa idempotent), `list_notifications` (xem thông báo nhập hàng / đơn Agent).                                                              |
| **Shopping Plans**    |     `read` / `plan`      | `list_shopping_plans`, `create_shopping_plan` (lưu kế hoạch kèm `rationale`/`warnings`), `update_shopping_plan`, `preview_plan_checkout` (báo giá live từ `OrderPricingService` & trả `handoffUrl` về Web).  |
| **Care Plans**        |     `read` / `plan`      | `list_care_plans`, `get_due_care_tasks` (danh sách đến hạn tưới theo `GMT+7`), `create_care_plan`, `update_care_plan`, `log_care_action` (check-in `WATER`/`FERTILIZE`/`PRUNE`/`MIST`/`NOTE`).               |
| **Direct COD Order**  |         `order`          | `place_cod_order_from_plan` (đặt đơn COD từ plan `DRAFT`, địa chỉ lấy từ token, trong hạn mức), `cancel_agent_order` (chỉ hủy đơn `PENDING/UNPAID` do chính token đó tạo).                                   |

#### 4 MCP Resources

| Resource URI                 | Scope / Auth | Mô tả                                                                       |
| :--------------------------- | :----------: | :-------------------------------------------------------------------------- |
| `plantshop://categories`     |    Guest     | Danh sách danh mục sản phẩm đang hoạt động.                                 |
| `plantshop://me/summary`     |    `read`    | Tóm tắt hồ sơ khách hàng, số dư `greenPoints` và trạng thái xác thực email. |
| `plantshop://plans/{planId}` |    `read`    | Chi tiết một Shopping Plan kèm các món, lý do và cảnh báo hiện tại.         |
| `plantshop://care/due`       |    `read`    | Danh sách cây đang đến hạn hoặc quá hạn tưới tính theo ngày lịch `GMT+7`.   |

#### 3 MCP Prompts

| Prompt Name                 | Mục đích                                                                                                                                                                                                      |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `plan-green-space`          | Thu thập điều kiện ánh sáng, thú cưng, tần suất tưới & ngân sách → gọi `recommend_plants` + `get_product_detail` → tạo plan (`create_shopping_plan`) → báo giá (`preview_plan_checkout`) và gửi `handoffUrl`. |
| `track-orders-and-restock`  | Tổng hợp nhanh đơn hàng (`list_my_orders`), sản phẩm quan tâm (`list_wishlist`) và thông báo có hàng lại (`list_notifications`).                                                                              |
| `daily-plant-care-briefing` | Kéo danh sách cần tưới hôm nay (`get_due_care_tasks`), giải thích `careTips` và đề xuất ghi nhật ký (`log_care_action`) khi người dùng xác nhận.                                                              |

### 4.2. Chạy `mcp-server/` độc lập & Cấu hình Quick Connect

Khi chạy `docker compose up -d --build`, service `mcp-server` đã tự khởi động tại `http://localhost:3001/mcp` (healthcheck `GET http://localhost:3001/health`). Để chạy local ngoài Docker (yêu cầu `plantshop-api` đang chạy tại `http://localhost:3000`):

```bash
npm --prefix mcp-server ci
npm --prefix mcp-server run start:dev   # Watch mode trên MCP_PORT (mặc định 3001)

# Hoặc build & chạy production / đồng bộ lại OpenAPI types từ /docs-json
npm --prefix mcp-server run build && npm --prefix mcp-server run start
npm --prefix mcp-server run generate:types
```

Thay `<YOUR_PS_PAT_TOKEN>` bằng token `ps_pat_...` tạo tại `http://localhost:5173/agent-hub` (hoặc bỏ `Authorization` nếu chỉ dùng Guest Catalog tools):

- **Cursor** (`.cursor/mcp.json`) & **Antigravity** (`mcp_config.json`):

```json
{
  "mcpServers": {
    "plantshop": {
      "url": "http://localhost:3001/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_PS_PAT_TOKEN>"
      }
    }
  }
}
```

- **VS Code** (`.vscode/mcp.json`):

```json
{
  "servers": {
    "plantshop": {
      "type": "http",
      "url": "http://localhost:3001/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_PS_PAT_TOKEN>"
      }
    }
  }
}
```

- **MCP Inspector** (`Streamable HTTP`):

```json
{
  "transport": "streamable-http",
  "url": "http://localhost:3001/mcp",
  "headers": {
    "Authorization": "Bearer <YOUR_PS_PAT_TOKEN>"
  }
}
```

> **Lưu ý hạn chế PAT với OAuth Connectors:** Phase 4 sử dụng **Bearer PAT tĩnh (`Authorization: Bearer ps_pat_...`)** và không triển khai OAuth 2.1 / Dynamic Client Registration (Out-of-Scope Phase 4). Các client hỗ trợ header `Authorization` tùy biến (**Cursor, VS Code, Antigravity, MCP Inspector**) kết nối trực tiếp được ngay; các remote connector bắt buộc OAuth 2.1 DCR (như một số cấu hình mặc định trên **Claude Desktop / ChatGPT Connectors**) sẽ không kết nối được bằng PAT tĩnh.

---

## 5. Quy trình phát triển AI-First & Tiến hóa Hệ thống Skills (Technical Case Study)

Trong quá trình xây dựng PlantShop từ Phase 1 đến Phase 4, tôi không dùng AI theo kiểu "nhờ viết code từng mảnh rời rạc", mà thiết kế hẳn một **hệ thống điều phối AI-first** nằm trong [`AGENTS.md`](./AGENTS.md) và thư mục [`.agents/skills/`](./.agents/skills). Càng về các phase sau, chính những va chạm thực tế về context window, sai lệch spec, lỗi lọt qua mock và chi phí quota đã buộc tôi phải nâng cấp workflow qua **5 chặng rõ rệt**.

```mermaid
flowchart LR
    Specs["Specs & PRD (Source of Truth)"] --> Plan["Task & AC (docs/planning/task.md)"]
    Plan --> Swarm["Swarm v2: Builder (2 Parallel Lanes via workspace: share)"]
    Swarm --> Gate["Read-only Validator (6 Angles, 0-Critical Gate)"]
    Gate -->|"ERR-TASK-* Fix Loop"| Swarm
    Gate -->|"Pass 0-Critical"| Human["Human Gates (npm install / DB / Commit)"]
    Human --> CI["CI: API Unit + MCP Unit + PostgreSQL E2E (Path Filter)"]
```

### 5.1. Năm chặng tiến hóa workflow & nâng cấp Skills (theo lịch sử Git)

1. **Chặng 1 — Docs-First & Single-Source Governance (`AGENTS.md`, `progress.md`, `git-workflow`):**
   - Ngay từ đầu dự án, tôi chốt quy tắc nguồn chuẩn: `PRD.md > requirements/*.md > architecture/*.md > planning/*.md > mã nguồn hiện tại`. Mọi xung đột nghiệp vụ buộc AI dừng lại hỏi chứ không tự suy đoán.
   - `progress.md` đóng vai trò bộ nhớ dài hạn xuyên phiên, còn `git-workflow` được tách thành router + references (`atomic-commits.md`, `git-safety.md`...) để tránh `git add -A` hay commit nhầm bí mật.
2. **Chặng 2 — Human-in-the-Loop với 3 skill thủ công (`scaffold-next-task`, `implement-test-suite`, `validate-current-task`):**
   - Tôi tách công việc thành 3 bước tường minh: AI sinh khung file kèm `// TODO(T-xxx)` và `it.todo()`, kiểm soát logic test bám [`test-plan.md`](./docs/planning/test-plan.md) mà **tuyệt đối không sửa code production**, rồi qua cổng `validate-current-task` (chỉ đọc) trước khi đánh dấu `[x]`.
3. **Chặng 3 — Tối ưu ngữ cảnh & siết bằng chứng (`Progressive Context Discovery`, `Diff-First Scoping`, `Concrete Evidence`):**
   - Khi codebase phình to, việc đọc toàn bộ docs mỗi lượt làm loãng context và tốn token. Tôi tái cấu trúc 3 skill trên sang **Progressive Context Discovery** (chỉ đọc đúng mục liên quan của task), khoanh vùng verify theo file vừa sửa, và bắt buộc mọi finding từ validator phải kèm **dẫn chứng/case cụ thể** (cấm nhận xét chung chung).
   - Đồng thời, tôi phân ranh giới rõ giữa **`validate-current-task`** (đối chiếu **1 task** với spec trước khi đóng task) và **`/ponytail-audit`** (rà soát bug, concurrency, bloat trên **toàn repo** sau khi xong mỗi Stage).
4. **Chặng 4 — Tự động hóa đa tác tử với `swarm-task-pipeline` v1 (4 agents):**
   - Để chạy liên hoàn nhiều task, tôi dựng pipeline 4 vai trò: `scaffolder -> implementer -> tester -> validator` kèm monitor theo dõi stall, vòng lặp sửa lỗi gắn mã `ERR-<TASK>-*`, và các cổng xin phép con người khi đụng `npm install`, Docker hoặc E2E.
   - Toàn bộ hướng dẫn skill được chuẩn hóa sang tiếng Anh để giảm nhiễu ngữ nghĩa và tăng độ tuân thủ của model.
5. **Chặng 5 — Tối ưu tốc độ & quota với `swarm-task-pipeline-v2` (2 agents + chạy song song 2 lane):**
   - Nhận thấy bước bàn giao 4 tầng lặp lại nhiều lượt đọc-hiểu, ở Phase 4 tôi nâng cấp lên [`swarm-task-pipeline-v2`](./.agents/skills/swarm-task-pipeline-v2/SKILL.md): gộp phần dựng khung + code + test về một **`builder`** (kèm phân tầng model theo vai trò) trước khi giao cho **`validator` read-only** (cổng `0-Critical`), và cho phép chạy **2 làn song song** qua `workspace: "share"` (như cặp `T-405..T-406 // T-410`), rút ngắn ~40–50% thời gian và quota mà không đánh đổi chất lượng kiểm định.

### 5.2. Cơ chế kiểm soát AI (Governance & Safety Guardrails)

- **Chống scope creep bằng Out-of-Scope Guardrails:** Mọi tính năng ngoài phạm vi V1 và Phase 4 đều được liệt kê tường minh trong `PRD.md` và `AGENTS.md` để AI không tự ý "sáng tạo" thêm tính năng thừa.
- **Human Approval Gates:** AI không được tự ý cài package (`npm install`), thực thi lệnh xóa/reset DB ngoài phạm vi test, hay `git commit` / `git push` khi chưa có xác nhận.
- **Pure Domain Services để tách test:** 4 lõi nghiệp vụ (`PlantMatchScoringService`, `OrderPricingService`, `OrderStateTransitionGuard`, `CareScheduleService`) bị cấm inject TypeORM `Repository`/`DataSource`, đảm bảo unit test chạy thuần túy và nhanh.

### 5.3. Bài học thực chiến từ các sự cố thật

- **Sự cố SQL projection ở `recommendPlants` (`67ea965` → `669ed75` → `feb18a2`):**  
  Khi tối ưu query danh sách sản phẩm bằng `.select(PUBLIC_PRODUCT_LIST_SELECT)`, `ProductsService.recommendPlants()` vô tình bỏ sót 3 cột (`isActive`, `wateringIntervalDays`, `toxicityNote`). Trên PostgreSQL thật, TypeORM hydrate `plant.isActive === undefined`, làm điều kiện `plant.isActive !== true` trong `PlantMatchScoringService` loại bỏ **100% cây** và API trả `[]`. Đáng chú ý là lỗi này vẫn lọt qua bộ unit test (~99% coverage) vì mock `QueryBuilder` trả object giả đủ trường, còn bộ E2E lúc đó chưa gọi thật `POST /api/v1/products/recommend`.  
  → **Cách tôi khắc phục triệt để:** Tách hẳn DB test qua `.env.test.local` (`506c312`, `666cb7f`), đưa job `e2e` chạy trên PostgreSQL 16 vào GitHub Actions CI (kèm `e2e-filter` bỏ qua khi chỉ sửa docs/frontend) và bổ sung E2E test thật cho `POST /api/v1/products/recommend` (`feb18a2`).
- **Concurrency deadlock ở `agent_audit_logs` (`T-416` / `IT-06`):**  
  Chỉ khi chạy `Promise.all` đặt đơn Agent song song trên PostgreSQL thật, bài test mới phát hiện xung đột khóa FK giữa transaction đặt đơn (`agent_tokens FOR UPDATE` → `orders`) và transaction ghi audit. Giải pháp là khóa `FOR KEY SHARE` trên `agent_tokens` trước khi insert `agent_audit_logs` (cùng thứ tự khóa với `OrdersService`) kèm retry mã lỗi `40P01`.

---

## 6. Hướng dẫn Cài đặt, Chạy dự án & Kiểm thử

### 6.1. Yêu cầu môi trường

- **Node.js** `>= 20 LTS` (khuyến nghị **Node.js 22**, khớp `Dockerfile` và GitHub Actions CI) & **npm**
- **Docker** & **Docker Compose v2**

### 6.2. Biến môi trường

Sao chép [`.env.example`](./.env.example) thành `.env` và điều chỉnh nếu cần (các giá trị mặc định trong `.env.example` đủ để chạy ngay ở môi trường local/Docker):

```bash
cp .env.example .env
```

Toàn bộ biến môi trường của `plantshop-api` được validate lúc khởi động tại [`src/config/env.validation.ts`](./src/config/env.validation.ts), và biến của `mcp-server/` được validate tại [`mcp-server/src/config/env.ts`](./mcp-server/src/config/env.ts):

| Biến môi trường                     | Bắt buộc khi boot  | Mặc định / Ví dụ trong `.env.example`                                    | Mô tả                                                                                                                                                                 |
| :---------------------------------- | :----------------: | :----------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                          |      Tùy chọn      | `development`                                                            | `development` \| `production` \| `test`                                                                                                                               |
| `PORT`                              |      Tùy chọn      | `3000`                                                                   | Cổng HTTP của `plantshop-api` (`1`..`65535`)                                                                                                                          |
| `TZ`                                |      Tùy chọn      | `Asia/Ho_Chi_Minh`                                                       | Múi giờ hiển thị, format tham số VNPay & ngày lịch P4 (`GMT+7`); DB vẫn lưu `timestamptz` UTC                                                                         |
| `DATABASE_URL`                      |    **Bắt buộc**    | `postgresql://plantshop:plantshop@localhost:5432/plantshop`              | Chuỗi kết nối PostgreSQL (Docker Compose tự override trỏ tới host `postgres`)                                                                                         |
| `CORS_ORIGINS`                      |      Tùy chọn      | `*`                                                                      | Danh sách origin phân tách dấu phẩy, hoặc `*`                                                                                                                         |
| `AUTO_SEED`                         |      Tùy chọn      | `false`                                                                  | `true` \| `false` — tự động chạy seed idempotent khi boot (Docker Compose đặt `true`)                                                                                 |
| `JWT_ACCESS_SECRET`                 |    **Bắt buộc**    | `change-me-jwt-access-secret`                                            | Secret ký Access Token — **phải khác `JWT_REFRESH_SECRET`**                                                                                                           |
| `JWT_REFRESH_SECRET`                |    **Bắt buộc**    | `change-me-jwt-refresh-secret`                                           | Secret ký Refresh Token — **phải khác `JWT_ACCESS_SECRET`**                                                                                                           |
| `JWT_ACCESS_EXPIRES`                |      Tùy chọn      | `15m`                                                                    | Thời hạn Access Token (khớp `^\d+(ms\|s\|m\|h\|d\|w\|y)?$`)                                                                                                           |
| `JWT_REFRESH_EXPIRES`               |      Tùy chọn      | `1d`                                                                     | Thời hạn Refresh Token (khớp `^\d+(ms\|s\|m\|h\|d\|w\|y)?$`)                                                                                                          |
| `PUBLIC_BASE_URL`                   |    **Bắt buộc**    | `http://localhost:3000`                                                  | URL gốc công khai dùng để sinh link ảnh `/uploads/...` và link xác thực email                                                                                         |
| `UPLOAD_DIR`                        |    **Bắt buộc**    | `./uploads`                                                              | Thư mục lưu ảnh upload trên ổ đĩa (Docker Compose tự override thành `/app/uploads`)                                                                                   |
| `VNP_TMN_CODE`                      |    **Bắt buộc**    | `DEMO_TMN_CODE`                                                          | Mã terminal VNPay Sandbox (dùng giá trị demo nếu chỉ test qua CLI `vnpay:mock-ipn`)                                                                                   |
| `VNP_HASH_SECRET`                   |    **Bắt buộc**    | `demo-vnpay-hash-secret-change-me`                                       | Secret ký HMAC-SHA512 cho VNPay URL & IPN                                                                                                                             |
| `VNP_URL`                           |    **Bắt buộc**    | `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`                     | Endpoint cổng thanh toán VNPay Sandbox                                                                                                                                |
| `VNP_RETURN_URL`                    |    **Bắt buộc**    | `http://localhost:3000/api/v1/payments/vnpay-return`                     | URL VNPay redirect trình duyệt sau thanh toán                                                                                                                         |
| `SMTP_HOST`                         |      Tùy chọn      | `localhost`                                                              | Host SMTP gửi email xác thực (Docker Compose tự override thành `mailpit`)                                                                                             |
| `SMTP_PORT`                         |      Tùy chọn      | `1025`                                                                   | Cổng SMTP (`1`..`65535`; Mailpit lắng nghe cổng `1025`)                                                                                                               |
| `GOOGLE_CLIENT_ID`                  |      Tùy chọn      | _(để trống)_                                                             | Google OAuth 2.0 Client ID (chỉ bắt buộc khi gọi `POST /api/v1/auth/google`)                                                                                          |
| `FRONTEND_BASE_URL`                 |      Tùy chọn      | `http://localhost:5173`                                                  | URL gốc Web App `frontend/` (dùng trong `/llms.txt` và `handoffUrl` của `mcp-server/`)                                                                                |
| `MCP_PUBLIC_URL`                    |      Tùy chọn      | `http://localhost:3001/mcp`                                              | URL công khai của MCP Server dùng để công bố trong `GET /llms.txt`                                                                                                    |
| `AGENT_TOKEN_RATE_LIMIT_PER_MINUTE` |      Tùy chọn      | `60`                                                                     | Giới hạn request/phút cho mỗi Agent PAT tại `plantshop-api`                                                                                                           |
| `AGENT_DEFAULT_MAX_ORDERS_PER_DAY`  |      Tùy chọn      | `3`                                                                      | Hạn mức đơn COD mặc định/ngày/token khi tạo PAT có scope `order`                                                                                                      |
| `AGENT_HARD_MAX_ORDERS_PER_DAY`     |      Tùy chọn      | `10`                                                                     | Trần cứng số đơn COD/ngày/token                                                                                                                                       |
| `AGENT_DEFAULT_MAX_ORDER_SUBTOTAL`  |      Tùy chọn      | `2000000`                                                                | Hạn mức subtotal mặc định/đơn (VND) cho Agent PAT                                                                                                                     |
| `AGENT_HARD_MAX_ORDER_SUBTOTAL`     |      Tùy chọn      | `5000000`                                                                | Trần cứng subtotal/đơn (VND) cho Agent PAT                                                                                                                            |
| `MCP_PORT`                          |      Tùy chọn      | `3001`                                                                   | Cổng HTTP của standalone `mcp-server/`                                                                                                                                |
| `MCP_GUEST_RATE_LIMIT_PER_MINUTE`   |      Tùy chọn      | `30`                                                                     | Giới hạn request/phút/IP cho Guest tools tại `mcp-server/`                                                                                                            |
| `POSTGRES_USER`                     | Tùy chọn (Docker)  | `plantshop`                                                              | User cho container `postgres` trong `docker-compose.yml`                                                                                                              |
| `POSTGRES_PASSWORD`                 | Tùy chọn (Docker)  | `plantshop`                                                              | Mật khẩu cho container `postgres` trong `docker-compose.yml`                                                                                                          |
| `POSTGRES_DB`                       | Tùy chọn (Docker)  | `plantshop`                                                              | Tên database cho container `postgres` trong `docker-compose.yml`                                                                                                      |
| `API_BASE_URL`                      | Tùy chọn (MCP/CLI) | `http://localhost:3000/api/v1` _(MCP)_ / `http://localhost:3000` _(CLI)_ | `mcp-server/` mặc định `http://localhost:3000/api/v1` (Docker Compose override thành `http://api:3000/api/v1`); CLI `vnpay:mock-ipn` mặc định `http://localhost:3000` |

### 6.3. Chạy 1 chạm bằng Docker Compose

Đảm bảo đã tạo file `.env` từ `.env.example` (`api` đọc `env_file: .env`):

```bash
# Khởi động sạch 4 services: postgres (16-alpine), mailpit (SMTP 1025 / UI 8025), api (migration:run + AUTO_SEED=true) và mcp-server (:3001)
docker compose up -d --build

# Hoặc xóa toàn bộ volume cũ (DB + uploads) để khởi động mới hoàn toàn từ đầu
docker compose down -v && docker compose up -d --build
```

> **Lưu ý Docker overrides:** Trong [`docker-compose.yml`](./docker-compose.yml), service `api` tự động ghi đè `DATABASE_URL` (trỏ vào `postgres`), `UPLOAD_DIR=/app/uploads`, `AUTO_SEED=true`, `SMTP_HOST=mailpit` và `SMTP_PORT=1025`; service `mcp-server` tự động nhận `API_BASE_URL=http://api:${PORT:-3000}/api/v1`, `FRONTEND_BASE_URL`, `MCP_PORT`, `MCP_GUEST_RATE_LIMIT_PER_MINUTE` nên bạn không cần sửa `.env` giữa môi trường local và Docker.

Sau khi khởi động thành công:

- **API Base URL:** `http://localhost:3000/api/v1` _(hoặc cổng theo `PORT`)_
- **Swagger UI:** `http://localhost:3000/docs`
- **OpenAPI JSON:** `http://localhost:3000/docs-json`
- **LLMs Discovery (`text/plain`):** `http://localhost:3000/llms.txt`
- **API Healthcheck:** `GET http://localhost:3000/health`
- **Standalone MCP Server (Streamable HTTP):** `http://localhost:3001/mcp` _(hoặc cổng theo `MCP_PORT`)_
- **MCP Healthcheck:** `GET http://localhost:3001/health`
- **Mailpit Web UI (xem email xác thực `US-09`):** `http://localhost:8025` _(SMTP tại `localhost:1025`)_
- **Static Uploads:** `http://localhost:3000/uploads/<key>`

### 6.4. Chạy local (Development)

```bash
# 1. Cài dependencies và tạo .env
npm ci
cp .env.example .env

# 2. Khởi động PostgreSQL và Mailpit bằng Docker
docker compose up -d postgres mailpit

# 3. Build, chạy migrations và seed data
npm run build
npm run migration:run
npm run seed

# 4. Chạy dev server cho API (watch mode)
npm run start:dev
```

### 6.5. Migration & Seed Data thủ công

```bash
# Build dự án trước khi chạy migration/seed (các script chạy trên thư mục dist/)
npm run build

# Quản lý database migrations (synchronize luôn đặt false)
npm run migration:run
npm run migration:show
npm run migration:revert

# Chạy seed data idempotent (hoặc đặt AUTO_SEED=true khi chạy Docker)
npm run seed

# Xóa sạch dữ liệu cũ rồi seed lại từ đầu
npm run seed -- --reset
```

**Dữ liệu seed mặc định** (idempotent theo cơ chế _insert-if-missing_ — chạy lặp không nhân đôi và **không** ghi đè `stock`/`price`/ảnh sản phẩm đã được Admin chỉnh sửa):

- **3 tài khoản mẫu** (mật khẩu chung: `PlantShop@123`):
  - **Admin:** `admin@plantshop.local` (`role: ADMIN`, `isEmailVerified: true`)
  - **Customer 1:** `customer1@plantshop.local` (`role: CUSTOMER`, `isEmailVerified: true`, `63` `greenPoints`, có sẵn **3 đơn `DELIVERED/PAID` COD** để test Review `US-13`, Green Points `US-14` và Care Plans Phase 4)
  - **Customer 2:** `customer2@plantshop.local` (`role: CUSTOMER`, `isEmailVerified: false`, `0` `greenPoints` — dùng test luồng Email Verification `US-09` qua Mailpit `http://localhost:8025`)
- **5 danh mục**, **40 sản phẩm** (`30 PLANT` bao gồm cây `Trúc bách hợp` có `stock = 0` để test Wishlist & Back-in-Stock Notification `US-11`, `4 POT`, `3 SOIL_FERTILIZER`, `3 MEDICINE`) và **130 ảnh mẫu** trong `src/database/seeds/assets/` (tự copy vào `${UPLOAD_DIR}/products/`).

### 6.6. Hướng dẫn test thanh toán VNPay bằng CLI `vnpay:mock-ipn`

Vì VNPay Sandbox không thể gọi trực tiếp IPN webhook về `localhost` và dự án **không mở endpoint mock IPN trong API** (`ADR-009`), hãy dùng CLI [`scripts/vnpay-mock-ipn.ts`](./scripts/vnpay-mock-ipn.ts) để đọc đơn hàng từ PostgreSQL, ký **HMAC-SHA512 thật** và gọi `GET /api/v1/payments/vnpay-ipn`:

1. Đảm bảo API và PostgreSQL đang chạy, và file `.env` có đủ `DATABASE_URL`, `VNP_TMN_CODE`, `VNP_HASH_SECRET` (khớp với API đang chạy).
2. Đăng nhập bằng tài khoản khách hàng (ví dụ `customer1@plantshop.local` / `PlantShop@123`) qua `POST /api/v1/auth/login` để lấy `accessToken`.
3. Tạo một đơn hàng VNPay qua `POST /api/v1/orders` với `"paymentMethod": "VNPAY"` → sao chép `data.id` (UUID đơn hàng). Response cũng trả về `paymentUrl` (chỉ trả 1 lần duy nhất).
4. Chạy CLI giả lập VNPay IPN:

```bash
# Giả lập thanh toán thành công (mode mặc định là success)
npm run vnpay:mock-ipn -- <orderId> success

# Hoặc giả lập thanh toán thất bại / khách hủy trên cổng VNPay
npm run vnpay:mock-ipn -- <orderId> fail
```

- **Kết quả mong đợi (lần gọi đầu):** `HTTP 200 {"RspCode":"00","Message":"Confirm Success"}` (đơn chuyển sang `PENDING / PAID` nếu `success` — sau đó Admin duyệt sang `CONFIRMED / PAID` qua `PATCH /api/v1/admin/orders/:id/status`; hoặc `CANCELLED / FAILED` + hoàn kho/điểm nếu `fail`).
- **Kiểm tra idempotency (gọi lặp lại cùng `<orderId>`):** `HTTP 200 {"RspCode":"02","Message":"Order Already Confirmed"}` (không cập nhật lại DB).
- Nếu API chạy ở địa chỉ/cổng khác `http://localhost:${PORT:-3000}`, truyền thêm biến môi trường `API_BASE_URL` (ví dụ `API_BASE_URL=http://localhost:4000 npm run vnpay:mock-ipn -- <orderId> success`).

### 6.7. Chạy Giao diện Web (`frontend/`) Local (Cổng `5173`)

Giao diện React (`frontend/`) được quản lý trong repository và chạy local trên cổng `5173` (không đóng container Docker trong Phase 4; gọi API mặc định tới `http://localhost:3000/api/v1` và hiển thị MCP URL `http://localhost:3001/mcp`):

```bash
npm --prefix frontend ci
npm --prefix frontend run dev
```

Sau khi chạy, truy cập `http://localhost:5173` và trải nghiệm các màn hình Phase 4 (sau khi đăng nhập tài khoản `CUSTOMER`):

- **Agent Hub (`/agent-hub`):** Tạo/thu hồi PAT (`ps_pat_...`), chọn scopes (`read`/`plan`/`order`), cấu hình địa chỉ giao hàng cố định & hạn mức đơn COD (`maxOrdersPerDay`, `maxOrderSubtotal`, `allowUsePoints`), copy Quick Connect JSON cho Cursor/VS Code/Antigravity/MCP Inspector và xem **Nhật ký Agent** (`GET /api/v1/agent-tokens/audit-logs`).
- **Shopping Plans (`/plans`, `/agent/checkout/:planId`):** Xem kế hoạch mua sắm do Agent lập (kèm `rationale`, `warnings`, báo giá live), lưu trữ kế hoạch hoặc bấm **"Nạp vào giỏ"** để nạp sản phẩm vào `CartContext` kèm `shoppingPlanId` rồi chuyển sang `CheckoutPage` đặt đơn COD/VNPay.
- **Care Plans (`/care-plans`):** Theo dõi tab **"Cần tưới hôm nay"** (`GET /care-plans/due`, tính theo `GMT+7`), check-in chăm sóc 1 chạm (`WATER` / `FERTILIZE` / `PRUNE` / `MIST` / `NOTE`), thêm cây từ đơn `DELIVERED` hoặc catalog, sửa/xóa kế hoạch và xem lịch sử chăm sóc.

### 6.8. Thiết lập PostgreSQL cho E2E Test (`plantshop_test` & `.env.test.local`)

Các bài test E2E chạy `TRUNCATE` toàn bộ `16` bảng sau mỗi test case trên PostgreSQL thật, nên cần cô lập hoàn toàn khỏi database `plantshop` dùng cho dev/seed. Khi `NODE_ENV=test`, [`src/app.module.ts`](./src/app.module.ts) và [`test/utils/e2e-test-app.helper.ts`](./test/utils/e2e-test-app.helper.ts) nạp biến theo thứ tự ưu tiên: **Biến môi trường shell > `.env.test.local` > `.env`**.

1. **Khởi động PostgreSQL và tạo database `plantshop_test` trong container Docker:**

```bash
docker compose up -d postgres
docker compose exec postgres psql -U plantshop -d postgres -c "CREATE DATABASE plantshop_test;"
```

2. **Tạo file `.env.test.local` tại thư mục gốc** (đã có trong `.gitignore`, chỉ cần ghi đè các biến muốn tách khỏi `.env`):

```env
DATABASE_URL=postgresql://plantshop:plantshop@localhost:5432/plantshop_test
UPLOAD_DIR=./tmp-e2e-uploads
```

3. **Build và chạy migration lên đúng database `plantshop_test`:**

- **Bash / macOS / Linux:**

```bash
npm run build
DATABASE_URL=postgresql://plantshop:plantshop@localhost:5432/plantshop_test npm run migration:run
```

- **Windows PowerShell:**

```powershell
npm.cmd run build
$env:DATABASE_URL="postgresql://plantshop:plantshop@localhost:5432/plantshop_test"
npm.cmd run migration:run
Remove-Item Env:DATABASE_URL
```

4. **Chạy bộ E2E tests trên PostgreSQL thật:**

```bash
npm run test:e2e
```

### 6.9. Lệnh kiểm thử & Chất lượng mã nguồn

```bash
# 1. Backend API (plantshop-api)
npm run format:check
npm run lint
npm run build

# Unit Tests & Coverage (38 suites, 1404 tests; ngưỡng >= 70% lines và statements)
npm test
npm run test:cov

# Integration / E2E Tests trên PostgreSQL thật (6 suites, 57 tests: IT-01..IT-07, auth/upload security, P1–P4 acceptance)
# Yêu cầu đã setup plantshop_test & .env.test.local ở mục 6.8
npm run test:e2e

# 2. Standalone MCP Server (mcp-server/)
npm --prefix mcp-server run format:check
npm --prefix mcp-server run lint
npm --prefix mcp-server run build
npm --prefix mcp-server run test:cov   # Unit Tests (12 suites, 106 tests; ngưỡng >= 70% lines & statements)
npm --prefix mcp-server run test:int   # MCP Integration Test IT-08 (1 suite, 4 tests; yêu cầu API & Postgres thật)

# 3. Giao diện Web (frontend/)
npm --prefix frontend run lint
npm --prefix frontend run build
```

_(Trên Windows PowerShell nếu bị chặn execution policy, thay `npm` bằng `npm.cmd`.)_
