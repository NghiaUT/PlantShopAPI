# Hướng dẫn Lập kế hoạch, Viết TODO & Mẫu Báo cáo (`scaffold-next-task`)

## 1. Xử lý xung đột tài liệu

Nếu trong quá trình đọc tài liệu ở Bước 2 phát hiện điểm chưa nhất quán, áp dụng thứ tự ưu tiên từ `AGENTS.md`:
1. `docs/PRD.md`
2. `docs/requirements/*.md`
3. `docs/architecture/*.md`
4. `docs/planning/*.md`
5. Mã nguồn hiện tại

Nếu xung đột ảnh hưởng trực tiếp tới logic nghiệp vụ hoặc hợp đồng API (endpoint, DTO, mã lỗi, state machine), **dừng scaffold và hỏi người dùng** trước khi tạo file.

---

## 2. Quy chuẩn viết `// TODO(T-xxx)` chất lượng cao

Mỗi `// TODO(T-xxx)` phải giúp lập trình viên đọc là code được ngay mà không cần tra lại từ đầu:
- **Gắn mã task rõ ràng:** Luôn dùng tiền tố `// TODO(T-xxx):`.
- **Đánh số bước logic theo thứ tự thực thi:** Ví dụ `1. Chuẩn hóa input...`, `2. Mở transaction & khóa FOR UPDATE...`, `3. Kiểm tra điều kiện...`.
- **Dẫn chiếu chính xác chuẩn dự án:**
  - Business Rule / Functional Req / ADR: `(FR-009, BR-008)`, `(NFR-007)`, `(ADR-006)`.
  - Mã lỗi & HTTP Status: `ERROR_CODES.CATEGORY_SLUG_EXISTS (409)` — đối chiếu đúng `src/common/constants/error-codes.ts`.
  - Ranh giới Concurrency / Security: `SELECT ... FOR UPDATE`, `sort productId ASC`, `UPDATE ... RETURNING`, `affected === 1`, `select: false`, hoặc `chỉ phát event sau commit`.
  - Nhắc Out-of-Scope nếu dễ nhầm (ví dụ: không cho khách sửa/xóa review, không phát `product.restocked` khi hủy đơn, truy cập tài nguyên của user khác trả `404` thay vì `403`).

---

## 3. Phân loại Task & Chiến lược Scaffold (Phase 1–3)

| Nhóm Task | Ví dụ | Cách Scaffold |
| :--- | :--- | :--- |
| **Module nghiệp vụ mới** | `T-108`, `T-109`, `T-110`, `T-202`, `T-204`, `T-205`, `T-207` | Tạo đủ thư mục `src/modules/<module>/{dto,entities,...}`, file `*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.spec.ts`, và import vào `src/app.module.ts`. |
| **Mở rộng module đã có** | `T-111`, `T-115`, `T-203`, `T-206`, `T-301`, `T-302`, `T-303` | Giữ 100% nhánh cũ đang pass + chèn inline `// TODO(T-xxx)` đúng điểm móc; tách method/helper stub cho nhánh/luồng mới; inject dependency đã có vào constructor + cập nhật mock mặc định trong `createServiceHarness()` của `*.spec.ts`; cập nhật thẳng DTO & gỡ nhánh chặn tạm P1/P2 (chỉ chuyển sang `it.todo(...)` các test cũ assert đúng nhánh chặn tạm đó và ghi rõ ở Bước 6). |
| **Pure Domain Services** | `T-112` (`PlantMatchScoringService`), `T-113` (`OrderPricingService`, `OrderStateTransitionGuard`) | Tạo class `@Injectable()` thuần dưới `src/modules/<module>/services/`, **tuyệt đối không inject TypeORM `Repository` hay `DataSource`**. Tạo kèm `*.spec.ts` với `it.todo(...)` dạng table-driven. |
| **Migration / Seed / Cron / CLI** | `T-116`, `T-201`, `T-208` | Tạo khung file trong `src/database/seeds/` hoặc `src/modules/<module>/jobs/` hoặc `scripts/` theo `architecture.md` kèm TODO rõ các bước idempotent / `try-catch` fail-safe. (Riêng Migration TypeORM ghi rõ lệnh CLI hoặc khung class `MigrationInterface`). |
| **Task thuần Test / Docs / Nghiệm thu** | `T-117`, `T-118`, `T-209`, `T-304`, `T-305`, `T-306` | Không tạo module source thừa. Scaffold các file `*.spec.ts` hoặc `test/*.e2e-spec.ts` với `describe` + `it.todo(...)` theo `docs/planning/test-plan.md` (và checklist rà soát nếu là `T-305`/`T-306`). |

