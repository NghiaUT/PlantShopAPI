# Thang mức độ & Mẫu báo cáo (`validate-current-task`)

## 1. Thang mức độ

| Mức | Khi nào | Đếm vào ngưỡng dừng |
| :--- | :--- | :---: |
| 🔴 **Critical** | Sai Acceptance Criteria / business rule; lỗ hổng bảo mật hoặc phân quyền; race condition / thiếu atomic; `format:check`/`lint`/`build`/`test:cov` fail hoặc coverage < 70%; lộ dữ liệu nhạy cảm; vi phạm Hard Guardrail trong `AGENTS.md` mục 4; lọt tính năng Out-of-Scope V1. | ✅ (≥ 5 → dừng) |
| 🟠 **Threat** | Rủi ro tiềm ẩn, edge case chưa xử lý; sai mã lỗi / HTTP status so với spec; thiếu test cho nhánh quan trọng; thiếu index cần thiết. | ❌ |
| 🟡 **Minor** | Thiếu Swagger decorator, naming lệch convention, thiếu explicit return type, code trùng lặp, comment sai. | ❌ |
| ⚪ **Info** | Gợi ý cải thiện không bắt buộc nhưng có căn cứ cụ thể. | ❌ |

**Quy tắc phân loại:**
- **Không có tình huống cụ thể thì không phải lỗi** (mọi mức): mỗi lỗi phải có `file:line` và một tình huống "input/hoàn cảnh X → kết quả sai Y". Nghi vấn chưa kiểm chứng được → ghi vào mục **Không kiểm tra**, không vào sổ lỗi.
- Phân vân giữa hai mức → chọn mức cao hơn nếu ảnh hưởng tới dữ liệu, tiền, kho, điểm hoặc bảo mật; ngược lại chọn mức thấp hơn.
- Một nguyên nhân gốc = một lỗi (liệt kê mọi vị trí bị ảnh hưởng trong cùng lỗi).

## 2. Định dạng một lỗi

Đánh số **liên tục qua mọi mức** (1, 2, 3...) để người dùng nói được "sửa 1 và 4". Giữ thêm ID theo mức (`C-n` Critical, `T-n` Threat, `M-n` Minor, `I-n` Info) để đếm ngưỡng 5 Critical. Dòng tiêu đề chứa: số thứ tự, ID, nhãn mức, tên lỗi ngắn, vị trí, góc quét, dẫn chiếu. Sau đó 4 phần, mỗi phần 1–2 câu ngắn, viết dễ hiểu (giải thích thuật ngữ lần đầu dùng):

```markdown
1. `C-1` 🔴 **Trùng slug khi 2 admin tạo cùng lúc** ([categories.service.ts:42-55](file:///d:/.../categories.service.ts#L42-L55)) · `CONC` · `BR-008`, AC #4
   - **Đây là gì:** Hàm `create` sinh slug từ tên danh mục rồi lưu vào bảng `categories`.
   - **Vấn đề:** Hàm kiểm tra slug đã tồn tại rồi mới lưu. Hai request "Cây Nội Thất" gửi cùng lúc đều qua bước kiểm tra; request thứ hai dính lỗi PG `23505` và trả `500` thay vì `409 CATEGORY_SLUG_EXISTS`.
   - **Cách sửa:** Bỏ bước kiểm tra trước, bắt `QueryFailedError` code `23505` khi `save` và ném `AppException(409, CATEGORY_SLUG_EXISTS)`.
   - **Nếu bỏ qua:** Client nhận lỗi `500` khó hiểu; log báo lỗi hệ thống giả.
```

Link vị trí dùng `file:///` với đường dẫn tuyệt đối và `#Lxx`. Bằng chứng (đoạn code/output) đặt trong phần **Vấn đề** khi cần.

## 3. Mẫu báo cáo Gate (Bước 1 — không khớp, thoát)

