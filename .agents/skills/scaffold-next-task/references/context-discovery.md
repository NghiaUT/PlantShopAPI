# Progressive Context Discovery (`scaffold-next-task`)

> **Nguyên tắc cốt lõi:** Tối ưu context không phải là đọc ít nhất có thể, mà là **đọc ít nhất nhưng vẫn đủ để ra quyết định chính xác**. Không mở toàn bộ file `docs/` theo mặc định; chỉ truy xuất đúng section/khoảng dòng cần thiết và mở rộng dần khi phát hiện thiếu thông tin.

---

## 1. Build Context Map (Nội bộ)

Từ dữ liệu đã lấy ở Bước 1 (`progress.md` Dashboard + dòng task trong `docs/planning/task.md`), lập **Context Map nội bộ** trong quá trình suy luận (không ghi file vào repo):

- **Task ID & mục tiêu:** `T-xxx`, Phase (`P1`/`P2`/`P3`), phạm vi ngắn gọn.
- **Module / domain bị ảnh hưởng:** module mới hay mở rộng module đã có.
- **Direct Refs:** `FR-xxx`, `BR-xxx`, `NFR-xxx`, `ADR-xxx`, `US-xx`, `DM-x`.
- **Acceptance Criteria:** từng yêu cầu cụ thể phải đáp ứng.
- **Implicit Dependencies (dự đoán ban đầu):** entity, endpoint, `ERROR_CODES`, concurrency/transaction, module trong `Depends on`.

---

## 2. Discover Relevant Sections (Tìm chính xác trước khi đọc)

**Không** mở nguyên các file lớn trong `docs/` ngay từ đầu. Hãy tìm vị trí dòng trước rồi đọc đúng khoảng dòng (`StartLine`/`EndLine`):

- **Công cụ tìm kiếm ưu tiên trên repo này:**
  - Dùng `git grep -n` (luôn có sẵn trên Windows/Linux/macOS) hoặc công cụ search nội bộ / PowerShell `Select-String`; chỉ dùng `rg` nếu môi trường đã cài.
  - Ví dụ tra chính xác ID và heading trong `docs/`:
    ```powershell
    git grep -n -E "FR-015|BR-009|NFR-009|NFR-011" -- docs/
    git grep -n -C 5 "products" -- docs/architecture/data-model.md docs/architecture/api-specification.md
    ```
  - Dùng `read_file` với `StartLine` / `EndLine` để mở đúng section chứa kết quả khớp.
- **Loại trừ mặc định:**
  - **Bỏ qua hoàn toàn** `docs/DRAFT.md` (bản nháp cũ).
  - **Không** mở `docs/PRD.md` trừ khi phát hiện xung đột giữa các tài liệu (cần phân xử theo thứ tự ưu tiên của `AGENTS.md`).

**Thứ tự ưu tiên truy xuất:**
1. Các `Refs` khai báo trực tiếp trong dòng task của `docs/planning/task.md`.
2. `ERROR_CODES` nếu task có xử lý lỗi (ưu tiên đọc nhanh `src/common/constants/error-codes.ts` trước khi mở bảng lỗi ở `business-rules.md`).
3. Entity, enum, constraint liên quan trong `docs/architecture/data-model.md` (và `src/common/enums/database.enums.ts`).
4. API contract (route, HTTP code, DTO, Swagger, phân quyền) nếu task tạo/sửa endpoint.
5. Architecture convention của module bị ảnh hưởng (layout, Pure Service, transaction/event/cron).
6. `ADR` liên quan trực tiếp đến quyết định triển khai.
7. Chiến lược test (`docs/planning/test-plan.md`) tương ứng với loại task (để sinh `it.todo(...)` sát spec).
8. `docs/planning/implementation-plan.md` (chỉ phần Phase/Stage tương ứng & mục Out-of-Scope V1).

---

## 3. Conditional Documentation Loading

Các tài liệu dưới đây là **nguồn có thể truy xuất khi thỏa điều kiện**, KHÔNG phải danh sách bắt buộc đọc hết:

