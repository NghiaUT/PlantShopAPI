# Progressive Context Discovery (`implement-test-suite`)

> **Nguyên tắc cốt lõi — Code-for-Scope, Spec-for-Oracle:** Khác với lúc scaffold (chưa có code), khi viết test thì code production đã tồn tại. Đọc **code trước để khoanh đúng phạm vi** (class, method, nhánh rẽ, dependency), sau đó dùng `git grep -n` đọc **đúng section spec làm chuẩn kỳ vọng (test oracle)** — tuyệt đối không tin mù quáng vào code nếu code lệch đặc tả.

---

## 1. Quy tắc truy xuất chung

- **Không mở toàn bộ file `docs/` theo mặc định.** Dùng `git grep -n` (hoặc công cụ search nội bộ / PowerShell `Select-String`; chỉ dùng `rg` nếu máy có cài) rồi mở đúng khoảng dòng qua `read_file(StartLine, EndLine)`.
  ```powershell
  git grep -n -E "BR-008|FR-009|FR-010" -- docs/
  git grep -n -C 5 "vietnamese-text" -- docs/planning/test-plan.md
  ```
- **Loại trừ mặc định:**
  - Bỏ qua hoàn toàn `docs/DRAFT.md`.
  - Chỉ mở `docs/PRD.md` khi phát hiện xung đột giữa các tài liệu cần phân xử theo thứ tự ưu tiên của `AGENTS.md`.
- **Không đọc lặp** nội dung đã có trong context.

---

## 2. Bước 2.1 — Inspect Code trước (Code-for-Scope)

Trước khi mở tài liệu `docs/`, đọc đúng các file thuộc phạm vi mục tiêu:
1. Các file production cần test (entity, DTO, service, pure service, controller, job, util).
2. File `*.spec.ts` / `test/*.e2e-spec.ts` hiện có (nếu có) để biết các `it.todo(...)` cần điền và test đang pass cần giữ nguyên.
3. Từ code vừa đọc, lập **Context Map nội bộ** (không ghi file vào repo):
   - Danh sách method public, nhánh `if`/`switch`, `AppException` / `ERROR_CODES`, transaction/lock/event, decorators (`@Public`, `@Roles`, `@TransformBoolean`, `ThrottlerGuard`).
   - Cấp độ mục tiêu: **File lẻ** / **Pure Service** / **Module-Task có API** / **Integration-E2E**.

---

## 3. Bước 2.2 — Truy xuất Spec theo Cấp độ Mục tiêu (Spec-for-Oracle)

Chỉ đọc đúng nguồn docs khớp với cấp độ mục tiêu để lấy **kỳ vọng chuẩn**:

| Cấp độ mục tiêu | Nguồn Docs cần truy xuất có điều kiện | Bỏ qua mặc định |
| :--- | :--- | :--- |
| **1. File util / decorator / pipe / guard lẻ** (vd `vietnamese-text.util.ts`) | `test-plan.md` (mục 2.4) + section `BR`/`NFR` nhắc tới util đó | `data-model.md`, `api-specification.md`, `implementation-plan.md`, `architecture.md` |
| **2. Pure Domain Service** (`T-112`, `T-113`) | `test-plan.md` (mục 2.1–2.3) + section `BR` công thức / State Machine + `src/common/constants/error-codes.ts` | `data-model.md`, `api-specification.md`, `src/app.module.ts` |
| **3. Module / Task có API** (`T-108`..`T-303`) | `test-plan.md` (mục liên quan) + `FR`/`BR`/`NFR` theo `Refs` + `error-codes.ts` + section route trong `api-specification.md` + `data-model.md` (chỉ khi test metadata entity/cột) | Các section ngoài module mục tiêu, `DRAFT.md`, `PRD.md` |
| **4. Task Integration / E2E** (`T-118`, `T-209`, `T-304`, `IT-01`..`IT-04`) | `test-plan.md` (mục 3 & 4) + `api-specification.md` (contract endpoint) + `test/jest-e2e.json` + `src/main.ts` (global pipes/filters/interceptors) | Đọc trọn `src/` ngoài các endpoint tham gia kịch bản E2E |

---

## 4. Implicit Dependency Triggers (Chống bỏ sót test case quan trọng)

Khi thấy dấu hiệu sau trong code hoặc `Acceptance Criteria`, **bắt buộc** tra thêm nguồn tương ứng để không bỏ sót test case:

| Dấu hiệu | Nguồn & Test case bắt buộc đối chiếu |
| :--- | :--- |
| Có `AppException` / lỗi nghiệp vụ | `src/common/constants/error-codes.ts` + mục 8 `business-rules.md` (kiểm tra đủ `HttpStatus`, `errorCode`, `details`) |
| Có query boolean trong DTO | `@TransformBoolean()` — test `'true'`, `'false'`, giá trị sai định dạng -> `validateSync` fail |
| Có cột nhạy cảm (`passwordHash`, `emailVerifyTokenHash`) hoặc cột `unique`/enum | `data-model.md` — test metadata `select: false`, `unique`, `length` qua `getMetadataArgsStorage()` |
| Có `DataSource.transaction` / `UPDATE ... RETURNING` / `affected` | `architecture.md` (mục Concurrency) — test cả nhánh `affected === 1`, `affected === 0`, và rollback khi lỗi giữa chừng |
| Có `QueryFailedError` (`23505`, `23503`) | Test mapping lỗi PG sang `AppException` (`409`) và rethrow lỗi DB khác |
| Truy cập tài nguyên thuộc user (`order`, `orderItem`, `notification`) | Test truy cập chéo user phải trả `404` (không phải `403`) |
| Có event `product.restocked` hoặc Cron job | `architecture.md` (Events/Cron) — test phát event sau commit (`0 -> >0`), không phát khi hủy đơn, listener/cron `try-catch` fail-safe |

---

## 5. Progressive Expansion & Context Sufficiency Check

Chỉ mở rộng sang section/file khác khi:
- Một nhánh logic trong code không rõ quy tắc kỳ vọng nếu chỉ đọc code (phải đối chiếu `BR`/`FR` để tránh viết test khớp bug).
- Section vừa đọc dẫn chiếu sang `BR`/`NFR`/`ADR` khác.
- Phát hiện code đang lệch đặc tả (cần kiểm chứng chắc chắn nguồn chuẩn trước khi giữ nguyên test fail và báo bug `src/`).

**Cổng kiểm tra trước Bước 3 (Context Sufficiency Check):**
- [ ] Đã nắm toàn bộ method, nhánh lỗi và dependency cần mock của file production mục tiêu.
- [ ] Đã đối chiếu kỳ vọng chuẩn (oracle) với `test-plan.md` và `FR`/`BR`/`API` liên quan.
- [ ] Đã biết rõ phạm vi là Unit Test hay có kèm Integration/E2E (`test/*.e2e-spec.ts` — chỉ viết, không chạy).
- [ ] Đã ghi nhận danh sách ngắn các section docs & file code đã tra cứu để đưa vào báo cáo Bước 6.
