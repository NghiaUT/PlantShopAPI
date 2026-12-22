# Planning, TODO Writing & Report Template Guide (`scaffold-next-task`)

## 1. Handling Documentation Conflicts

If inconsistencies are found while reading docs in Step 2, apply the precedence order from `AGENTS.md`:
1. `docs/PRD.md`
2. `docs/requirements/*.md`
3. `docs/architecture/*.md`
4. `docs/planning/*.md`
5. Current source code

If a conflict directly affects business logic or API contracts (endpoints, DTOs, error codes, state machine), **stop scaffolding and ask the user** before creating files.

---

## 2. Standards for High-Quality `// TODO(T-xxx)` Comments

Every `// TODO(T-xxx)` must enable a developer to implement immediately without re-searching from scratch:
- **Clear task prefix:** Always use `// TODO(T-xxx):`.
- **Numbered logic steps in execution order:** e.g., `1. Normalize input...`, `2. Open transaction & lock FOR UPDATE...`, `3. Check condition...`.
- **Exact project standard references:**
  - Business Rule / Functional Req / ADR: `(FR-009, BR-008)`, `(NFR-007)`, `(ADR-006)`.
  - Error Code & HTTP Status: `ERROR_CODES.CATEGORY_SLUG_EXISTS (409)` — match `src/common/constants/error-codes.ts` exactly.
  - Concurrency / Security boundaries: `SELECT ... FOR UPDATE`, `sort productId ASC`, `UPDATE ... RETURNING`, `affected === 1`, `select: false`, or `emit event only after commit`.
  - Note Out-of-Scope items if easily confused (e.g., do not allow customers to edit/delete reviews, do not emit `product.restocked` on order cancellation, return `404` instead of `403` when accessing another user's resource).

---

## 3. Task Classification & Scaffold Strategy (Phases 1–3)

| Task Group | Examples | Scaffold Strategy |
| :--- | :--- | :--- |
| **New business module** | `T-108`, `T-109`, `T-110`, `T-202`, `T-204`, `T-205`, `T-207` | Create full `src/modules/<module>/{dto,entities,...}`, `*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.spec.ts`, and import into `src/app.module.ts`. |
| **Extend existing module** | `T-111`, `T-115`, `T-203`, `T-206`, `T-301`, `T-302`, `T-303` | Keep 100% of passing legacy branches + insert inline `// TODO(T-xxx)` at hook points; extract separate method/helper stubs for new branches/flows; inject existing dependencies into constructor + update default mocks in `createServiceHarness()` in `*.spec.ts`; update DTO directly & remove temporary P1/P2 guard branches (convert only old tests asserting those temporary guards to `it.todo(...)` and list them in Step 6). |
| **Pure Domain Services** | `T-112` (`PlantMatchScoringService`), `T-113` (`OrderPricingService`, `OrderStateTransitionGuard`) | Create pure `@Injectable()` class under `src/modules/<module>/services/`, **never inject TypeORM `Repository` or `DataSource`**. Create matching `*.spec.ts` with table-driven `it.todo(...)`. |
| **Migration / Seed / Cron / CLI** | `T-116`, `T-201`, `T-208` | Create skeleton files in `src/database/seeds/` or `src/modules/<module>/jobs/` or `scripts/` per `architecture.md` with clear idempotent / fail-safe `try-catch` TODOs. (For TypeORM Migrations, note the CLI command or `MigrationInterface` class skeleton.) |
| **Pure Test / Docs / Sign-off** | `T-117`, `T-118`, `T-209`, `T-304`, `T-305`, `T-306` | Do not create unnecessary source modules. Scaffold `*.spec.ts` or `test/*.e2e-spec.ts` with `describe` + `it.todo(...)` per `docs/planning/test-plan.md` (and review checklists for `T-305`/`T-306`). |

---

## 4. Response Report Template (Step 6)

After scaffolding and verification pass, present the output directly using the structure below (do not create new `.md` files in the repo; reply in the user's language):

```markdown
## Kế hoạch & Scaffold cho Task `T-xxx`: <Short Task Name>

### 1. Ngữ cảnh & Acceptance Criteria
- **Refs:** `FR-xxx`, `BR-xxx`, `NFR-xxx`, `ADR-xxx`
- **Depends on:** `T-aaa` (`[x]`), ...
- **Acceptance Criteria:**
  - ...
- **Lưu ý từ `progress.md` / Out-of-Scope V1:** ...
- **Context đã tra cứu (Progressive Discovery):**
  - *Docs:* `<file#section>` (e.g., `functional-requirements.md (FR-015)`, `data-model.md (products)`, ...)
  - *Code:* `<inspected src/ files>` (e.g., `error-codes.ts`, `database.enums.ts`, `categories.service.ts`)

### 2. Thư viện cần cài thêm (nếu có)
> `package.json` was not modified. Run the following command before uncommenting the corresponding imports:
```powershell
npm.cmd install <package-1> <package-2>
```
*(If no new packages are needed: state "Không có package mới cần cài.")*

### 3. Kế hoạch triển khai gợi ý (Thứ tự code)
1. **Dependencies / Config** (if any)
2. **Entity / Schema** (`...`)
3. **DTOs & Validation** (`...`)
4. **Pure Services / Helpers** (if any)
5. **Service & Concurrency / Error Handling** (`...`)
6. **Controller & Swagger** (`...`)
7. **Unit Tests** (`*.spec.ts`)

### 4. Danh sách file đã scaffold & Bản đồ TODO
- `src/modules/...` *(created)* — <short description & TODO count>
- `src/app.module.ts` *(minimal wiring)* — registered `<ModuleName>`
- `src/modules/.../*.spec.ts` *(created / updated)* — <count of `it.todo(...)`>
- **Changes to existing module/tests (if extending):**
  - *Constructor / Harness:* <injected dependency + default mock added to `createServiceHarness()`>
  - *DTO / Unlocked P1–P2 guard branches:* <file & removed/updated branch>
  - *Legacy tests converted to `it.todo(...)` (temporary P1–P2 guards only):* <test case names, or "None">

### 5. Kết quả kiểm chứng khung scaffold (Targeted theo file thay đổi)
- `prettier --write <changed-ts-files>`: Pass / Skipped (no `.ts` changes)
- `eslint <changed-ts-files>`: Pass (`0 errors, 0 warnings`) / Skipped
- `npm.cmd run build`: Pass / Skipped (no non-spec `src/` changes)
- `jest --findRelatedTests <files>`: Pass (`X passed`, `Y todo`, `0 failed`) / Skipped

### 6. Checklist sau khi bạn điền xong code
- [ ] Fill in all `// TODO(T-xxx)` and remove `throw new Error('Not implemented')`
- [ ] Complete all `it.todo(...)` in `*.spec.ts`
- [ ] Run `npm.cmd run format:check`, `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd run test:cov` (ensure `lines >= 70%` & `statements >= 70%`)
- [ ] Mark `[x]` in `docs/planning/task.md` and prepend a new Session Log entry in `progress.md`
```
