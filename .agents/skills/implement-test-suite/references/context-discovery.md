# Progressive Context Discovery (`implement-test-suite`)

> **Core Principle — Code-for-Scope, Spec-for-Oracle:** Unlike scaffolding (before code exists), when writing tests the production code already exists. Read **code first to bound exact scope** (classes, methods, branches, dependencies), then use `git grep -n` to read the **exact spec sections as the test oracle** — never blindly trust code if it diverges from the spec.

---

## 1. General Retrieval Rules

- **Do not open full `docs/` files by default.** Use `git grep -n` (or built-in search / PowerShell `Select-String`; use `rg` only if installed), then open the exact line range via `read_file(StartLine, EndLine)`.
  ```powershell
  git grep -n -E "BR-008|FR-009|FR-010" -- docs/
  git grep -n -C 5 "vietnamese-text" -- docs/planning/test-plan.md
  ```
- **Default exclusions:**
  - Completely skip `docs/DRAFT.md`.
  - Open `docs/PRD.md` only when resolving a conflict between documents per `AGENTS.md` priority order.
- **Do not re-read** content already in context.

---

## 2. Step 2.1 — Inspect Code First (Code-for-Scope)

Before opening `docs/`, read the files within the target scope:
1. Production files under test (entity, DTO, service, pure service, controller, job, util).
2. Existing `*.spec.ts` / `test/*.e2e-spec.ts` files (if any) to identify `it.todo(...)` items to fill and passing tests to preserve.
3. From the code read, build an **internal Context Map** (do not write a file into the repo):
   - List of public methods, `if`/`switch` branches, `AppException` / `ERROR_CODES`, transactions/locks/events, decorators (`@Public`, `@Roles`, `@TransformBoolean`, `ThrottlerGuard`).
   - Target level: **Standalone file** / **Pure Service** / **API Module-Task** / **Integration-E2E**.

---

## 3. Step 2.2 — Retrieve Spec by Target Level (Spec-for-Oracle)

Read only the doc sources matching the target level to obtain the **authoritative oracle**:

| Target Level | Conditional Doc Sources | Default Skips |
| :--- | :--- | :--- |
| **1. Standalone util / decorator / pipe / guard** (e.g., `vietnamese-text.util.ts`) | `test-plan.md` (Section 2.4) + `BR`/`NFR` sections referencing that util | `data-model.md`, `api-specification.md`, `implementation-plan.md`, `architecture.md` |
| **2. Pure Domain Service** (`T-112`, `T-113`) | `test-plan.md` (Sections 2.1–2.3) + `BR` formula / State Machine sections + `src/common/constants/error-codes.ts` | `data-model.md`, `api-specification.md`, `src/app.module.ts` |
| **3. API Module / Task** (`T-108`..`T-303`) | `test-plan.md` (relevant section) + `FR`/`BR`/`NFR` per `Refs` + `error-codes.ts` + route section in `api-specification.md` + `data-model.md` (only when testing entity/column metadata) | Sections outside the target module, `DRAFT.md`, `PRD.md` |
| **4. Integration / E2E Task** (`T-118`, `T-209`, `T-304`, `IT-01`..`IT-04`) | `test-plan.md` (Sections 3 & 4) + `api-specification.md` (endpoint contracts) + `test/jest-e2e.json` + `src/main.ts` (global pipes/filters/interceptors) | Full `src/` outside endpoints participating in E2E scenarios |

---

## 4. Implicit Dependency Triggers (Prevent Missed Critical Test Cases)

When these signals appear in code or `Acceptance Criteria`, you **must** check the corresponding source so no critical test case is missed:

| Signal | Mandatory Source & Expected Test Cases |
| :--- | :--- |
| Has `AppException` / business errors | `src/common/constants/error-codes.ts` + Section 8 of `business-rules.md` (verify `HttpStatus`, `errorCode`, `details`) |
| Has query boolean in DTO | `@TransformBoolean()` — test `'true'`, `'false'`, invalid values -> `validateSync` fails |
| Has sensitive columns (`passwordHash`, `emailVerifyTokenHash`) or `unique`/enum columns | `data-model.md` — test metadata `select: false`, `unique`, `length` via `getMetadataArgsStorage()` |
| Has `DataSource.transaction` / `UPDATE ... RETURNING` / `affected` | `architecture.md` (Concurrency section) — test `affected === 1`, `affected === 0`, and rollback on mid-transaction error |
| Has `QueryFailedError` (`23505`, `23503`) | Test PG error mapping to `AppException` (`409`) and rethrowing other DB errors |
| Accesses user-owned resources (`order`, `orderItem`, `notification`) | Test cross-user access returns `404` (not `403`) |
| Has `product.restocked` event or Cron job | `architecture.md` (Events/Cron) — test post-commit emit (`0 -> >0`), no emit on order cancel, fail-safe `try-catch` listener/cron |

---

## 5. Progressive Expansion & Context Sufficiency Check

Expand to other sections/files only when:
- A logic branch in code has unclear expected behavior from code alone (must verify against `BR`/`FR` to avoid writing tests that match a bug).
- A read section references another `BR`/`NFR`/`ADR`.
- Code appears to diverge from the spec (verify the authoritative source before keeping a failing test and reporting a `src/` bug).

**Gate before Step 3 (Context Sufficiency Check):**
- [ ] Understood all methods, error branches, and dependencies to mock in target production files.
- [ ] Cross-checked authoritative oracle against `test-plan.md` and related `FR`/`BR`/`API` specs.
- [ ] Confirmed whether scope is Unit Tests only or includes Integration/E2E (`test/*.e2e-spec.ts` — write only, do not run).
- [ ] Recorded the short list of inspected doc sections & code files for the Step 6 report.
