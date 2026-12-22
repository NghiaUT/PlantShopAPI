# Progressive Context Discovery (`validate-current-task`)

> **Core Principle:** **Angle-Driven Lazy Loading**. Step 2 only builds the Context Map and bounds the code file scope; in Step 4, **each scan round loads only the doc sections for that specific angle**. If stopping early at the 5th Critical, you save all context from unscanned angles.

---

## 1. General Retrieval Rules (Applies to All Steps & Angles)

- **Do not open full `docs/` files by default.** Use `git grep -n` (or built-in search / PowerShell `Select-String`; use `rg` only if installed) and read only the exact line range via `read_file(StartLine, EndLine)`.
  ```powershell
  git grep -n -E "FR-009|FR-010|BR-008" -- docs/
  git grep -n -C 5 "/categories" -- docs/architecture/api-specification.md
  ```
- **Default exclusions:**
  - Completely skip `docs/DRAFT.md`.
  - Open `docs/PRD.md` only when resolving contradictions between documents per `AGENTS.md` priority order.
- **Do not re-read:** Any section already loaded in an earlier angle (e.g., `BR-008` read in `AC`) should be reused, not re-read in later angles.

---

## 2. Step 2 — Build Context Map & Bound Code Scope (Do Not Load Full Docs Yet)

From Step 1 (`progress.md` header + task row in `docs/planning/task.md`), do 2 things:

1. **Build an internal Context Map** (do not write a file into the repo):
   - Task ID, `Refs` (`FR`/`BR`/`NFR`/`ADR`), `Depends on`, and every bullet of `Acceptance Criteria`.
   - Identify which angles actually apply to the task (e.g., a Pure Service has no new DB tables; a task with no new endpoints needs no `api-specification.md` lookup).
2. **Determine code files to review (run `git` BEFORE opening `src/` files):**
   - **First**, run `git status --short` and `git diff --stat` to see added/modified files and changed line regions (do not limit review to the diff, but use it for targeted reading).
   - For **large files (> 200 lines) in tasks extending existing modules** (e.g., `orders.service.ts`, `order-state-transition.guard.ts`): prioritize reading newly added/modified regions via `git diff` or `git grep -n` + `read_file(StartLine, EndLine)`; read remaining parts only when an angle needs cross-cutting verification.
   - Direct integration scope to inspect: the task's main module, `src/app.module.ts`, `src/common/*` files used/edited by the task, and integration points with callers/callees (e.g., `T-110` → `categories`, `uploads`).

---

## 3. Step 4 — Lazy Doc Loading Table Across 6 Scan Angles

When entering each round, retrieve **only** the sources for that angle (if the angle applies to the task):

| Round | Angle | Conditional Doc / Code Sources | Compact Lookup |
| :---: | :--- | :--- | :--- |
| 1 | `AC` | `functional-requirements.md` (`FR-xxx`), `api-specification.md` (task routes), `business-rules.md` (formulas/state machine in AC), `implementation-plan.md` (Section 4 Out-of-Scope V1), `technical-decisions.md` (if `ADR-xxx` present) | `git grep -n` by `FR-xxx`, `BR-xxx`, route prefix |
| 2 | `SEC` | RBAC matrix in `functional-requirements.md`, `non-functional-requirements.md` (auth, rate limit, upload, isolation), auth/roles parts in `api-specification.md` | `git grep -n` by endpoint name / `NFR-00` / `Roles` |
| 3 | `CONC` | `architecture.md` (transactions, concurrency, events, cron), `non-functional-requirements.md` (`NFR-005..013`), `business-rules.md` (`BR-016..024`) | `git grep -n -E "FOR UPDATE\|affected\|restocked\|transaction"` on `docs/architecture/architecture.md` |
| 4 | `VAL` | `src/common/constants/error-codes.ts`, `business-rules.md` (Section 8 Error Code Registry & validation rules like `BR-009`), `api-specification.md` (DTO constraints) | Read `error-codes.ts` first; grep `business-rules.md` only to verify HTTP status / error details |
| 5 | `DATA` | `data-model.md` (only task tables & enums), `src/common/enums/database.enums.ts`, matching table block in migrations (`InitPhase1Schema` / `AddPhase2Tables`) | `git grep -n` by `snake_case` table name in `data-model.md` and `src/database/migrations/` |
| 6 | `TEST` | `test-plan.md` (only section matching task type: Pure Service / Utils / `IT-01..04` / Security), `package.json` (only `jest.collectCoverageFrom` & `coverageThreshold`) | `git grep -n` by service/module name or `IT-` in `test-plan.md` |

---

## 4. Implicit Dependency Triggers (Prevent Missed Defects During Validation)

Even if not explicitly listed in the task's `Refs` column, whenever the reviewed code exhibits a signal on the left, you **must** cross-check the source on the right in the corresponding angle:

| Signal Seen in Code | Mandatory Source to Cross-Check |
| :--- | :--- |
| Has query boolean (`isActive`, `isPetFriendly`, ...) | `src/common/decorators/transform-boolean.decorator.ts` (must use `@TransformBoolean()`, using `@Type(() => Boolean)` → 🔴 Critical) |
| Has currency fields (VND) | `integer` / `bigint` + `BigintTransformer` rules in `data-model.md` & `AGENTS.md` |
| Accesses user-owned resources (`order`, `orderItem`, `notification`) | Rule requiring `404` instead of `403` in `AGENTS.md` & `functional-requirements.md` |
| Has `unique` / `FK RESTRICT` | Cross-check PG `23505` / `23503` mapping to exact `ERROR_CODES` |
| Calls another module's service/entity | Read the actual signature/behavior of the called method to confirm contract alignment |

---

## 5. Progressive Expansion & Context Sufficiency Check

- **Selective expansion:** Read additional sections only when the current section references another `FR`/`BR`/`ADR` or reveals a discrepancy requiring concrete proof ("input X → wrong outcome Y").
- **Before concluding any scan angle:** Confirm you have read enough docs & code to make a clear determination.
  - If a suspicion lacks sufficient evidence to verify → record it under **Not Checked** (never fabricate defects).
  - If docs contradict each other → document it clearly and ask the user.
  - Keep a short list of the `file (section)` items actually consulted to populate **Docs Inspected** in the final report.
