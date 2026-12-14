# Progressive Context Discovery (`validate-current-task`)

> **Nguyên tắc cốt lõi:** Nạp lười theo từng góc quét (**Angle-Driven Lazy Loading**). Bước 2 chỉ dựng Context Map và khoanh phạm vi file code; sang Bước 4, **mỗi vòng quét mới mở đúng section docs của góc đó**. Nếu dừng sớm ở Critical thứ 5, tiết kiệm hoàn toàn context của các góc chưa quét.

---

## 1. Quy tắc truy xuất chung (Áp dụng cho mọi bước & mọi góc)

- **Không mở nguyên file `docs/` theo mặc định.** Dùng `git grep -n` (hoặc công cụ search nội bộ / PowerShell `Select-String`; chỉ dùng `rg` nếu môi trường có cài) rồi đọc đúng khoảng dòng qua `read_file(StartLine, EndLine)`.
  ```powershell
  git grep -n -E "FR-009|FR-010|BR-008" -- docs/
  git grep -n -C 5 "/categories" -- docs/architecture/api-specification.md
  ```
- **Loại trừ mặc định:**
  - Bỏ qua hoàn toàn `docs/DRAFT.md`.
  - Chỉ mở `docs/PRD.md` khi phát hiện mâu thuẫn giữa các tài liệu cần phân xử theo thứ tự ưu tiên của `AGENTS.md`.
- **Không đọc lặp:** Section nào đã nạp ở góc trước (vd `BR-008` đã đọc ở `AC`) thì tái sử dụng, không đọc lại ở góc sau.

---

## 2. Bước 2 — Build Context Map & Khoanh phạm vi Code (Chưa nạp full docs)

Từ Bước 1 (`progress.md` phần đầu + dòng task trong `docs/planning/task.md`), thực hiện 2 việc:

1. **Lập Context Map nội bộ** (không ghi file vào repo):
   - Task ID, `Refs` (`FR`/`BR`/`NFR`/`ADR`), `Depends on`, từng gạch đầu dòng `Acceptance Criteria`.
   - Dự kiến các góc nào thực sự áp dụng cho task (vd Pure Service không có bảng DB mới; task không có endpoint mới không cần tra `api-specification.md`).
2. **Xác định phạm vi file code cần review (chạy `git` TRƯỚC khi mở file `src/`):**
   - **Đầu tiên**, chạy `git status --short` và `git diff --stat` để nắm ngay các file mới/sửa và vị trí thay đổi (không giới hạn review chỉ trong diff, nhưng dùng để đọc có trọng tâm).
   - Với **file lớn (> 200 dòng) thuộc task mở rộng module cũ** (vd `orders.service.ts`, `order-state-transition.guard.ts`): ưu tiên đọc đúng vùng dòng vừa thêm/sửa bằng `git diff` hoặc `git grep -n` + `read_file(StartLine, EndLine)`; chỉ đọc phần còn lại khi góc quét cần kiểm tra tác động chéo.
   - Phạm vi tích hợp trực tiếp cần soát: module chính của task, `src/app.module.ts`, các file `src/common/*` mà task dùng/sửa, và điểm tích hợp với module gọi tới hoặc bị task gọi (vd `T-110` → `categories`, `uploads`).

---

## 3. Bước 4 — Bảng nạp Docs lười theo 6 góc quét

Khi bước vào vòng quét nào, **chỉ** truy xuất nguồn tương ứng của góc đó (nếu góc áp dụng cho task):

