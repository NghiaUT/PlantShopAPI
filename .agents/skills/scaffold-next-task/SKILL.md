---
name: scaffold-next-task
description: >-
  Use this skill when the user asks to plan and scaffold the next unblocked task
  (from progress.md and docs/planning/task.md) or a specific T-xxx task in the
  PlantShop API repository, generating compilable NestJS folder/file skeletons,
  guided // TODO(T-xxx) blocks, and it.todo() unit test stubs for the developer
  to implement manually.
---

# Scaffold Next Task (PlantShop API)

Skill điều phối lập kế hoạch và **scaffold một mạch** bộ khung thư mục/file có thể compile & lint được, kèm `// TODO(T-xxx)` dẫn chiếu chính xác tới `FR`/`BR`/`NFR`/`ADR` và `ERROR_CODES` để lập trình viên tự điền logic.

> **Nguyên tắc nguồn chuẩn (theo `AGENTS.md`):**
> `PRD.md` > `requirements/*.md` > `architecture/*.md` > `planning/*.md` > mã nguồn hiện tại.
>
> **Nguyên tắc nạp reference:** Chỉ mở file trong `references/` khi bước tương ứng được kích hoạt.

---

## Quy trình thực hiện 6 bước

### Bước 1 — Xác định & Kiểm tra Task mục tiêu (Pre-flight)

1. **Bắt buộc chỉ đọc phần đầu `progress.md` với `StartLine: 1, EndLine: 65`** (Live Status Dashboard + 1–2 Session Log mới nhất để nắm lưu ý/blocker) — **tuyệt đối không đọc toàn bộ `progress.md`** dù người dùng có chỉ định mã task hay không.
   - Nếu người dùng chỉ định rõ mã task (ví dụ `T-109`), lấy mã task đó làm mục tiêu.
   - Nếu không chỉ định, lấy task tại dòng `Task tiếp theo (Next Unblocked)` trong Dashboard.
2. Đọc `docs/planning/task.md`, tìm đúng dòng của task mục tiêu để lấy: `Trạng thái`, `Depends on`, `Refs` và `Acceptance Criteria`.
3. **Điều kiện dừng bắt buộc (Hard Stop):** Nếu gặp một trong các trường hợp sau, **dừng lại hỏi người dùng ngay**, tuyệt đối không tự suy đoán:
   - Có ít nhất 1 task trong `Depends on` chưa đánh dấu `[x]`.
   - Task mục tiêu đã được đánh dấu `[x]`.
   - Phát hiện xung đột giữa các tài liệu ảnh hưởng đến logic nghiệp vụ hoặc hợp đồng API.

### Bước 2 — Progressive Context Discovery

Đọc [references/context-discovery.md](./references/context-discovery.md) và thực hiện đúng quy trình truy xuất có điều kiện:

1. **Build Context Map** nội bộ từ dữ liệu Bước 1 (không ghi file vào repo).
2. **Discover Relevant Sections:** Dùng `git grep -n` (hoặc công cụ search nội bộ / `Select-String`; chỉ dùng `rg` nếu máy có cài) + `read_file` theo `StartLine`/`EndLine` để chỉ mở đúng section liên quan. **Không** đọc toàn bộ 9 file trong `docs/` theo mặc định; bỏ qua `docs/DRAFT.md`, chỉ mở `docs/PRD.md` khi cần phân xử xung đột.
3. **Conditional Documentation Loading & Implicit Dependency Triggers:** Truy xuất có điều kiện theo `Refs` kết hợp bảng dependency ngầm (`src/common/constants/error-codes.ts`, `src/common/enums/database.enums.ts`, concurrency/events khi đụng kho/đơn/review/restock, interface của module `Depends on`).
4. **Targeted Source Code Inspection:** Chỉ đọc phần liên quan trong `package.json`, `src/app.module.ts` (khi cần wiring), các file cần dùng trong `src/common/`, và module mục tiêu.
5. **Progressive Expansion & Context Sufficiency Check:** Chỉ mở rộng thêm khi thiếu thông tin cụ thể; xác nhận đủ context nghiệp vụ/API/data/architecture/test trước khi sang Bước 3 (nếu thiếu hoặc xung đột → dừng hỏi người dùng).

### Bước 3 — Lập kế hoạch triển khai (không ghi file plan vào repo)

Đọc [references/plan-and-todo-guide.md](./references/plan-and-todo-guide.md) để áp dụng đúng quy tắc lập kế hoạch và phân loại task.

1. Đối chiếu package cần dùng theo `Refs`/`ADR` với `package.json`: nếu thiếu thư viện ngoài, **chỉ ghi rõ lệnh `npm install ...` vào kế hoạch** — không tự chạy `npm install` hay sửa `package.json`/`package-lock.json`.
2. Loại bỏ hoàn toàn mọi ý tưởng/endpoint thuộc **Out-of-Scope V1**.
3. Lên danh sách cây thư mục/file sẽ tạo mới, file sẽ nối wiring tối thiểu và luồng thực thi theo từng lớp (`Entity` → `DTO` → `Pure Service / Helper` → `Service` → `Controller` → `Module` → `Spec`).

### Bước 4 — Scaffold một mạch (Compilable Skeleton + Guided `// TODO(T-xxx)`)

Đọc [references/scaffold-templates.md](./references/scaffold-templates.md) trước khi viết file để đảm bảo code skeleton tuân thủ `tsconfig.json` và `eslint.config.mjs`.

