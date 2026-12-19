---
name: implement-test-suite
description: >-
  Use this skill when the user asks to write, complete, or expand unit tests
  (src/**/*.spec.ts) or integration/e2e tests (test/*.e2e-spec.ts) in the
  PlantShop API repository according to docs/planning/test-plan.md and task
  specifications (for an explicit task T-xxx, module, file, or the "Task tiếp
  theo" on the progress.md dashboard). Writes tests strictly in test files
  without modifying production code, runs only targeted verification
  (prettier/eslint/jest on touched test files, skipping build and full coverage),
  and NEVER executes e2e tests or Docker/PostgreSQL commands.
---

# Implement Test Suite (PlantShop API)

Skill triển khai bộ test bám sát `docs/planning/test-plan.md`, `docs/planning/task.md` và bộ tài liệu nghiệp vụ/kiến trúc. Chạy một mạch từ đọc tài liệu -> thiết kế ma trận test case -> viết/hoàn thiện file test -> kiểm chứng nhanh trên đúng file test vừa sửa (`prettier`, `eslint`, targeted `jest`; cổng full `test:cov` chạy 1 lần chốt ở `validate-current-task`).

> **Nguồn chuẩn (theo `AGENTS.md`):**
> `PRD.md` > `requirements/*.md` > `architecture/*.md` > `planning/*.md` > mã nguồn hiện tại.
> Khi test bám sát đặc tả bị fail do bug trong `src/`, **lỗi thuộc về code, không làm yếu test**.
>
> **Nguyên tắc nạp reference:** Chỉ mở file trong `references/` khi bước tương ứng được kích hoạt.

> **Cấm tuyệt đối (Hard Prohibitions):**
> - **KHÔNG tự chạy** `npm run test:e2e`, `npm run test:int`, `docker`, `docker compose`, `migration:run`, `seed`, hay bất kỳ lệnh nào cần PostgreSQL / Docker đang chạy.
> - **KHÔNG sửa** code nghiệp vụ trong `src/` (chỉ tạo/sửa `src/**/*.spec.ts` và `test/**/*.ts`).
> - **KHÔNG sửa** `package.json` / `package-lock.json` (đặc biệt **cấm** loại file khỏi `collectCoverageFrom`), `progress.md`, `docs/planning/task.md`.
> - **KHÔNG chạy** `git add` hoặc `git commit` tự động (tuân thủ `.agents/rules/git-convention.md`).

---

## Quy trình thực hiện 6 bước

### Bước 1 — Xác định phạm vi mục tiêu & Kiểm tra sẵn sàng (Pre-flight)

1. **Xác định mục tiêu (linh hoạt):**
   - Nếu người dùng chỉ định rõ: dùng mã task (`T-108`, `T-117`, `T-118`...), tên module (`categories`, `orders`...), hoặc đường dẫn file (`src/modules/...`).
   - Nếu cần xem `Task tiếp theo (Next Unblocked)` hoặc lưu ý phiên gần nhất từ `progress.md`: **bắt buộc chỉ đọc `StartLine: 1, EndLine: 65`** — **tuyệt đối không đọc toàn bộ `progress.md`** (nếu mục tiêu chỉ là 1 file/module lẻ không cần ngữ cảnh phiên thì có thể bỏ qua luôn `progress.md`).
2. Nếu mục tiêu gắn với task, đọc dòng tương ứng trong `docs/planning/task.md` để lấy `Refs`, `Depends on`, `Acceptance Criteria` (nếu mục tiêu chỉ là file/module lẻ không gắn task cụ thể thì bỏ qua bước đọc `task.md`).
3. **Kiểm tra code nguồn đã sẵn sàng test chưa:**
   - Xác nhận các file production trong phạm vi mục tiêu đã tồn tại.
   - Quét nhanh dấu vết code chưa điền xong trong các file production mục tiêu (`TODO(T-xxx)`, `throw new Error('Not implemented')`).
   - **Nếu code production còn thiếu hoặc còn `Not implemented` / `TODO` chưa điền:** dừng lại, liệt kê rõ các vị trí `file:line` còn dở để người dùng hoàn thiện trước (không viết test chống đối lên hàm chưa implement).

### Bước 2 — Progressive Context Discovery (Code-for-Scope, Spec-for-Oracle)

Đọc [references/context-discovery.md](./references/context-discovery.md) và thực hiện đúng quy trình truy xuất có điều kiện:

1. **Inspect Code trước (Code-for-Scope):** Đọc các file production trong phạm vi mục tiêu và file `*.spec.ts` / `test/*.e2e-spec.ts` hiện có (nếu có) để nắm chính xác class, method, nhánh rẽ, `ERROR_CODES` và dependency.
2. **Truy xuất Spec theo cấp độ mục tiêu (Spec-for-Oracle):** Dùng `git grep -n` / `Select-String` + `read_file(StartLine, EndLine)` để chỉ mở đúng section liên quan trong `docs/planning/test-plan.md` và `FR`/`BR`/`NFR`/`API`/`Data Model` khớp với cấp độ mục tiêu (file lẻ / Pure Service / Module-Task / E2E). **Không** đọc toàn bộ các file `docs/` theo mặc định; bỏ qua `docs/DRAFT.md`, chỉ mở `docs/PRD.md` khi phân xử xung đột.
3. **Implicit Dependency Triggers & Context Sufficiency Check:** Kiểm tra các phụ thuộc ngầm (error codes, `@TransformBoolean`, `select: false`, PG `23505`/`23503`, `affected === 0`, resource isolation `404`, events/cron) và xác nhận đủ kỳ vọng chuẩn trước khi sang Bước 3.

### Bước 3 — Thiết kế ma trận Test Case (nội bộ, không tạo file plan)

Đọc [references/test-plan-matrix.md](./references/test-plan-matrix.md) để bảo đảm bao phủ toàn diện theo `test-plan.md`:
1. **Phân loại test cần viết:**
   - **Unit Tests (`src/**/*.spec.ts`):** Chạy độc lập bằng Jest, không cần DB/Docker.
   - **Integration/E2E Tests (`test/*.e2e-spec.ts`):** Chỉ viết khi task/yêu cầu có phạm vi integration/e2e (vd `T-118`, `T-209`, `T-304`, `IT-01`..`IT-04`, hoặc người dùng yêu cầu rõ).
2. **Ma trận trường hợp bắt buộc bao phủ:**
   - **Happy path** khớp từng gạch đầu dòng `Acceptance Criteria` và `FR`.
   - **Mọi nhánh lỗi & `ERROR_CODES`** theo `BR` / `api-specification.md` (kiểm tra cả `HttpStatus`, `errorCode`, và `details` nếu spec yêu cầu).
   - **Biên & edge cases** (min/max, rỗng, trùng lặp, ký tự tiếng Việt / `đ`/`Đ`, escape `%`/`_`, giá trị `null`/`undefined`, `affected === 0`, rollback khi lỗi giữa transaction).
   - **Table-driven (`it.each`)** cho 3 Pure Services (`PlantMatchScoringService`, `OrderPricingService`, `OrderStateTransitionGuard`), guards, decorators và utils (`vietnamese-text`, `crypto`, `@TransformBoolean`).
   - **Entity & DTO & Controller metadata:** kiểm tra `select: false` / cột quan trọng qua `getMetadataArgsStorage()`, kiểm tra DTO validation/transform qua `plainToInstance` + `validateSync`, kiểm tra `@Public()` / `@Roles(...)` / `ThrottlerGuard` / delegation của Controller.
   - **Ngưỡng bao phủ mục tiêu:** Toàn repo `lines >= 70%` & `statements >= 70%`; riêng module/file mục tiêu nhắm **`>= 85%` lines/statements** (**`100%` nhánh** cho 3 Pure Services & utils).

### Bước 4 — Triển khai file Test (chỉ chạm file test)

Đọc [references/test-patterns.md](./references/test-patterns.md) trước khi viết để tuân thủ đúng chuẩn TypeScript, ESLint và mock của repo.

1. Nếu file `*.spec.ts` đã tồn tại (vd được tạo sẵn bởi `scaffold-next-task`):
   - Thay thế toàn bộ `it.todo(...)` thuộc phạm vi bằng test case hoàn chỉnh.
   - **Giữ nguyên** các test hợp lệ đã viết sẵn đang pass; mở rộng thêm các case còn thiếu.
2. Không để lại `it.todo`, `it.skip`, `describe.skip`, `fit`, `fdescribe` trong phạm vi mục tiêu.
3. Không dùng `any` (`@typescript-eslint/no-explicit-any: error`), dùng helper typed mock (`as unknown as Repository<T>`) và `expectAppError(...)` để khẳng định `AppException`.
4. Với file `test/*.e2e-spec.ts` (khi phạm vi yêu cầu):
   - Viết đầy đủ kịch bản Supertest + `Promise.all` (concurrency `IT-01`..`IT-04`, security/contract tests) sạch sẽ, compile & lint được với `test/jest-e2e.json`.
   - Tuyệt đối không chạy file này ở Bước 5.

### Bước 5 — Kiểm chứng nhanh trên file test thay đổi (KHÔNG chạy `build`, full `test:cov`, E2E/Docker)

Vì skill này **không sửa file production trong `src/`** (và `tsconfig.build.json` đã loại trừ `**/*spec.ts` và `test/`), **bỏ qua `npm.cmd run build`** và chỉ chạy các lệnh liên quan tới file test vừa tạo/sửa (Windows PowerShell dùng `npx.cmd`):

1. **Format & Lint (chỉ trên các file test vừa tạo/sửa):**
   - `npx.cmd prettier --write <changed-test-files>`
   - `npx.cmd eslint <changed-test-files>` — Bắt buộc `0 errors, 0 warnings` (quét cả `*.spec.ts` và `test/*.e2e-spec.ts` vừa sửa).
2. **Type-check E2E (chỉ khi có tạo/sửa `test/**/*.ts`):**
   - `npx.cmd tsc --noEmit` (vẫn tuyệt đối KHÔNG chạy `test:e2e`).
3. **Unit Test nhắm mục tiêu (chỉ khi có tạo/sửa `src/**/*.spec.ts`):**
   - `npx.cmd jest <target-spec-files>` (KHÔNG kèm `--coverage` để tối ưu tốc độ; đo coverage toàn repo `>= 70%` thực hiện ở `validate-current-task`).
   - *(Bỏ qua nếu phiên này chỉ tạo/sửa `test/*.e2e-spec.ts`.)*
   - **Xử lý khi Unit Test fail:**
     - Nếu lỗi do setup/mock trong file test → tự sửa file test và chạy lại.
     - Nếu test viết đúng đặc tả (`PRD`/`FR`/`BR`/`test-plan.md`) nhưng fail vì **bug thật trong code production (`src/`)** → **KHÔNG sửa `src/` và KHÔNG làm yếu assertion của test**. Giữ nguyên test đúng đặc tả và ghi rõ lỗi `src/` (`file:line`, kỳ vọng theo docs vs thực tế) vào mục **Bug phát hiện trong `src/`** của báo cáo.

### Bước 6 — Xuất báo cáo tổng kết trong câu trả lời

Trình bày ngắn gọn, trung thực số liệu đã quan sát theo mẫu trong [references/test-patterns.md](./references/test-patterns.md) mục 7, bao gồm:
1. Phạm vi & danh sách file test đã tạo/cập nhật.
2. Tóm tắt các nhóm test case đã phủ (đối chiếu với `test-plan.md` & `Acceptance Criteria`).
3. Kết quả thực tế từ `prettier`, `eslint`, targeted `jest` (và `tsc --noEmit` nếu có E2E), ghi rõ `build` / full `test:cov` được bỏ qua để chạy chốt tại `validate-current-task`.
4. **Bug phát hiện trong `src/`** (nếu có test fail do lệch đặc tả).
5. **Lệnh chạy tay cho Integration/E2E Tests** (nếu có viết `test/*.e2e-spec.ts` — ghi rõ điều kiện cần PostgreSQL/Docker và lệnh `npm.cmd run test:e2e`, nhấn mạnh skill chưa tự chạy).
