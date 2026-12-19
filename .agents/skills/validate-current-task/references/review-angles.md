# 6-Angle Scan Checklist (`validate-current-task`)

Each angle is one scan round. Apply only items relevant to the task; skip inapplicable items (do not log findings for them). Suggested severities in parentheses are defaults and may be raised/lowered based on actual impact (see `severity-and-report.md`).

---

## Round 1 — `AC`: Acceptance Criteria & API Contract

- Check **every bullet** of Acceptance Criteria in `docs/planning/task.md` against the code: implemented, correct behavior, correct error branches. Unmet AC → 🔴.
- Endpoints match `api-specification.md`: HTTP method, path, `/api/v1` global prefix, success status (`200`/`201`), response shape inside envelope, pagination (`page`, `limit`, `MAX_LIMIT=50`).
- Business formulas/rules match `business-rules.md` (pricing, points, shipping fee, slug, 18-row state machine...). Wrong formula → 🔴.
- No **Out-of-Scope V1** features leaked in (list in `AGENTS.md` Section 4.5 / `implementation-plan.md` Section 4) → 🔴 if present.
- Does not break behavior of prior tasks (modules called or modified by this task).

## Round 2 — `SEC`: Security & Authorization

- Routes have exact `@Public()` / `@Roles(...)` per `functional-requirements.md` RBAC matrix; Admin route missing `@Roles(UserRole.ADMIN)` → 🔴.
- Accessing another user's resource (order, orderItem, notification) must return **`404`**, not `403`, and queries always filter by `userId` from `@CurrentUser()` → 🔴 if data leaks.
- Never expose `passwordHash`, `emailVerifyTokenHash`, or raw tokens in responses/logs; responses always go through DTO whitelisting → 🔴.
- Mass assignment: DTOs must prevent clients from submitting `role`, `stock`, `greenPoints`, `orderStatus`, `paymentStatus`, etc. against spec → 🔴.
- Uploads: magic-bytes check, 5MB limit, UUID filename, path-traversal protection on `imageKeys` → 🔴.
- Hardcoded secrets/credentials or unsafe signature comparison (VNPay HMAC) → 🔴.
- `GET /api/v1/payments/vnpay-ipn` is the only route allowed to bypass the envelope/filter.

## Round 3 — `CONC`: Concurrency & Transactions

- `POST /orders`: `SELECT ... FOR UPDATE` on `users` row, sort `items` by `productId ASC`, atomic stock deduction `UPDATE products ... RETURNING` in the same transaction → 🔴 if missing.
- `PATCH /admin/products/:id/stock`: atomic `stock + delta >= 0` (never read-then-write) → 🔴.
- Order state transitions / IPN / Cron: restore stock/points or award points **only when** `affected === 1` → 🔴.
- Review rating recalc: `FOR UPDATE` on `products` row within the same transaction.
- Event `product.restocked` emitted **only after commit**, when `oldStock === 0 && newStock > 0` and product is available; listener uses fail-safe `try/catch`; never emitted on order cancellation.
- Transaction discipline: use the transaction's `EntityManager` consistently (do not mix non-transactional repositories), roll back on error, never hold DB locks across external I/O.
- Check-then-insert relies on unique constraint + catching PG `23505` instead of pre-checking only (🟠 if pre-check only).
- Cron jobs wrapped in `try/catch` and idempotent.

## Round 4 — `VAL`: Validation/DTO & Error Codes

- Global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`) is not improperly overridden; UUID route params use `ParseUUIDPipe`.
- Query booleans use `@TransformBoolean()`, **never** `@Type(() => Boolean)` → 🔴 (Hard Guardrail violation).
- DTO constraints match spec: lengths, min/max (`price` 1,000–50,000,000, qty 1–99, 1–20 items, 1–10 `imageKeys`), regex, enums, `@IsOptional` in the right places, `PATCH` rejects `null` on required fields.
- Business errors throw `AppException` using `ERROR_CODES.*` from `src/common/constants/error-codes.ts` matching Table 8 of `business-rules.md`; wrong error code/HTTP status → 🟠 (🔴 if it breaks a required AC client flow).
- No `any`; public Service methods declare explicit return types (🟡).
- Swagger: `@ApiTags`, `@ApiBearerAuth`, `@ApiOperation`, `@ApiProperty`/`@ApiPropertyOptional`, response types (🟡).

## Round 5 — `DATA`: Data Model / Entity vs Migration

- Entities match migrations and `data-model.md`: table name, column types, `nullable`, `default`, `length`, `unique`, enums (`PG_ENUM_NAMES`), relations & `ON DELETE` → mismatch causing runtime errors → 🔴.
- `id` `uuid`, `created_at`/`updated_at` `timestamptz`; unit price `integer`, order totals `bigint` + `BigintTransformer`; never `float`/`decimal` for money → 🔴.
- `select: false` on `passwordHash`, `emailVerifyTokenHash` → 🔴 if missing.
- `synchronize: false`; schema changes must go through migrations (do not edit already-run migrations without approval) → 🔴.
- New entities registered (`TypeOrmModule.forFeature`) and module imported in `AppModule`.
- Required indexes per `data-model.md` for the task's queries (🟠 if missing).

## Round 6 — `TEST`: Tests & Coverage

- Task specs exist, with zero `it.todo`/`it.skip`/`describe.skip`/`fit` remaining for the task.
- Tests cover key AC branches: happy paths, every error code in AC, auth branches, concurrency branches (`affected === 0`). Missing tests for key branches → 🟠.
- Pure services (`PlantMatchScoringService`, `OrderPricingService`, `OrderStateTransitionGuard`) do not inject `Repository`/`DataSource` and have table-driven tests → 🔴 if DB is injected.
- Meaningful assertions (not just `toBeDefined()`); mocks do not mask logic that needs verification (🟡/🟠).
- Total coverage `lines`/`statements` ≥ 70% from actual `test:cov` output; no business files excluded from `collectCoverageFrom` → 🔴.
- Integration test `IT-xx` per `test-plan.md` if required by the task's AC.