1. **Compilable Skeleton + Guided TODOs:**
   - Tạo thư mục/file theo `kebab-case` và cấu trúc `src/` trong `docs/architecture/architecture.md`.
   - Khai báo đầy đủ khung `Module`, `Controller`, `Service`, `Entity`, `DTO`, `Job`, `Pure Service` với class/method signature, explicit return type, route/auth/Swagger decorators, `AppParseUUIDPipe`, cột TypeORM (`uuid`, `timestamptz`, `BigintTransformer`, `select: false` nếu nhạy cảm) và `@TransformBoolean()` cho query boolean (cấm `@Type(() => Boolean)`).
   - Bên trong thân method chưa cài đặt: viết các bước `// TODO(T-xxx): ...` đánh số thứ tự, dẫn chiếu rõ `FR`/`BR`/`NFR`/`ADR`, `ERROR_CODES.*`, HTTP status code và ranh giới concurrency/transaction, kết thúc bằng `throw new Error('Not implemented');`.
   - Tuân thủ ESLint/TypeScript cho stub: tham số chưa dùng đặt tiền tố `_`, **không** đặt `async` trên stub chỉ `throw`, cấm `any`, comment out import của package chưa cài kèm `// TODO(T-xxx)`.
2. **File đã tồn tại & Mở rộng sâu module cũ (`T-206`, `T-301`, `T-302`, `T-303`...):**
   - **Module mới:** import và đăng ký vào `src/app.module.ts` (wiring tối thiểu).
   - **Mở rộng thân method đang chạy:** giữ nguyên 100% các nhánh nghiệp vụ đang pass, chỉ chèn inline `// TODO(T-xxx)` đúng điểm móc (hook); với nhánh mới tách biệt hoặc luồng riêng (vd `confirmRefund`, `VNPAY`, `loginWithGoogle`), tách thêm method/helper stub riêng với `throw new Error('Not implemented')`.
   - **Constructor & `*.spec.ts` harness:** nếu dependency mới đã cài sẵn hoặc là service/repo nội bộ (`ConfigService`, `VnpayService`, `@InjectRepository(...)`), inject thẳng vào constructor + khai báo trong `*.module.ts` + cập nhật tối thiểu harness (`createServiceHarness()`) trong `*.spec.ts` hiện có bằng mock mặc định để `npm.cmd test` pass ngay. Nếu là package chưa cài (`google-auth-library`, `nodemailer`), giữ quy tắc comment out kèm `// TODO(T-xxx)`.
   - **DTO & nhánh chặn tạm P1/P2:** cập nhật thẳng DTO mới và gỡ/thay thế nhánh chặn tạm P1/P2 bị task hiện tại mở khóa (vd `VNPAY`, `usedPoints`); **chỉ** chuyển sang `it.todo(...)` các unit test cũ đang assert trực tiếp nhánh chặn tạm đó (tuyệt đối không đụng hay làm yếu test của luồng nghiệp vụ đang chạy như COD, trừ kho, auth), và liệt kê minh bạch toàn bộ trong báo cáo Bước 6.
3. **Unit test (`*.spec.ts`):** Tạo mới hoặc bổ sung block `describe(...)` với các `it.todo('...')` bám sát `Acceptance Criteria`, `BR` và `docs/planning/test-plan.md`.

> **Cấm tuyệt đối (Hard Prohibitions):**
> - Không đánh dấu `[x]` trong `docs/planning/task.md` và không sửa `progress.md`.
> - Không lưu file plan tạm (`.md`) vào repository.
> - Không sửa `package.json` / `package-lock.json`.
> - Không chạy `git add` / `git commit` tự động (tuân thủ `.agents/rules/git-convention.md`).

### Bước 5 — Kiểm chứng khung scaffold (Verify — Nhắm theo file thay đổi)

Chỉ chạy các lệnh liên quan tới tập file vừa tạo/sửa ở Bước 4 (trên Windows PowerShell dùng `npm.cmd` / `npx.cmd` nếu bị chặn ExecutionPolicy):

1. **Format & Lint (chỉ khi có tạo/sửa file `.ts`):**
   - `npx.cmd prettier --write <changed-ts-files>`
   - `npx.cmd eslint <changed-ts-files>` — Bắt buộc `0 errors, 0 warnings`.
   - *(Bỏ qua nếu task chỉ tạo/sửa `docs/`, `*.md`, `docker-compose.yml`, `.env.example`.)*
2. **Build (chỉ khi có tạo/sửa file non-spec trong `src/` hoặc `tsconfig*.json`):**
   - `npm.cmd run build` — Bắt buộc exit code `0`.
   - *(Bỏ qua nếu chỉ sửa `*.spec.ts`, `test/`, `scripts/`, `docs/` vì `tsconfig.build.json` loại trừ `**/*spec.ts`, `test`, `scripts`.)*
3. **Unit Test (chỉ khi có tạo/sửa file trong `src/`):**
   - `npx.cmd jest --findRelatedTests <changed-src-and-spec-files> --passWithNoTests` — Bắt buộc `0 failed` (test mới hiển thị dạng `todo`).
   - *(Bỏ qua nếu chỉ sửa `test/`, `scripts/`, `docs/`, hoặc migration chưa có spec.)*

> **Lưu ý:** Không chạy `npm run test:cov` hay full test suite ở bước scaffold (cổng coverage toàn repo chạy 1 lần chốt ở `validate-current-task`). Ghi rõ trong báo cáo Bước 6 lệnh nào chạy targeted trên file nào và lệnh nào được bỏ qua.

### Bước 6 — Xuất Kế hoạch & Báo cáo bàn giao trong câu trả lời

Xuất kết quả trực tiếp theo mẫu mục 4 của [references/plan-and-todo-guide.md](./references/plan-and-todo-guide.md), gồm: tóm tắt task & AC, 2–3 dòng **Context đã tra cứu** (các section/file thực sự đã đọc để đối chiếu), lệnh `npm install` nếu có, kế hoạch triển khai, danh sách file & bản đồ TODO, kết quả kiểm chứng và checklist hoàn thiện sau khi điền xong code.
