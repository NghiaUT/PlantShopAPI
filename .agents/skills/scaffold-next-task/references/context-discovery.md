# Progressive Context Discovery (`scaffold-next-task`)

> **Core Principle:** Optimizing context does not mean reading as little as possible, but **reading the minimum needed to make accurate decisions**. Do not open full `docs/` files by default; retrieve only the necessary sections/line ranges and expand progressively when information is missing.

---

## 1. Build Context Map (Internal)

From Step 1 data (`progress.md` Dashboard + the task row in `docs/planning/task.md`), build an **internal Context Map** in reasoning (do not write a file into the repo):

- **Task ID & goal:** `T-xxx`, Phase (`P1`/`P2`/`P3`), brief scope.
- **Affected module / domain:** new module or extending an existing module.
- **Direct Refs:** `FR-xxx`, `BR-xxx`, `NFR-xxx`, `ADR-xxx`, `US-xx`, `DM-x`.
- **Acceptance Criteria:** each specific requirement to satisfy.
- **Implicit Dependencies (initial prediction):** entities, endpoints, `ERROR_CODES`, concurrency/transactions, modules in `Depends on`.

---

## 2. Discover Relevant Sections (Locate Before Reading)

Do **not** open large `docs/` files in full upfront. Locate line numbers first, then read only the exact line range (`StartLine`/`EndLine`):

- **Preferred search tools in this repo:**
  - Use `git grep -n` (always available on Windows/Linux/macOS) or built-in search / PowerShell `Select-String`; use `rg` only if installed.
  - Examples for looking up exact IDs and headings in `docs/`:
    ```powershell
    git grep -n -E "FR-015|BR-009|NFR-009|NFR-011" -- docs/
    git grep -n -C 5 "products" -- docs/architecture/data-model.md docs/architecture/api-specification.md
    ```
  - Use `read_file` with `StartLine` / `EndLine` to open only the section containing the match.
- **Default exclusions:**
  - **Completely skip** `docs/DRAFT.md` (outdated draft).
  - Do **not** open `docs/PRD.md` unless a conflict between documents is found (to arbitrate per `AGENTS.md` priority order).

**Retrieval Priority Order:**
1. `Refs` declared directly in the task's row in `docs/planning/task.md`.
2. `ERROR_CODES` if the task handles errors (prefer reading `src/common/constants/error-codes.ts` quickly before opening the error table in `business-rules.md`).
3. Related entities, enums, and constraints in `docs/architecture/data-model.md` (and `src/common/enums/database.enums.ts`).
4. API contract (routes, HTTP codes, DTOs, Swagger, authorization) if the task creates/modifies endpoints.
5. Architecture conventions of the affected module (layout, Pure Service, transaction/event/cron).
6. `ADR` items directly related to implementation decisions.
7. Test strategy (`docs/planning/test-plan.md`) matching the task type (to generate spec-aligned `it.todo(...)`).
8. `docs/planning/implementation-plan.md` (only the corresponding Phase/Stage & Out-of-Scope V1 section).

---

## 3. Conditional Documentation Loading

The documents below are **conditional retrieval sources**, NOT a mandatory reading list:

| Document | Retrieval Condition | Compact Read Strategy |
| :--- | :--- | :--- |
| `docs/requirements/functional-requirements.md` | Task has `FR-xxx`, needs behavior or RBAC matrix verification | `git grep -n "FR-xxx"` then read that section |
| `docs/requirements/business-rules.md` | Task has `BR-xxx`, formulas, state machine, or error codes | `git grep -n "BR-xxx"` + Section 8 (Error Code Registry) if needed |
| `docs/requirements/non-functional-requirements.md` | Task involves security, validation, upload, concurrency, cron | `git grep -n "NFR-xxx"` then read that section |
| `docs/architecture/architecture.md` | Need module folder layout, Pure Service, transaction/event/cron | Read only the relevant section (`src/` layout, transaction/event/cron) |
| `docs/architecture/data-model.md` | Task reads/writes DB, creates/edits entities or migrations | `git grep -n` by table/enum name, read only that definition block |
| `docs/architecture/api-specification.md` | Task creates/edits endpoints, DTOs, or response contracts | `git grep -n` by route prefix (e.g., `/categories`, `/products`) |
| `docs/architecture/technical-decisions.md` | Task has `ADR-xxx` or involves library/architecture choices | `git grep -n "ADR-"` by keyword / ADR ID |
| `docs/planning/implementation-plan.md` | Need to confirm Stage/Phase or Out-of-Scope V1 boundaries | Read only the task's Stage & Section 4 (Out-of-Scope V1) |
| `docs/planning/test-plan.md` | Need standard test cases to generate `it.todo(...)` | Read only the section matching the task's module/Pure Service/IT |

---

## 4. Implicit Dependency Triggers (Prevent Missed Hidden Constraints)

Never read only what appears in the `Refs` column and miss system-wide constraints. If the task matches a condition on the left, you **must** retrieve the corresponding source on the right:

