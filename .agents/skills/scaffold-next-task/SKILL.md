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

Skill này giúp AI Agent đọc ngữ cảnh từ `progress.md`, `docs/planning/task.md` và bộ tài liệu kiến trúc/nghiệp vụ để **lập kế hoạch triển khai** và **scaffold một mạch** bộ khung thư mục/file có thể compile & lint được, kèm các `// TODO(T-xxx)` dẫn chiếu chính xác tới `FR`/`BR`/`NFR`/`ADR` và `ERROR_CODES` cho lập trình viên tự điền logic.

> **Nguyên tắc nguồn chuẩn (theo `AGENTS.md`):**
> `PRD.md` > `requirements/*.md` > `architecture/*.md` > `planning/*.md` > mã nguồn hiện tại.

---

## Quy trình thực hiện 6 bước

### Bước 1 — Xác định & Kiểm tra Task mục tiêu (Pre-flight)

1. Đọc `progress.md` (mục **Live Status Dashboard** -> `Task tiếp theo (Next Unblocked)` và các lưu ý trong **Session Log** gần nhất).
   - Nếu người dùng chỉ định rõ mã task (ví dụ `T-109`), lấy mã task đó làm mục tiêu.
   - Nếu không chỉ định, lấy task tại dòng `Task tiếp theo (Next Unblocked)` trong `progress.md`.
2. Đọc `docs/planning/task.md`, tìm đúng dòng của task mục tiêu để lấy:
   - `Trạng thái` (`[ ]` hay `[x]`)
   - `Depends on`
   - `Refs` (`FR-xxx`, `BR-xxx`, `NFR-xxx`, `ADR-xxx`, `US-xx`, `DM-x`)
   - `Acceptance Criteria`
3. **Điều kiện dừng bắt buộc (Hard Stop):** Nếu gặp một trong các trường hợp sau, **dừng lại hỏi người dùng ngay**, tuyệt đối không tự suy đoán:
   - Có ít nhất 1 task trong `Depends on` chưa đánh dấu `[x]`.
   - Task mục tiêu đã được đánh dấu `[x]`.
   - Phát hiện xung đột giữa các tài liệu ảnh hưởng đến logic nghiệp vụ hoặc hợp đồng API.

### Bước 2 — Đọc đúng ngữ cảnh tài liệu & mã nguồn hiện có

Chỉ đọc các phần liên quan trực tiếp tới `Refs` và module của task mục tiêu trong:
- `docs/requirements/functional-requirements.md` (`FR-xxx`, phân quyền)
- `docs/requirements/business-rules.md` (`BR-xxx`, công thức, State Machine, Error Code Registry)
- `docs/requirements/non-functional-requirements.md` (`NFR-xxx`, bảo mật, concurrency)
- `docs/architecture/architecture.md` (cấu trúc `src/`, Pure Services, transaction/event/cron boundaries)
- `docs/architecture/data-model.md` (bảng, cột, enum, constraints, indexes)
- `docs/architecture/api-specification.md` (endpoint, HTTP status, DTO, Swagger, auth/roles)
- `docs/architecture/technical-decisions.md` (`ADR-001`..`ADR-014`)
- `docs/planning/implementation-plan.md` (ranh giới Phase & danh sách **Out-of-Scope V1**)
- `docs/planning/test-plan.md` (yêu cầu unit test & integration test `IT-01`..`IT-04`)

Đồng thời kiểm tra nhanh hiện trạng codebase:
- `package.json` (các thư viện đã cài và scripts hiện có).
- `src/app.module.ts`, `src/common/` (các enum, constants, decorators, pipes, utils có sẵn) và module mục tiêu nếu là task mở rộng module cũ.

### Bước 3 — Lập kế hoạch triển khai (không ghi file plan vào repo)

Đọc [references/plan-and-todo-guide.md](./references/plan-and-todo-guide.md) để áp dụng đúng quy tắc lập kế hoạch và phân loại task.

1. Đối chiếu các package cần dùng theo `Refs`/`ADR` với `package.json`:
   - Nếu thiếu thư viện ngoài (ví dụ `multer`, `@nestjs/event-emitter`, `google-auth-library`, `nodemailer`...), **chỉ ghi rõ lệnh `npm install ...` vào mục chuẩn bị trong kế hoạch** — **tuyệt đối không tự ý chạy `npm install` hoặc sửa `package.json` / `package-lock.json`**.
2. Kiểm tra phạm vi: loại bỏ hoàn toàn mọi ý tưởng/endpoint thuộc **Out-of-Scope V1**.
3. Lên danh sách cây thư mục/file sẽ tạo mới, file sẽ nối wiring tối thiểu, và luồng thực thi theo từng lớp (`Entity` -> `DTO` -> `Pure Service / Helper` -> `Service` -> `Controller` -> `Module` -> `Spec`).

### Bước 4 — Scaffold một mạch (Compilable Skeleton + Guided `// TODO(T-xxx)`)

Đọc [references/scaffold-templates.md](./references/scaffold-templates.md) trước khi viết file để đảm bảo code skeleton tuân thủ tuyệt đối `tsconfig.json` và `eslint.config.mjs`.