```markdown
## ❌ Validate `T-xxx` dừng ở Gate — Codebase chưa khớp task

- **Task:** `T-xxx` — <tên> (nguồn: người dùng chỉ định / Dashboard `progress.md`)
- **Lý do không khớp:**
  - (a) Depends on chưa `[x]`: `T-aaa`, ...
  - (b) Thiếu file/module chính: `src/modules/...`
  - (c) Còn dở: `src/...:12` `TODO(T-xxx)`, `src/...:30` `Not implemented`, `src/...spec.ts:8` `it.todo`
- **Việc cần làm trước khi validate lại:** ...
```

## 4. Mẫu báo cáo đầy đủ (Bước 6 / Bước 7)

```markdown
## Kết quả Validate `T-xxx`: <tên task>

> ⛔ DỪNG SỚM — đạt 5 Critical, chưa quét các góc: `DATA`, `TEST`   ← chỉ khi Bước 7

### 1. Tổng quan
- **Task:** `T-xxx` (nguồn: ...), trạng thái trong `task.md`: `[ ]`
- **Phạm vi đã review:** <danh sách file/module>
- **Docs đã tra cứu:** <danh sách ngắn `file (section)` đã đọc theo các góc đã quét>
- **Góc đã quét:** `AC` ✅, `SEC` ✅, `CONC` ✅, ... (số vòng: n)
- **Kết luận:** 🔴 x · 🟠 y · 🟡 z · ⚪ w → **ĐẠT / CHƯA ĐẠT**

### 2. Kiểm chứng compile & test (output thật — chỉ chạy theo file thay đổi)
- Format (`prettier --check <files>` hoặc `format:check`): Pass (targeted/full) / Tái sử dụng cùng phiên / Bỏ qua (lý do) / Fail
- Lint (`eslint <files>` hoặc `npm.cmd run lint`): Pass (`0 errors, 0 warnings`) / Tái sử dụng cùng phiên / Bỏ qua (lý do) / Fail
- Build (`npm.cmd run build` hoặc `tsc --noEmit`): Pass / Tái sử dụng cùng phiên / Bỏ qua (lý do) / Fail
- Unit Tests & Coverage (`npm.cmd run test:cov`): `X passed, Y total` suites/tests; `..%` Stmts, `..%` Lines / Tái sử dụng cùng phiên / Bỏ qua (lý do)
- `npm.cmd run test:e2e` / `docker compose`: Chưa chạy / Kết quả

### 3. Đối chiếu Acceptance Criteria
| # | Acceptance Criteria | Trạng thái | Ghi chú / Lỗi liên quan |
| :---: | :--- | :---: | :--- |
| 1 | ... | ✅ / ❌ / ⚠️ | `C-1` |

### 4. Sổ lỗi
#### 🔴 Critical
<các lỗi theo định dạng mục 2, số thứ tự liên tục>
#### 🟠 Threat
...
#### 🟡 Minor
...
#### ⚪ Info
...

### 4b. Không kiểm tra
- <phần code/file không đọc được, góc chưa quét (nếu dừng sớm), lệnh chưa chạy (vd `test:e2e`), nghi vấn chưa kiểm chứng được>

### 5. Đề xuất cập nhật `docs/planning/task.md` & `progress.md`
<!-- 0 Critical -->
- `docs/planning/task.md`: đổi `T-xxx` từ `[ ]` → `[x]`.
- **Dashboard:** Task tiếp theo → `T-yyy`; Tiến độ → `n / 33`; Blockers → Không có; Cập nhật lần cuối → `YYYY-MM-DD`.
- **Session Log (dán lên đầu mục 2):** bản nháp đúng template mục 3 của `progress.md`, điền số liệu kiểm chứng thật ở trên.

<!-- Có Critical -->
- **Không** đánh `[x]` cho `T-xxx`.
- **Dashboard → Blockers / Open Decisions:** `T-xxx` còn `C-1`, `C-2`, ... (tóm tắt 1 dòng mỗi lỗi).
- **Checklist fix theo ưu tiên:**
  - [ ] `C-1` ...
  - [ ] `T-1` ...

**Kết luận:** một dòng — ĐẠT, hoặc lỗi nào cần sửa trước.

> Skill không sửa file. Bạn tự áp dụng các cập nhật trên, sửa lỗi rồi chạy lại `validate-current-task`.
```