| Task Signal | Mandatory Implicit Source (Read Only Needed Part) |
| :--- | :--- |
| Creates/edits endpoints or business errors | `src/common/constants/error-codes.ts` + matching route section in `api-specification.md` |
| Has query booleans (`isActive`, `isPetFriendly`, ...) | `src/common/decorators/transform-boolean.decorator.ts` (enforce `@TransformBoolean()`, forbid `@Type(() => Boolean)`) |
| Touches currency / order totals / unit prices | `src/common/transformers/bigint.transformer.ts` + VND rules (`integer` / `bigint`) |
| Touches stock, order placement, cancellation, IPN, refresh token, review rating, restock | Concurrency / Transaction / Events section in `docs/architecture/architecture.md` and matching `NFR` |
| Has DB operations / new Entity | `src/common/enums/database.enums.ts` + matching table block in migrations (`InitPhase1Schema` / `AddPhase2Tables`) |
| Has `Depends on` pointing to another domain module (e.g., `T-110` depends on `T-108`, `T-109`) | Read only signatures/exports of services & entities in the dependency module (do not read full method bodies or old specs) |
| Is a Pure Domain Service (`T-112`, `T-113`) | Skip `data-model.md` & `src/app.module.ts` if wiring is unchanged; prioritize `business-rules.md` + `test-plan.md` Section 2 |
| Deep extension of existing module/method (`T-206`, `T-301`, `T-302`, `T-303`) | Read `*.module.ts`, `constructor` + touched method body, existing DTOs, and `git grep -n` on `*.spec.ts` to locate `createServiceHarness()` + tests asserting temporary P1/P2 guards |

---

## 5. Targeted Source Code Inspection

Inspect only code components directly relevant to the task; do **not** browse all of `src/`:

- `package.json`: check only `dependencies`/`devDependencies` (and `scripts` if the task has CLI/cron/seed/migration).
- `src/app.module.ts`: read only when wiring a new module.
- `src/common/`: read only the exact enums, constants, decorators, pipes, or utils the task will import.
- Target module: read existing files (if extending an existing module: inspect `constructor`, `*.module.ts`, related DTOs, and use `git grep -n` to find `createServiceHarness` + temporary P1/P2 guard tests in `*.spec.ts` instead of reading > 500-line spec files in full); if creating a new module, you may skim one similar module (e.g., `users/`) only to verify unclear conventions.

---

## 6. Progressive Expansion

Expand context only when one of these conditions occurs:
- Initial keywords do not find the ID/section.
- A read section references another `FR`/`BR`/`ADR` needed to design DTOs/signatures/TODOs.
- A link to another module in the codebase is discovered.
- A discrepancy appears between documentation and current source code.
- API contract, transaction boundary, or test expectation is still unclear.

Expansion procedure:
1. State the exact missing piece of information.
2. Pick the single most likely source containing it.
3. Search and read the smallest possible slice.
4. Do not re-read content already in context.

---

## 7. Context Sufficiency Check (Gate to Step 3)

Before moving to Step 3, verify you have sufficient knowledge across all 6 points (where applicable to the task):

- [ ] Business behavior & Acceptance Criteria to implement.
- [ ] Business constraints, concurrency/transactions, and related `ERROR_CODES`.
- [ ] Data contract (entities, columns, enums, constraints) and API contract (routes, HTTP codes, DTOs, auth/roles).
- [ ] Architectural boundaries (module wiring, Pure Service, Out-of-Scope V1).
- [ ] Existing dependencies in `package.json` & missing packages (if any).
- [ ] Test expectations to write `it.todo(...)` aligned with `test-plan.md`.

If any critical item is missing:
- Return to Section 6 to retrieve the missing source.
- If not found in docs or a conflict exists between docs → **stop and ask the user**, never invent business rules.

---

## 8. Sample Context Map (Illustrated for `T-110`)

> **Note:** This is only an illustrative example of building an internal Context Map. The agent **must** extract actual `Refs`, `Depends on`, and `Acceptance Criteria` from `docs/planning/task.md`, never hardcode this example.

- **Direct Refs (from `task.md`):** `FR-015`, `BR-009`, `NFR-009`, `NFR-011`.
- **Conditional Docs (per Section 3):**
  - `data-model.md` (only `products`, `product_images` tables + related enums).
  - `api-specification.md` (only Admin Products & Stock Delta endpoints).
  - `architecture.md` (only `src/modules/products/` layout & atomic stock update section).
  - `test-plan.md` (only `productType` field matrix & stock section).
- **Implicit Dependencies (per Section 4):**
  - `src/common/constants/error-codes.ts` (`INVALID_IMAGE_KEY`, `STOCK_WOULD_BE_NEGATIVE`, ...).
  - `src/common/enums/database.enums.ts` (`ProductType`, `LightRequirement`, `SizeCategory`, ...).
  - `src/common/utils/vietnamese-text.util.ts` (for `search_text`).
  - Exports/entities of dependency modules `T-108` (`categories`) & `T-109` (`uploads`).
- **Targeted Code:** `package.json`, `src/app.module.ts`, `src/modules/products/` (if present).