1. **Quy tắc chung:**
   - Tạo thư mục/file theo đúng `kebab-case` và cấu trúc `src/` trong `docs/architecture/architecture.md`.
   - Mức độ chi tiết: **Compilable Skeleton + Guided TODOs**:
     - Khai báo đầy đủ khung `Module`, `Controller`, `Service`, `Entity`, `DTO`, `Job`, `Pure Service` cần cho task.
     - Định nghĩa sẵn class/method signature, explicit return type, route decorators, `@Public()` / `@Roles(...)`, `ParseUUIDPipe`, Swagger decorators (`@ApiTags`, `@ApiBearerAuth`, `@ApiOperation`, `@ApiProperty` / `@ApiPropertyOptional`), cột TypeORM (`uuid`, `timestamptz`, `BigintTransformer`, `select: false` nếu nhạy cảm), và DTO decorators (dùng `@TransformBoolean()` cho query boolean, **tuyệt đối không** dùng `@Type(() => Boolean)`).
     - Bên trong thân các method chưa cài đặt: viết các bước `// TODO(T-xxx): ...` đánh số thứ tự, dẫn chiếu rõ `FR`/`BR`/`NFR`/`ADR`, `ERROR_CODES.*`, HTTP status code, và ranh giới concurrency/transaction (`FOR UPDATE`, `affected === 1`, post-commit event...), kết thúc bằng `throw new Error('Not implemented');`.
   - **Tuân thủ ESLint/TypeScript cho stub:**
     - Tham số chưa dùng trong stub phải đặt tiền tố `_` (ví dụ `_dto`, `_id`) để qua `@typescript-eslint/no-unused-vars`.
     - **Không** đặt `async` cho method stub chỉ `throw new Error('Not implemented');` (tránh lỗi `@typescript-eslint/require-await`; khi trả về `Promise<T>`, có thể giữ signature `method(...): Promise<T>` không có `async`, hoặc chỉ thêm `async` khi người dùng điền `await`).
     - Cấm dùng `any`.
     - Với thư viện chưa cài trong `package.json`: **comment out** dòng `import` và đoạn dùng thư viện đó kèm `// TODO(T-xxx): Cài <package> trước rồi mở comment` để build & lint vẫn xanh.
2. **Xử lý file đã tồn tại:**
   - Nếu là **module mới**: import và đăng ký module mới vào `src/app.module.ts` (wiring tối thiểu).
   - Nếu là **task mở rộng module cũ** (`T-111`, `T-115`, `T-203`, `T-206`, `T-301`, `T-302`, `T-303`...): chỉ chèn thêm route/method stub mới kèm `// TODO(T-xxx)`, **không** sửa đổi logic đang chạy hoặc làm hỏng unit test hiện có.
3. **Unit test (`*.spec.ts`):**
   - Tạo mới hoặc bổ sung block `describe(...)` với các `it.todo('...')` bám sát `Acceptance Criteria`, `BR` và `docs/planning/test-plan.md` để `npm test` vẫn pass xanh.

> **Cấm tuyệt đối (Hard Prohibitions):**
> - Không đánh dấu `[x]` trong `docs/planning/task.md`.
> - Không chỉnh sửa `progress.md`.
> - Không lưu file plan tạm (`.md`) vào trong repository.
> - Không sửa `package.json` hoặc `package-lock.json`.
> - Không chạy `git add` hoặc `git commit` tự động (tuân thủ `.agents/rules/git-convention.md`).

### Bước 5 — Kiểm chứng khung scaffold (Verify)

Chạy các lệnh kiểm chứng thực tế trên workspace (trên Windows PowerShell dùng `npm.cmd` nếu `npm` bị chặn ExecutionPolicy):

1. `npm.cmd run format` (chuẩn hóa Prettier cho file mới tạo/sửa; sau đó kiểm tra lại bằng `npm.cmd run format:check` nếu cần).
2. `npm.cmd run lint` — Bắt buộc `0 errors, 0 warnings`.
3. `npm.cmd run build` — Bắt buộc compile sạch (exit code `0`).
4. `npm.cmd test` — Bắt buộc pass xanh (0 failed; các test mới hiển thị dạng `todo`).

> **Lưu ý:** **Không** dùng `npm run test:cov` làm điều kiện pass/fail ở bước scaffold, vì các thân hàm `throw new Error('Not implemented')` sẽ tạm thời kéo giảm % coverage cho đến khi lập trình viên điền code và hoàn thiện test.

### Bước 6 — Xuất Kế hoạch & Báo cáo bàn giao trong câu trả lời

Trả lời trực tiếp cho người dùng theo đúng mẫu trong [references/plan-and-todo-guide.md](./references/plan-and-todo-guide.md), gồm:
1. Tóm tắt Task mục tiêu, `Refs`, `Depends on` và `Acceptance Criteria`.
2. Lệnh `npm install` cần chạy trước (nếu task có thư viện mới).
3. Kế hoạch triển khai chi tiết theo từng lớp và thứ tự code gợi ý.
4. Cây thư mục/file đã scaffold và bản đồ các `// TODO(T-xxx)` quan trọng.
5. Kết quả kiểm chứng thực tế (`format`, `lint`, `build`, `test`).
6. Checklist việc cần làm sau khi bạn điền xong code (`npm run test:cov`, cập nhật `docs/planning/task.md` & `progress.md`).
