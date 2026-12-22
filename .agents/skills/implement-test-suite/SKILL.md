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

Skill for implementing test suites aligned with `docs/planning/test-plan.md`, `docs/planning/task.md`, and business/architecture documentation. Runs end-to-end from reading docs -> designing a test-case matrix -> writing/completing test files -> running targeted verification only on touched test files (`prettier`, `eslint`, targeted `jest`; the full `test:cov` gate runs once at `validate-current-task`).

> **Source of Truth (per `AGENTS.md`):**
> `PRD.md` > `requirements/*.md` > `architecture/*.md` > `planning/*.md` > current source code.
> When a spec-compliant test fails due to a bug in `src/`, **the bug is in the production code — do not weaken the test**.
>
> **Reference Loading Rule:** Only open files in `references/` when the corresponding step is triggered.
>
> **Output Language Rule:** Always reply to the user in the user's language (e.g., Vietnamese when the user writes in Vietnamese).

> **Hard Prohibitions:**
> - **NEVER run** `npm run test:e2e`, `npm run test:int`, `docker`, `docker compose`, `migration:run`, `seed`, or any command requiring a running PostgreSQL / Docker instance.
> - **NEVER modify** production code in `src/` (only create/edit `src/**/*.spec.ts` and `test/**/*.ts`).
> - **NEVER modify** `package.json` / `package-lock.json` (especially **forbid** excluding files from `collectCoverageFrom`), `progress.md`, or `docs/planning/task.md`.
> - **NEVER run** `git add` or `git commit` automatically (follow `.agents/rules/git-convention.md`).

---

## 6-Step Execution Workflow

### Step 1 — Identify Target Scope & Readiness Check (Pre-flight)

1. **Determine target (flexible):**
   - If explicitly specified by the user: use the task ID (`T-108`, `T-117`, `T-118`...), module name (`categories`, `orders`...), or file path (`src/modules/...`).
   - If checking `Task tiếp theo (Next Unblocked)` or recent session notes from `progress.md`: **must read ONLY `StartLine: 1, EndLine: 65`** — **never read the entire `progress.md`** (if the target is a standalone file/module not needing session context, skip `progress.md` altogether).
2. If the target maps to a task, read the corresponding row in `docs/planning/task.md` to get `Refs`, `Depends on`, and `Acceptance Criteria` (skip `task.md` if the target is a standalone file/module unrelated to a specific task).
3. **Check whether source code is ready for testing:**
   - Confirm production files in the target scope exist.
   - Scan target production files for unfinished markers (`TODO(T-xxx)`, `throw new Error('Not implemented')`).
   - **If production code is missing or still has `Not implemented` / unfinished `TODO` markers:** stop and list exact `file:line` locations for the user to finish first (do not write tests against unimplemented functions).

### Step 2 — Progressive Context Discovery (Code-for-Scope, Spec-for-Oracle)

Read [references/context-discovery.md](./references/context-discovery.md) and execute the conditional retrieval process:

1. **Inspect Code first (Code-for-Scope):** Read production files in the target scope and existing `*.spec.ts` / `test/*.e2e-spec.ts` files (if any) to capture exact classes, methods, branches, `ERROR_CODES`, and dependencies.
2. **Retrieve Spec by Target Level (Spec-for-Oracle):** Use `git grep -n` / `Select-String` + `read_file(StartLine, EndLine)` to open only matching sections in `docs/planning/test-plan.md` and `FR`/`BR`/`NFR`/`API`/`Data Model` relevant to the target level (standalone file / Pure Service / Module-Task / E2E). Do **not** read all `docs/` files by default; skip `docs/DRAFT.md`, and open `docs/PRD.md` only to arbitrate conflicts.
3. **Implicit Dependency Triggers & Context Sufficiency Check:** Verify implicit dependencies (error codes, `@TransformBoolean`, `select: false`, PG `23505`/`23503`, `affected === 0`, resource isolation `404`, events/cron) and confirm sufficient oracle knowledge before moving to Step 3.

### Step 3 — Design Test Case Matrix (internal, do not create a plan file)

Read [references/test-plan-matrix.md](./references/test-plan-matrix.md) to ensure comprehensive coverage per `test-plan.md`:
1. **Classify test types to write:**
   - **Unit Tests (`src/**/*.spec.ts`):** Run standalone with Jest, no DB/Docker required.
   - **Integration/E2E Tests (`test/*.e2e-spec.ts`):** Write only when the task/request includes integration/e2e scope (e.g., `T-118`, `T-209`, `T-304`, `IT-01`..`IT-04`, or explicitly requested by the user).