| Tài liệu | Điều kiện truy xuất | Cách đọc gọn |
| :--- | :--- | :--- |
| `docs/requirements/functional-requirements.md` | Task có `FR-xxx`, cần xác minh hành vi hoặc ma trận phân quyền | `git grep -n "FR-xxx"` rồi đọc đúng section |
| `docs/requirements/business-rules.md` | Task có `BR-xxx`, công thức, state machine hoặc mã lỗi | `git grep -n "BR-xxx"` + mục 8 (Error Code Registry) nếu cần |
| `docs/requirements/non-functional-requirements.md` | Task liên quan security, validation, upload, concurrency, cron | `git grep -n "NFR-xxx"` rồi đọc đúng section |
| `docs/architecture/architecture.md` | Cần biết cấu trúc thư mục module, Pure Service, transaction/event/cron | Chỉ đọc mục liên quan (layout `src/`, mục transaction/event/cron) |
| `docs/architecture/data-model.md` | Task đọc/ghi DB, tạo/sửa entity hoặc migration | `git grep -n` theo tên bảng/enum, đọc đúng khối định nghĩa |
| `docs/architecture/api-specification.md` | Task tạo/sửa endpoint, DTO hoặc response contract | `git grep -n` theo prefix route (vd `/categories`, `/products`) |
| `docs/architecture/technical-decisions.md` | Task có `ADR-xxx` hoặc liên quan thư viện/quyết định kiến trúc | `git grep -n "ADR-"` theo từ khóa / mã ADR |
| `docs/planning/implementation-plan.md` | Cần xác nhận Stage/Phase hoặc ranh giới Out-of-Scope V1 | Chỉ đọc Stage của task & mục 4 (Out-of-Scope V1) |
| `docs/planning/test-plan.md` | Cần lấy test case chuẩn để sinh `it.todo(...)` | Chỉ đọc mục khớp với module/Pure Service/IT của task |

---

## 4. Implicit Dependency Triggers (Chống bỏ sót phụ thuộc ngầm)

Không được chỉ đọc những gì xuất hiện trong cột `Refs` mà bỏ qua ràng buộc ngầm của hệ thống. Nếu task khớp điều kiện bên trái, **bắt buộc** truy xuất thêm nguồn tương ứng bên phải:

| Dấu hiệu của Task | Nguồn ngầm bắt buộc kiểm tra (đọc đúng phần cần) |
| :--- | :--- |
| Có tạo/sửa endpoint hoặc xử lý lỗi nghiệp vụ | `src/common/constants/error-codes.ts` + section route tương ứng trong `api-specification.md` |
| Có query boolean (`isActive`, `isPetFriendly`, ...) | `src/common/decorators/transform-boolean.decorator.ts` (nhắc dùng `@TransformBoolean()`, cấm `@Type(() => Boolean)`) |
| Đụng tiền tệ / tổng đơn / đơn giá | `src/common/transformers/bigint.transformer.ts` + quy tắc VND (`integer` / `bigint`) |
| Đụng tồn kho, đặt đơn, hủy đơn, IPN, refresh token, review rating, restock | Mục Concurrency / Transaction / Events trong `docs/architecture/architecture.md` và `NFR` tương ứng |
| Có thao tác DB / Entity mới | `src/common/enums/database.enums.ts` + đoạn bảng tương ứng trong migration (`InitPhase1Schema` / `AddPhase2Tables`) |
| Có `Depends on` trỏ tới module domain khác (vd `T-110` phụ thuộc `T-108`, `T-109`) | Chỉ đọc signature/export của service & entity ở module phụ thuộc (không đọc toàn bộ thân hàm hay spec cũ) |
| Là Pure Domain Service (`T-112`, `T-113`) | Bỏ qua `data-model.md` & `src/app.module.ts` nếu không đổi wiring; ưu tiên `business-rules.md` + `test-plan.md` mục 2 |
| Mở rộng sâu module/method có sẵn (`T-206`, `T-301`, `T-302`, `T-303`) | Đọc `*.module.ts`, phần `constructor` + thân method bị chạm, DTO hiện có, và dùng `git grep -n` trên `*.spec.ts` để xác định `createServiceHarness()` + các test đang assert nhánh chặn tạm P1/P2 |

---

## 5. Targeted Source Code Inspection

Chỉ inspect các thành phần code liên quan trực tiếp đến task; **không** duyệt toàn bộ `src/`:

