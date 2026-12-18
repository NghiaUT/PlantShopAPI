---
name: validate-current-task
description: >-
  Use this skill when the user asks to validate, review, or verify the codebase
  against the current task in the PlantShop API repository (the task the user
  names, e.g. "validate T-108", or otherwise the "Task tiếp theo" on the
  progress.md dashboard) before marking it done. Read-only: checks the code
  matches the task, runs format/lint/build/test:cov, hunts logic flaws in
  rounds from 6 fixed angles, ranks findings Critical/Threat/Minor/Info, stops
  early at 5 Critical, and drafts updates for progress.md and task.md.
---

# Validate Current Task (PlantShop API)

Skill kiểm định **chỉ đọc**: đối chiếu codebase với task hiện tại, chạy kiểm chứng compile/test, săn lỗi logic theo nhiều vòng quét, xếp hạng mức độ và đề xuất cập nhật `progress.md` / `docs/planning/task.md`.

> **Nguồn chuẩn (theo `AGENTS.md`):** `PRD.md` > `requirements/*.md` > `architecture/*.md` > `planning/*.md` > mã nguồn hiện tại. Code lệch tài liệu là lỗi của code, trừ khi tài liệu tự mâu thuẫn — khi đó ghi nhận và hỏi người dùng.
>
> **Nguyên tắc nạp reference:** Chỉ mở file trong `references/` khi bước tương ứng được kích hoạt.

> **Cấm tuyệt đối (Read-only):**
> - Không sửa, tạo, xóa bất kỳ file nào trong repo (kể cả `progress.md`, `docs/planning/task.md`, file báo cáo).
> - Không chạy `npm run format`, `lint:fix`, `npm install`, migration, `git add`/`commit`/`stash`/`checkout`.
> - Chỉ báo cáo kết quả đã trực tiếp quan sát từ output lệnh; không suy diễn số liệu coverage.

---

## Bước 1 — Xác định task & Kiểm tra khớp codebase (Gate)

1. **Xác định task:** Nếu người dùng chỉ định mã task (vd `T-108`) thì dùng mã đó; nếu không, lấy `Task tiếp theo (Next Unblocked)` từ `progress.md`. **Bắt buộc chỉ đọc phần đầu `progress.md` với `StartLine: 1, EndLine: 65`** (Dashboard + 1–2 Session Log mới nhất để nắm lưu ý/blocker) — **tuyệt đối không đọc toàn bộ `progress.md`** dù người dùng có chỉ định mã task hay không.
2. Đọc dòng của task trong `docs/planning/task.md`: `Trạng thái`, `Refs`, `Depends on`, `Acceptance Criteria`. (Nếu task đã `[x]`, vẫn validate như một lần re-check và ghi rõ điều đó trong báo cáo.)
3. **Codebase KHÔNG khớp task** khi có ít nhất một điều kiện sau:
   - (a) Có task trong `Depends on` chưa `[x]`.
   - (b) Không tìm thấy file/module chính của task theo cấu trúc `src/` trong `docs/architecture/architecture.md` (vd `T-108` thiếu `src/modules/categories/`).
   - (c) Còn dấu vết chưa hoàn thiện của task trong `src/` hoặc `test/`: `TODO(T-xxx)`, `throw new Error('Not implemented')` trong file của task, hoặc `it.todo(` trong spec của task. Lệnh gợi ý:
     ```powershell
     git grep -n --untracked -e "TODO(T-xxx)" -e "Not implemented" -e "it.todo(" -- src test
     ```
4. Nếu không khớp → **xuất báo cáo Gate** (mẫu ở [references/severity-and-report.md](./references/severity-and-report.md) mục 3) liệt kê chính xác cái thiếu/còn dở kèm `file:line`, rồi **thoát**, không chạy các bước sau.

## Bước 2 — Progressive Context Discovery (Context Map & Phạm vi review)

Đọc [references/context-discovery.md](./references/context-discovery.md) và thực hiện đúng cơ chế **nạp lười theo góc quét (Angle-Driven Lazy Loading)**:

1. **Chưa nạp toàn bộ docs của cả 6 góc ở bước này** — chỉ lập Context Map nội bộ từ dữ liệu Bước 1 (`Refs`, `Depends on`, `Acceptance Criteria`).
2. **Xác định phạm vi file code cần review (chạy `git` trước, đọc file sau):**
   - **Bước đầu tiên:** Chạy `git status --short` và `git diff --stat` để biết file nào và vùng dòng nào vừa thay đổi (không giới hạn review chỉ trong diff, nhưng dùng để tránh mở nguyên file lớn không đổi).
   - Với file > 200 dòng thuộc task mở rộng module cũ: dùng `git diff` / `git grep -n` đọc đúng vùng dòng liên quan trước, chỉ mở phần còn lại khi cần kiểm tra tác động chéo.
   - Phạm vi tích hợp: module chính của task, `src/app.module.ts`, các file `src/common/*` mà task dùng/sửa, migration/entity liên quan tới bảng của task và module gọi tới/bị gọi (vd `T-110` → `categories`, `uploads`).