| Vòng | Góc | Nguồn Docs / Code cần truy xuất có điều kiện | Cách tìm gọn |
| :---: | :--- | :--- | :--- |
| 1 | `AC` | `functional-requirements.md` (`FR-xxx`), `api-specification.md` (route của task), `business-rules.md` (công thức/state machine trong AC), `implementation-plan.md` (mục 4 Out-of-Scope V1), `technical-decisions.md` (nếu có `ADR-xxx`) | `git grep -n` theo `FR-xxx`, `BR-xxx`, prefix route |
| 2 | `SEC` | Ma trận phân quyền trong `functional-requirements.md`, `non-functional-requirements.md` (auth, rate limit, upload, isolation), phần auth/roles trong `api-specification.md` | `git grep -n` theo tên endpoint / `NFR-00` / `Roles` |
| 3 | `CONC` | `architecture.md` (mục transaction, concurrency, events, cron), `non-functional-requirements.md` (`NFR-005..013`), `business-rules.md` (`BR-016..024`) | `git grep -n -E "FOR UPDATE\|affected\|restocked\|transaction"` trên `docs/architecture/architecture.md` |
| 4 | `VAL` | `src/common/constants/error-codes.ts`, `business-rules.md` (mục 8 Error Code Registry & rule validate như `BR-009`), `api-specification.md` (ràng buộc DTO) | Đọc `error-codes.ts` trước; chỉ grep `business-rules.md` khi cần kiểm tra HTTP status / chi tiết lỗi |
| 5 | `DATA` | `data-model.md` (chỉ phần bảng & enum của task), `src/common/enums/database.enums.ts`, đoạn bảng tương ứng trong migration (`InitPhase1Schema` / `AddPhase2Tables`) | `git grep -n` theo tên bảng `snake_case` trong `data-model.md` và `src/database/migrations/` |
| 6 | `TEST` | `test-plan.md` (chỉ mục khớp loại task: Pure Service / Utils / `IT-01..04` / Security), `package.json` (chỉ khối `jest.collectCoverageFrom` & `coverageThreshold`) | `git grep -n` theo tên service/module hoặc `IT-` trong `test-plan.md` |

---

## 4. Implicit Dependency Triggers (Chống bỏ sót khi validate)

Dù cột `Refs` của task không ghi rõ, nếu code trong phạm vi review có dấu hiệu bên trái thì **bắt buộc** đối chiếu nguồn bên phải ở góc tương ứng:

| Dấu hiệu thấy trong code | Nguồn bắt buộc đối chiếu |
| :--- | :--- |
| Có query boolean (`isActive`, `isPetFriendly`, ...) | `src/common/decorators/transform-boolean.decorator.ts` (phải dùng `@TransformBoolean()`, dùng `@Type(() => Boolean)` → 🔴 Critical) |
| Có trường tiền tệ (VND) | Quy tắc `integer` / `bigint` + `BigintTransformer` trong `data-model.md` & `AGENTS.md` |
| Truy cập tài nguyên theo user (`order`, `orderItem`, `notification`) | Quy tắc trả `404` thay vì `403` trong `AGENTS.md` & `functional-requirements.md` |
| Có `unique` / `FK RESTRICT` | Đối chiếu bắt PG `23505` / `23503` sang đúng `ERROR_CODES` |
| Gọi sang service/entity của module khác | Đọc chữ ký/hành vi thật của method được gọi để chắc chắn không lệch contract |

---

## 5. Progressive Expansion & Context Sufficiency Check

- **Mở rộng có chọn lọc:** Chỉ đọc thêm section khác khi section hiện tại dẫn chiếu sang `FR`/`BR`/`ADR` khác hoặc phát hiện điểm vênh cần kiểm chứng để có tình huống cụ thể ("input X → kết quả sai Y").
- **Trước khi kết luận 1 góc quét:** Xác nhận đã đọc đủ phần docs & code liên quan để kết luận rõ ràng.
  - Nếu có nghi vấn nhưng không đủ dữ kiện kiểm chứng → ghi vào mục **Không kiểm tra** (không bịa lỗi).
  - Nếu phát hiện docs tự mâu thuẫn → ghi nhận rõ và hỏi người dùng.
  - Ghi nhớ danh sách ngắn các `file (section)` thực tế đã tra cứu để điền vào dòng **Docs đã tra cứu** ở báo cáo cuối.