- `package.json`: chỉ kiểm tra `dependencies`/`devDependencies` (và `scripts` nếu task có CLI/cron/seed/migration).
- `src/app.module.ts`: chỉ đọc khi cần nối dây module mới.
- `src/common/`: chỉ đọc đúng file enum, constants, decorator, pipe, util mà task sẽ import.
- Module mục tiêu: đọc các file hiện có (nếu mở rộng module cũ: kiểm tra `constructor`, `*.module.ts`, DTO liên quan và dùng `git grep -n` tìm `createServiceHarness` + các test chặn tạm P1/P2 trong `*.spec.ts` thay vì đọc nguyên file spec dài > 500 dòng); nếu tạo module mới, có thể xem lướt 1 module cùng kiểu (vd `users/`) chỉ khi cần đối chiếu convention chưa rõ.

---

## 6. Progressive Expansion

Chỉ mở rộng context khi phát sinh một trong các điều kiện sau:
- Không tìm thấy ID/section bằng từ khóa ban đầu.
- Section vừa đọc dẫn chiếu tới `FR`/`BR`/`ADR` khác cần biết để thiết kế DTO/signature/TODO.
- Phát hiện liên kết sang module khác trong codebase.
- Có điểm vênh giữa tài liệu và mã nguồn hiện tại.
- Chưa xác định rõ API contract, transaction boundary hoặc test expectation.

Quy trình mở rộng:
1. Nêu rõ đúng mẩu thông tin đang thiếu.
2. Chọn nguồn duy nhất có khả năng chứa thông tin đó.
3. Tìm và đọc đoạn nhỏ nhất có thể.
4. Không đọc lại nội dung đã có trong context.

---

## 7. Context Sufficiency Check (Cổng sang Bước 3)

Trước khi chuyển sang Bước 3, tự kiểm tra đã nắm đủ 6 điểm sau (nếu điểm nào áp dụng cho task):

- [ ] Hành vi nghiệp vụ & Acceptance Criteria cần triển khai.
- [ ] Ràng buộc nghiệp vụ, concurrency/transaction và các `ERROR_CODES` liên quan.
- [ ] Data contract (entity, cột, enum, constraint) và API contract (route, HTTP code, DTO, auth/roles).
- [ ] Ranh giới kiến trúc (module wiring, Pure Service, Out-of-Scope V1).
- [ ] Dependencies hiện có trong `package.json` & package còn thiếu (nếu có).
- [ ] Kỳ vọng kiểm thử để viết `it.todo(...)` sát `test-plan.md`.

Nếu thiếu bất kỳ mục quan trọng nào:
- Quay lại mục 6 để truy xuất đúng nguồn còn thiếu.
- Nếu không tìm thấy trong docs hoặc có xung đột giữa các tài liệu → **dừng lại hỏi người dùng**, tuyệt đối không tự suy đoán quy tắc nghiệp vụ.

---

## 8. Ví dụ Context Map mẫu (Minh họa cho `T-110`)

> **Lưu ý:** Chỉ là ví dụ minh họa cách lập Context Map nội bộ. Agent **bắt buộc** trích xuất `Refs`, `Depends on` và `Acceptance Criteria` thực tế từ `docs/planning/task.md`, không hardcode ví dụ này.

- **Direct Refs (từ `task.md`):** `FR-015`, `BR-009`, `NFR-009`, `NFR-011`.
- **Conditional Docs (theo mục 3):**
  - `data-model.md` (chỉ phần bảng `products`, `product_images` + enums liên quan).
  - `api-specification.md` (chỉ nhóm endpoint Admin Products & Stock Delta).
  - `architecture.md` (chỉ layout `src/modules/products/` & mục atomic stock update).
  - `test-plan.md` (chỉ phần ma trận trường `productType` & stock).
- **Implicit Dependencies (theo mục 4):**
  - `src/common/constants/error-codes.ts` (`INVALID_IMAGE_KEY`, `STOCK_WOULD_BE_NEGATIVE`, ...).
  - `src/common/enums/database.enums.ts` (`ProductType`, `LightRequirement`, `SizeCategory`, ...).
  - `src/common/utils/vietnamese-text.util.ts` (cho `search_text`).
  - Export/entity của module phụ thuộc `T-108` (`categories`) & `T-109` (`uploads`).
- **Targeted Code:** `package.json`, `src/app.module.ts`, `src/modules/products/` (nếu đã có).
