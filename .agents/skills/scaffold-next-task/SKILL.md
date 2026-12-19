---
name: scaffold-next-task
description: >-
  Use this skill when the user asks to plan and scaffold the next unblocked task
  (from progress.md and docs/planning/task.md) or a specific T-xxx task in the
  PlantShop API repository, generating compilable NestJS folder/file skeletons,
  guided // TODO(T-xxx) blocks, and it.todo() unit test stubs for the developer
  to implement manually.
---

# Scaffold Next Task (PlantShop API)

Skill that orchestrates planning and **scaffolding in one pass** a folder/file skeleton that compiles and lints cleanly, complete with `// TODO(T-xxx)` comments referencing exact `FR`/`BR`/`NFR`/`ADR` rules and `ERROR_CODES` so the developer can fill in the logic.

> **Source of Truth (per `AGENTS.md`):**
> `PRD.md` > `requirements/*.md` > `architecture/*.md` > `planning/*.md` > current source code.
>
> **Reference Loading Rule:** Only open files in `references/` when the corresponding step is triggered.
>
> **Output Language Rule:** Always reply to the user in the user's language (e.g., Vietnamese when the user writes in Vietnamese).

---

## 6-Step Execution Workflow

### Step 1 — Identify & Verify Target Task (Pre-flight)

1. **Must read ONLY the top of `progress.md` with `StartLine: 1, EndLine: 65`** (Live Status Dashboard + 1–2 latest Session Logs to catch notes/blockers) — **never read the entire `progress.md`** regardless of whether the user specified a task ID.
   - If the user explicitly specifies a task ID (e.g., `T-109`), use that task ID as the target.
   - Otherwise, take the task listed on the `Task tiếp theo (Next Unblocked)` row in the Dashboard.
2. Read `docs/planning/task.md` and locate the target task's row to extract: `Trạng thái` (Status), `Depends on`, `Refs`, and `Acceptance Criteria`.
3. **Mandatory Hard Stop Conditions:** If any of the following occurs, **stop and ask the user immediately** — never guess:
   - At least one task in `Depends on` is not marked `[x]`.
   - The target task is already marked `[x]`.
   - A conflict between documents is detected that affects business logic or API contracts.

### Step 2 — Progressive Context Discovery

Read [references/context-discovery.md](./references/context-discovery.md) and execute the conditional retrieval process:

1. **Build Context Map** internally from Step 1 data (do not write any file into the repo).
2. **Discover Relevant Sections:** Use `git grep -n` (or built-in search / `Select-String`; use `rg` only if installed) + `read_file` with `StartLine`/`EndLine` to open only the relevant sections. Do **not** read all 9 files in `docs/` by default; skip `docs/DRAFT.md`, and open `docs/PRD.md` only when resolving a conflict.
3. **Conditional Documentation Loading & Implicit Dependency Triggers:** Retrieve conditionally based on `Refs` combined with the implicit dependency table (`src/common/constants/error-codes.ts`, `src/common/enums/database.enums.ts`, concurrency/events when touching stock/orders/reviews/restock, and interfaces of `Depends on` modules).
4. **Targeted Source Code Inspection:** Read only the relevant parts in `package.json`, `src/app.module.ts` (when wiring is needed), required files in `src/common/`, and the target module.
5. **Progressive Expansion & Context Sufficiency Check:** Expand only when specific details are missing; confirm sufficient business/API/data/architecture/test context before moving to Step 3 (if missing or conflicting → stop and ask the user).

### Step 3 — Formulate Implementation Plan (do not write plan files into the repo)

Read [references/plan-and-todo-guide.md](./references/plan-and-todo-guide.md) to apply planning and task-classification rules.

1. Cross-check required packages from `Refs`/`ADR` against `package.json`: if external libraries are missing, **only list the `npm install ...` command in the plan** — do not run `npm install` or modify `package.json`/`package-lock.json`.
2. Exclude all **Out-of-Scope V1** ideas/endpoints (Section 4 of `docs/planning/implementation-plan.md`).
3. List the folder/file tree to create, minimal wiring files to update, and execution flow by layer (`Entity` → `DTO` → `Pure Service / Helper` → `Service` → `Controller` → `Module` → `Spec`).

### Step 4 — Scaffold in One Pass (Compilable Skeleton + Guided `// TODO(T-xxx)`)

Read [references/scaffold-templates.md](./references/scaffold-templates.md) before writing files to ensure code skeletons comply with `tsconfig.json` and `eslint.config.mjs`.

