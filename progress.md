# Project Progress — PlantShop API

> **Mục đích:** Lưu giữ trạng thái triển khai sống (Live Status) và nhật ký xuyên suốt các phiên làm việc. Mọi AI Agent và lập trình viên **bắt buộc đọc file này đầu tiên** trước khi bắt đầu một task mới và **cập nhật ngay sau khi hoàn thành task**.
> **Tham chiếu:** [docs/planning/task.md](./docs/planning/task.md) | [docs/planning/implementation-plan.md](./docs/planning/implementation-plan.md) | [AGENTS.md](./AGENTS.md)

---

## 1. Live Status Dashboard

| Hạng mục | Trạng thái hiện tại |
| :--- | :--- |
| **Phase hiện tại** | Chuẩn bị bước vào **Phase 1 — Core MVP (Stage 1.1)** |
| **Milestone mục tiêu** | **M1 (17/12/2026)** |
| **Tiến độ Docs & Planning** | `100%` (Hoàn tất `docs/requirements/`, `docs/architecture/`, `docs/planning/`, `README.md`, `progress.md`, `AGENTS.md`) |
| **Tiến độ Implementation Tasks** | `0 / 33` (`T-101`..`T-306`) |
| **Task tiếp theo (Next Unblocked)** | **`T-101`** — Khởi tạo NestJS project, TypeScript, ESLint/Prettier, `.env.example` & `env.validation.ts` |
| **Blockers / Open Decisions** | Không có |
| **Cập nhật lần cuối** | `2026-12-04` |

---

## 2. Session Log (Mới nhất lên trên)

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