2. **Mandatory coverage matrix:**
   - **Happy paths** matching every bullet of `Acceptance Criteria` and `FR`.
   - **Every error branch & `ERROR_CODES`** per `BR` / `api-specification.md` (asserting `HttpStatus`, `errorCode`, and `details` where specified).
   - **Boundaries & edge cases** (min/max, empty, duplicates, Vietnamese characters / `đ`/`Đ`, `%`/`_` escaping, `null`/`undefined`, `affected === 0`, mid-transaction rollback).
   - **Table-driven (`it.each`)** for the 3 Pure Services (`PlantMatchScoringService`, `OrderPricingService`, `OrderStateTransitionGuard`), guards, decorators, and utils (`vietnamese-text`, `crypto`, `@TransformBoolean`).
   - **Entity & DTO & Controller metadata:** verify `select: false` / key columns via `getMetadataArgsStorage()`, DTO validation/transform via `plainToInstance` + `validateSync`, and `@Public()` / `@Roles(...)` / `ThrottlerGuard` / Controller delegation.
   - **Target coverage thresholds:** Repo-wide `lines >= 70%` & `statements >= 70%`; target **`>= 85%` lines/statements** for target modules/files (**`100%` branches** for the 3 Pure Services & utils).

### Step 4 — Implement Test Files (touch test files only)

Read [references/test-patterns.md](./references/test-patterns.md) before writing to match the repo's TypeScript, ESLint, and mocking conventions.

1. If `*.spec.ts` already exists (e.g., created by `scaffold-next-task`):
   - Replace all `it.todo(...)` in scope with complete test cases.
   - **Preserve** existing valid passing tests; expand missing cases.
2. Leave zero `it.todo`, `it.skip`, `describe.skip`, `fit`, or `fdescribe` in the target scope.
3. Never use `any` (`@typescript-eslint/no-explicit-any: error`); use typed mock helpers (`as unknown as Repository<T>`) and `expectAppError(...)` to assert `AppException`.
4. For `test/*.e2e-spec.ts` (when in scope):
   - Write full Supertest + `Promise.all` scenarios (concurrency `IT-01`..`IT-04`, security/contract tests) cleanly so they compile & lint under `test/jest-e2e.json`.
   - Never execute these files in Step 5.

### Step 5 — Quick Verification on Touched Test Files (SKIP `build`, full `test:cov`, E2E/Docker)

Because this skill **never modifies production code in `src/`** (and `tsconfig.build.json` excludes `**/*spec.ts` and `test/`), **skip `npm.cmd run build`** and run only commands targeting the created/modified test files (on Windows PowerShell use `npx.cmd`):

1. **Format & Lint (only on created/modified test files):**
   - `npx.cmd prettier --write <changed-test-files>`
   - `npx.cmd eslint <changed-test-files>` — Must pass with `0 errors, 0 warnings` (covers both `*.spec.ts` and `test/*.e2e-spec.ts`).
2. **E2E Type-Check (only when `test/**/*.ts` was created/modified):**
   - `npx.cmd tsc --noEmit` (still NEVER run `test:e2e`).
3. **Targeted Unit Tests (only when `src/**/*.spec.ts` was created/modified):**
   - `npx.cmd jest <target-spec-files>` (DO NOT pass `--coverage` for speed; repo-wide `>= 70%` coverage runs in `validate-current-task`).
   - *(Skip if this run only created/modified `test/*.e2e-spec.ts`.)*
   - **Handling Unit Test Failures:**
     - If caused by test setup/mock issues → fix the test file and re-run.
     - If a spec-compliant test (`PRD`/`FR`/`BR`/`test-plan.md`) fails due to a **real bug in production code (`src/`)** → **DO NOT modify `src/` and DO NOT weaken test assertions**. Keep the spec-compliant test and record the `src/` bug (`file:line`, spec expectation vs actual) in the **Bugs Found in `src/`** section of the report.

### Step 6 — Output Summary Report in Response

Present a concise, factual summary using the template in [references/test-patterns.md](./references/test-patterns.md) Section 7, including:
1. Scope & list of created/updated test files.
2. Summary of covered test groups (mapped to `test-plan.md` & `Acceptance Criteria`).
3. Observed outputs from `prettier`, `eslint`, targeted `jest` (and `tsc --noEmit` if E2E), noting that `build` / full `test:cov` were skipped to run at `validate-current-task`.
4. **Bugs Found in `src/`** (if any test failed due to spec mismatch).
5. **Manual Run Command for Integration/E2E Tests** (if `test/*.e2e-spec.ts` was written — note PostgreSQL/Docker prerequisite and `npm.cmd run test:e2e`, emphasizing this skill did not run it).