1. **Compilable Skeleton + Guided TODOs:**
   - Create folders/files using `kebab-case` matching the `src/` layout in `docs/architecture/architecture.md`.
   - Declare full `Module`, `Controller`, `Service`, `Entity`, `DTO`, `Job`, `Pure Service` skeletons with class/method signatures, explicit return types, route/auth/Swagger decorators, `AppParseUUIDPipe`, TypeORM columns (`uuid`, `timestamptz`, `BigintTransformer`, `select: false` if sensitive), and `@TransformBoolean()` for query booleans (never `@Type(() => Boolean)`).
   - Inside unimplemented method bodies: write numbered `// TODO(T-xxx): ...` steps referencing exact `FR`/`BR`/`NFR`/`ADR`, `ERROR_CODES.*`, HTTP status codes, and concurrency/transaction boundaries, ending with `throw new Error('Not implemented');`.
   - Obey ESLint/TypeScript rules for stubs: prefix unused parameters with `_`, do **not** put `async` on stubs that only `throw`, forbid `any`, and comment out imports of uninstalled packages with `// TODO(T-xxx)`.
2. **Existing Files & Deep Extension of Existing Modules (`T-206`, `T-301`, `T-302`, `T-303`...):**
   - **New module:** import and register it in `src/app.module.ts` (minimal wiring).
   - **Extending an active method body:** keep 100% of passing legacy branches intact, inserting inline `// TODO(T-xxx)` comments only at hook points; for distinct new branches or flows (e.g., `confirmRefund`, `VNPAY`, `loginWithGoogle`), extract separate method/helper stubs with `throw new Error('Not implemented')`.
   - **Constructor & `*.spec.ts` harness:** if a new dependency is already installed or is an internal service/repo (`ConfigService`, `VnpayService`, `@InjectRepository(...)`), inject it directly into the constructor + declare it in `*.module.ts` + minimally update the `createServiceHarness()` in existing `*.spec.ts` with default mocks so `npm.cmd test` passes immediately. If it is an uninstalled package (`google-auth-library`, `nodemailer`), keep it commented out with `// TODO(T-xxx)`.
   - **DTO & temporary P1/P2 guard branches:** update the DTO directly and remove/replace temporary P1/P2 guard branches unlocked by the current task (e.g., `VNPAY`, `usedPoints`); convert **only** the old unit tests directly asserting those temporary guards into `it.todo(...)` (never touch or weaken tests for active flows such as COD, stock deduction, or auth), and list all of them transparently in the Step 6 report.
3. **Unit Tests (`*.spec.ts`):** Create or add `describe(...)` blocks with `it.todo('...')` stubs aligned with `Acceptance Criteria`, `BR`, and `docs/planning/test-plan.md`.

> **Hard Prohibitions:**
> - Do not mark `[x]` in `docs/planning/task.md` and do not modify `progress.md`.
> - Do not save temporary plan (`.md`) files into the repository.
> - Do not modify `package.json` / `package-lock.json`.
> - Do not run `git add` / `git commit` automatically (follow `.agents/rules/git-convention.md`).

### Step 5 — Verify Scaffold Skeleton (Targeted by Changed Files)

Run only commands relevant to the files created/modified in Step 4 (on Windows PowerShell use `npm.cmd` / `npx.cmd` if ExecutionPolicy blocks scripts):

1. **Format & Lint (only when `.ts` files were created/modified):**
   - `npx.cmd prettier --write <changed-ts-files>`
   - `npx.cmd eslint <changed-ts-files>` — Must pass with `0 errors, 0 warnings`.
   - *(Skip if the task only creates/modifies `docs/`, `*.md`, `docker-compose.yml`, `.env.example`.)*
2. **Build (only when non-spec files in `src/` or `tsconfig*.json` were created/modified):**
   - `npm.cmd run build` — Must exit with code `0`.
   - *(Skip if only `*.spec.ts`, `test/`, `scripts/`, `docs/` were modified because `tsconfig.build.json` excludes `**/*spec.ts`, `test`, `scripts`.)*
3. **Unit Test (only when files in `src/` were created/modified):**
   - `npx.cmd jest --findRelatedTests <changed-src-and-spec-files> --passWithNoTests` — Must have `0 failed` (new tests appear as `todo`).
   - *(Skip if only `test/`, `scripts/`, `docs/`, or migrations without specs were modified.)*

> **Note:** Do not run `npm run test:cov` or the full test suite during scaffold (the repo-wide coverage gate runs once at `validate-current-task`). Explicitly state in the Step 6 report which commands ran on which files and which commands were skipped.

### Step 6 — Output Plan & Handoff Report in Response

Output the result directly using the template in Section 4 of [references/plan-and-todo-guide.md](./references/plan-and-todo-guide.md), including: task & AC summary, 2–3 lines of **Context Inspected** (exact sections/files actually read), `npm install` command if any, implementation plan, file list & TODO map, verification results, and post-implementation completion checklist.