3. Mọi lần tra docs (từ Bước 4) đều dùng `git grep -n` / `Select-String` + `read_file(StartLine, EndLine)`, bỏ qua `docs/DRAFT.md`, chỉ mở `docs/PRD.md` khi phân xử xung đột.

## Bước 3 — Kiểm chứng compile & test (Lọc theo file thay đổi & Tái sử dụng cùng phiên)

Xác định **tập file thay đổi (Change Set)** từ `git status --short` + `git diff --name-only` ở Bước 2 *(nếu working tree sạch vì đang re-check task đã commit, lấy tập file thuộc task từ `git show --stat` / phạm vi module của task để áp dụng ma trận bên dưới)*.

**Ma trận lệnh cần chạy** (Windows PowerShell dùng `npm.cmd` / `npx.cmd` nếu bị chặn ExecutionPolicy):

| Tập file thay đổi | `format:check` & `lint` | `build` / `tsc` | `test:cov` |
| :--- | :--- | :--- | :--- |
| Chỉ `docs/**`, `*.md`, `.env.example`, `docker-compose.yml`, `Dockerfile`, `.agents/**` | Bỏ qua | Bỏ qua | Bỏ qua |
| Chỉ `test/**/*.ts` hoặc `scripts/**/*.ts` | Targeted trên `<changed-ts-files>` | `npx.cmd tsc --noEmit` (bỏ `build`) | Bỏ qua |
| Chỉ `src/**/*.spec.ts` | Targeted trên `<changed-ts-files>` | Bỏ qua (`tsconfig.build.json` loại `**/*spec.ts`) | Full `npm.cmd run test:cov` |
| Có non-spec `src/**/*.ts` cục bộ trong 1 module | Targeted `prettier --check <files>` & `eslint <files>` | Full `npm.cmd run build` | Full `npm.cmd run test:cov` |
| Có file dùng chung (`src/common/*`, `src/config/*`, `eslint.config.mjs`, `tsconfig*.json`, `package.json`) hoặc task nghiệm thu mốc (`T-209`, `T-306`) | Full `npm.cmd run format:check` & `npm.cmd run lint` | Full `npm.cmd run build` | Full `npm.cmd run test:cov` |

- **Tái sử dụng kết quả trong cùng phiên (Same-Session Reuse):** Nếu ngay trước đó **trong cùng phiên chat**, một lệnh với phạm vi tương đương (hoặc rộng hơn) đã chạy và pass, **VÀ xác nhận không có file liên quan nào thay đổi kể từ lúc đó** → được phép tái sử dụng kết quả đã quan sát trực tiếp thay vì chạy lại; bắt buộc ghi rõ *"Tái sử dụng cùng phiên — không có file liên quan thay đổi"* trong báo cáo & bản nháp Session Log. Tuyệt đối không tái sử dụng kết quả từ phiên khác hoặc sau khi file bị sửa.
- Bất kỳ lệnh áp dụng nào fail, hoặc `lines`/`statements` < `70%`, hoặc có file nghiệp vụ bị loại khỏi `collectCoverageFrom` → ghi **🔴 Critical** (góc quét `BUILD`), kèm trích output lỗi. Vẫn tiếp tục Bước 4 nếu tổng Critical < 5.
- Mọi lệnh được bỏ qua do không có file liên quan thay đổi đều phải ghi rõ lý do ở mục `2` và mục `4b. Không kiểm tra` của báo cáo.
- Nếu chạy nhóm lệnh kiểm chứng ở nền song song với việc đọc code/docs, **chờ hệ thống thông báo hoàn tất** — không gọi kiểm tra trạng thái (poll) lặp lại nhiều lần.
- `npm.cmd run test:e2e` / `docker compose` **chỉ** chạy khi Acceptance Criteria của task yêu cầu (vd `T-118`, `T-209`, `T-306`), và **phải hỏi người dùng trước** (cần PostgreSQL/Docker đang chạy). Nếu không chạy, ghi rõ "Chưa chạy" trong báo cáo.

## Bước 4 — Săn lỗi logic theo vòng quét (lặp Bước 4 ↔ 5)

