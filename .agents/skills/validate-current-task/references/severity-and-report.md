# Severity Scale & Report Template (`validate-current-task`)

## 1. Severity Scale

| Severity | Criteria | Counts Toward Stop Threshold |
| :--- | :--- | :---: |
| 🔴 **Critical** | Wrong Acceptance Criteria / business rule; security or authorization hole; race condition / missing atomic update; `format:check`/`lint`/`build`/`test:cov` fail or coverage < 70%; sensitive data leak; Hard Guardrail violation in `AGENTS.md` Section 4; Out-of-Scope V1 feature leaked in. | ✅ (≥ 5 → stop) |
| 🟠 **Threat** | Latent risk, unhandled edge case; wrong error code / HTTP status vs spec; missing tests for key branches; missing required index. | ❌ |
| 🟡 **Minor** | Missing Swagger decorator, naming convention drift, missing explicit return type, duplicated code, inaccurate comment. | ❌ |
| ⚪ **Info** | Optional improvement suggestion with concrete evidence. | ❌ |

**Classification Rules:**
- **Without a concrete scenario, it is not a defect** (all severities): every finding must include `file:line` and a concrete "input/situation X → wrong outcome Y". Unverified suspicions → put under **Not Checked**, not the defect log.
- When torn between two severities → pick the higher one if it impacts data, money, stock, points, or security; otherwise pick the lower one.
- One root cause = one finding (list all affected locations under the same finding).

## 2. Single-Finding Format

Number **continuously across all severities** (1, 2, 3...) so the user can say "fix 1 and 4". Also keep a per-severity ID (`C-n` Critical, `T-n` Threat, `M-n` Minor, `I-n` Info) to track the 5-Critical threshold. The header line includes: sequence number, ID, severity badge, short title, location, scan angle, and spec ref. Follow with 4 concise parts (1–2 short sentences each, explaining terms on first use):

```markdown
1. `C-1` 🔴 **Duplicate slug when 2 admins create simultaneously** ([categories.service.ts:42-55](file:///d:/.../categories.service.ts#L42-L55)) · `CONC` · `BR-008`, AC #4
   - **What this is:** `create` generates a slug from the category name and saves it to the `categories` table.
   - **Problem:** It pre-checks whether the slug exists before saving. Two concurrent `"Cây Nội Thất"` requests both pass the pre-check; the second hits PG error `23505` and returns `500` instead of `409 CATEGORY_SLUG_EXISTS`.
   - **How to fix:** Remove the pre-check, catch `QueryFailedError` code `23505` on `save`, and throw `AppException(409, CATEGORY_SLUG_EXISTS)`.
   - **If ignored:** Clients receive a confusing `500` error; logs record false system errors.
```

Location links use `file:///` with absolute paths and `#Lxx`. Include evidence (code/output snippet) inside **Problem** when helpful.

## 3. Gate Report Template (Step 1 — Mismatch, Exit)

```markdown
## ❌ Validate `T-xxx` stopped at Gate — Codebase does not match task

- **Task:** `T-xxx` — <name> (source: user-specified / `progress.md` Dashboard)
- **Mismatch reason:**
  - (a) `Depends on` not `[x]`: `T-aaa`, ...
  - (b) Missing main file/module: `src/modules/...`
  - (c) Unfinished markers: `src/...:12` `TODO(T-xxx)`, `src/...:30` `Not implemented`, `src/...spec.ts:8` `it.todo`
- **Required before re-validating:** ...
```

## 4. Full Report Template (Step 6 / Step 7)

*(Note: Present the report in the user's language, keeping `docs/planning/task.md` & `progress.md` update drafts aligned with their exact repository templates.)*

```markdown
## Validate Result `T-xxx`: <task name>

> ⛔ STOPPED EARLY — reached 5 Critical, unscanned angles: `DATA`, `TEST`   ← Step 7 only

### 1. Overview
- **Task:** `T-xxx` (source: ...), status in `task.md`: `[ ]`
- **Reviewed scope:** <list of files/modules>
- **Docs inspected:** <short list of `file (section)` actually read across scanned angles>
- **Angles scanned:** `AC` ✅, `SEC` ✅, `CONC` ✅, ... (rounds: n)
- **Verdict:** 🔴 x · 🟠 y · 🟡 z · ⚪ w → **PASS / FAIL**

### 2. Compile & Test Verification (real output — scoped to changed files)
- Format (`prettier --check <files>` or `format:check`): Pass (targeted/full) / Reused same session / Skipped (reason) / Fail
- Lint (`eslint <files>` or `npm.cmd run lint`): Pass (`0 errors, 0 warnings`) / Reused same session / Skipped (reason) / Fail
- Build (`npm.cmd run build` or `tsc --noEmit`): Pass / Reused same session / Skipped (reason) / Fail
- Unit Tests & Coverage (`npm.cmd run test:cov`): `X passed, Y total` suites/tests; `..%` Stmts, `..%` Lines / Reused same session / Skipped (reason)
- `npm.cmd run test:e2e` / `docker compose`: Not run / Result

### 3. Acceptance Criteria Cross-Check
| # | Acceptance Criteria | Status | Notes / Related Finding |
| :---: | :--- | :---: | :--- |
| 1 | ... | ✅ / ❌ / ⚠️ | `C-1` |

### 4. Defect Log
#### 🔴 Critical
<findings formatted per Section 2, continuous numbering>
#### 🟠 Threat
...
#### 🟡 Minor
...
#### ⚪ Info
...

### 4b. Not Checked
- <unreadable code/files, unscanned angles (if stopped early), unexecuted commands (e.g., `test:e2e`), unverified suspicions>

### 5. Proposed Updates for `docs/planning/task.md` & `progress.md`
<!-- 0 Critical -->
- `docs/planning/task.md`: change `T-xxx` from `[ ]` → `[x]`.
- **Dashboard (`progress.md`):** `Task tiếp theo (Next Unblocked)` → `T-yyy`; `Tiến độ Implementation Tasks` → `n / 33`; `Blockers / Open Decisions` → `Không có`; `Cập nhật lần cuối` → `YYYY-MM-DD`.
- **Session Log (prepend to Section 2 of `progress.md`):** draft matching Section 3's Vietnamese template in `progress.md`, filled with the real verification numbers above.

<!-- Has Critical -->
- Do **not** mark `[x]` for `T-xxx`.
- **Dashboard → `Blockers / Open Decisions`:** `T-xxx` has `C-1`, `C-2`, ... (1-line summary per defect).
- **Prioritized fix checklist:**
  - [ ] `C-1` ...
  - [ ] `T-1` ...

**Conclusion:** one line — PASS, or which defects must be fixed first.

> This skill does not edit files. Apply the updates above manually, fix any defects, then re-run `validate-current-task`.
```