---

## 4. Mẫu báo cáo xuất ra trong câu trả lời (Bước 6)

Sau khi scaffold và verify xong, trình bày đúng cấu trúc sau trong câu trả lời cho người dùng (không tạo file `.md` mới trong repo):

```markdown
## Kế hoạch & Scaffold cho Task `T-xxx`: <Tên ngắn gọn của task>

### 1. Ngữ cảnh & Acceptance Criteria
- **Refs:** `FR-xxx`, `BR-xxx`, `NFR-xxx`, `ADR-xxx`
- **Depends on:** `T-aaa` (`[x]`), ...
- **Acceptance Criteria:**
  - ...
- **Lưu ý từ `progress.md` / Out-of-Scope V1:** ...
- **Context đã tra cứu (Progressive Discovery):**
  - *Docs:* `<file#section>` (vd `functional-requirements.md (FR-015)`, `data-model.md (products)`, ...)
  - *Code:* `<các file src/ đã inspect>` (vd `error-codes.ts`, `database.enums.ts`, `categories.service.ts`)

### 2. Thư viện cần cài thêm (nếu có)
> Chưa chỉnh sửa `package.json`. Hãy chạy lệnh sau trước khi mở comment phần import tương ứng:
```powershell
npm.cmd install <package-1> <package-2>
```
*(Nếu không cần cài thêm: ghi "Không có package mới cần cài.")*

### 3. Kế hoạch triển khai gợi ý (Thứ tự code)
1. **Dependencies / Config** (nếu có)
2. **Entity / Schema** (`...`)
3. **DTOs & Validation** (`...`)
4. **Pure Services / Helpers** (nếu có)
5. **Service & Concurrency / Error Handling** (`...`)
6. **Controller & Swagger** (`...`)
7. **Unit Tests** (`*.spec.ts`)

### 4. Danh sách file đã scaffold & Bản đồ TODO
- `src/modules/...` *(tạo mới)* — <mô tả ngắn & số lượng TODO>
- `src/app.module.ts` *(nối dây tối thiểu)* — đã đăng ký `<ModuleName>`
- `src/modules/.../*.spec.ts` *(tạo mới / cập nhật)* — <số lượng `it.todo(...)`>
- **Thay đổi trên module/test cũ (nếu là task mở rộng):**
  - *Constructor / Harness:* <dependency mới đã inject + mock mặc định đã thêm vào `createServiceHarness()`>
  - *DTO / Nhánh chặn tạm P1–P2 đã mở khóa:* <tên file & nhánh đã gỡ/cập nhật>
  - *Test cũ đã chuyển sang `it.todo(...)` (chỉ test chặn tạm P1–P2):* <tên từng test case, hoặc "Không có">

### 5. Kết quả kiểm chứng khung scaffold (Targeted theo file thay đổi)
- `prettier --write <changed-ts-files>`: Pass / Bỏ qua (không có `.ts` thay đổi)
- `eslint <changed-ts-files>`: Pass (`0 errors, 0 warnings`) / Bỏ qua
- `npm.cmd run build`: Pass / Bỏ qua (không sửa non-spec `src/`)
- `jest --findRelatedTests <files>`: Pass (`X passed`, `Y todo`, `0 failed`) / Bỏ qua

### 6. Checklist sau khi bạn điền xong code
- [ ] Điền toàn bộ `// TODO(T-xxx)` và xóa `throw new Error('Not implemented')`
- [ ] Hoàn thiện toàn bộ `it.todo(...)` trong `*.spec.ts`
- [ ] Chạy `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd run test:cov` (đảm bảo `lines >= 70%` & `statements >= 70%`)
- [ ] Cập nhật `[x]` trong `docs/planning/task.md` và thêm Session Log mới vào `progress.md`
```