Đọc [references/review-angles.md](./references/review-angles.md) và [references/severity-and-report.md](./references/severity-and-report.md) trước khi quét.

Quét lần lượt theo **6 góc cố định**, mỗi vòng một góc — **tại mỗi vòng mới `git grep` & đọc đúng section docs của góc đó** theo bảng ở [references/context-discovery.md](./references/context-discovery.md) mục 3 (không đọc lại section đã nạp ở góc trước):

| Vòng | Góc quét | Mã |
| :---: | :--- | :--- |
| 1 | Acceptance Criteria & API contract | `AC` |
| 2 | Security & phân quyền | `SEC` |
| 3 | Concurrency & transaction | `CONC` |
| 4 | Validation/DTO & error codes | `VAL` |
| 5 | Data model / entity vs migration | `DATA` |
| 6 | Tests & coverage | `TEST` |

- Mỗi phát hiện ghi vào sổ lỗi theo định dạng 4 phần ở [references/severity-and-report.md](./references/severity-and-report.md) mục 2: Đây là gì / Vấn đề / Cách sửa / Nếu bỏ qua.
- Một lỗi chỉ ghi một lần (lỗi trùng ở góc khác thì bổ sung góc vào lỗi cũ, không đếm lại).
- **Không có tình huống cụ thể thì không phải lỗi** (áp dụng cho cả 4 mức): phải chỉ ra được "input/tình huống X dẫn tới kết quả sai Y". Nghi vấn chưa kiểm chứng được thì ghi vào mục **Không kiểm tra**, không đưa vào sổ lỗi.
- Trước khi kết luận code thừa/không dùng, `git grep` toàn repo (kể cả test, config).
- Không ghi lỗi về sở thích style, "nên cân nhắc", hay lo ngại mơ hồ.
- Cách sửa đề xuất là **cách nhỏ nhất** giải quyết được; ưu tiên cách xóa bớt code, không thêm lớp/framework/config không cần thiết.
- Ranh giới: skill này chỉ đối chiếu code với spec của **một task**. Không quét code thừa (lean) hay tối ưu tốc độ toàn repo — việc đó thuộc `/ponytail-audit`.

## Bước 5 — Vòng lặp Critical & Điều kiện dừng

Sau mỗi vòng quét:
1. **Nếu tổng 🔴 Critical ≥ 5 → DỪNG NGAY** (Bước 7), không quét thêm góc nào.
2. Nếu vòng vừa rồi phát hiện Critical mới → ghi lại, quay lại Bước 4 với góc kế tiếp và **đọc lại các vùng code lân cận của lỗi Critical** (lỗi Critical thường đi theo cụm: cùng hàm, cùng luồng transaction, cùng DTO).
3. Kết thúc vòng lặp khi **đã quét đủ 6 góc VÀ vòng cuối không phát sinh Critical mới**. Nếu vòng 6 vẫn ra Critical mới, chạy thêm **đúng 1 vòng xác nhận** tập trung vào vùng code của các Critical mới (vẫn tôn trọng ngưỡng dừng ≥ 5).

## Bước 6 — Báo cáo & Đề xuất cập nhật `progress.md` / `task.md`

Xuất báo cáo trực tiếp trong câu trả lời theo mẫu ở [references/severity-and-report.md](./references/severity-and-report.md) mục 4 (không tạo file):
- **0 Critical** → đề xuất đánh `[x]` cho task trong `docs/planning/task.md`, bản nháp Session Log đúng template mục 3 của `progress.md` (kèm số liệu lint/build/test:cov thật) và Dashboard mới (task tiếp theo, tiến độ `x / 33`, ngày cập nhật).
- **Có Critical** → **không** đề xuất `[x]`; chỉ đề xuất ghi vào ô `Blockers / Open Decisions` của Dashboard và checklist fix theo thứ tự ưu tiên.
- Kết thúc bằng câu nhắc: người dùng tự áp dụng cập nhật; có thể chạy lại skill sau khi sửa.

## Bước 7 — Dừng sớm khi Critical ≥ 5

- Dừng quét ngay khi ghi nhận Critical thứ 5.
- Vẫn xuất báo cáo đầy đủ những gì đã tìm (5 Critical + Threat/Minor/Info đã ghi), với banner **`⛔ DỪNG SỚM — chưa quét các góc: ...`** và liệt kê các góc chưa quét trong mục **Không kiểm tra**.
- Đề xuất ghi Blocker vào `progress.md`, khuyên sửa các Critical rồi chạy lại skill. Không tiếp tục phiên làm việc tự động.
