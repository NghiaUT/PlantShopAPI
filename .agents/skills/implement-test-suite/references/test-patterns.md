# Standard PlantShop API Test Patterns (`implement-test-suite`)

All test files (`src/**/*.spec.ts`, `test/**/*.ts`) are checked by `eslint.config.mjs` (`@typescript-eslint/no-explicit-any: error`, `recommendedTypeChecked`, `prettier/prettier`).

---

## 1. Standard `AppException` Assertion Helper

```typescript
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/exceptions/app.exception';

async function expectAppError(
  fn: () => Promise<unknown> | unknown,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<AppException> {
  let caught: unknown;
  try {
    await fn();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
  return appError;
}
```

---

## 2. Entity Metadata & DTO Validation Checks

```typescript
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { getMetadataArgsStorage } from 'typeorm';

// Entity metadata
const columns = getMetadataArgsStorage().columns.filter((c) => c.target === MyEntity);
const columnMap = new Map(columns.map((c) => [c.propertyName, c]));
expect(columnMap.get('slug')?.options.unique).toBe(true);

// DTO validation & transform (no HTTP server needed)
const dto = plainToInstance(MyQueryDto, { isActive: 'false' });
expect(dto.isActive).toBe(false);
expect(validateSync(dto)).toHaveLength(0);
```

---

## 3. Table-Driven Unit Tests (`it.each`) for Pure Services & Utils

```typescript
describe('OrderPricingService (BR-002..BR-007)', () => {
  const service = new OrderPricingService();

  it.each([
    { name: 'free shipping when subtotal >= 500k even with PLANT LARGE', subtotal: 500_000, hasLargePlant: true, expectedShip: 0 },
    { name: 'base fee 30k when subtotal < 500k', subtotal: 300_000, hasLargePlant: false, expectedShip: 30_000 },
    { name: 'surcharge +20k at most once for PLANT LARGE', subtotal: 300_000, hasLargePlant: true, expectedShip: 50_000 },
  ])('$name', ({ subtotal, hasLargePlant, expectedShip }) => {
    // assert explicit result
  });
});
```

---

## 4. Mocking TypeORM Repository, `QueryFailedError` & `DataSource.transaction`

```typescript
import { QueryFailedError, type DataSource, type EntityManager, type Repository } from 'typeorm';

// Typed mock repository — never use `any`
const save = jest.fn();
const repo = { save } as unknown as Repository<MyEntity>;

// Simulate PostgreSQL unique violation (23505) or FK restrict (23503)
const pgError = new QueryFailedError('INSERT ...', [], Object.assign(new Error('dup'), { code: '23505' }));
save.mockRejectedValueOnce(pgError);

// Simulate DataSource.transaction executing callback with mock EntityManager
const transaction = jest.fn(async <T>(cb: (manager: EntityManager) => Promise<T>): Promise<T> => {
  return cb(mockManager);
});
const dataSource = { transaction } as unknown as DataSource;
```

---

## 5. Checking Controller Metadata & Delegation

```typescript
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';

const descriptor = Object.getOwnPropertyDescriptor(MyController.prototype, 'create');
expect(Reflect.getMetadata(ROLES_KEY, descriptor?.value as object)).toEqual([UserRole.ADMIN]);
expect(Reflect.getMetadata(IS_PUBLIC_KEY, descriptor?.value as object)).toBeUndefined();
```

---

## 6. Conventions for Integration / E2E Tests (`test/*.e2e-spec.ts`)

- Use `Test.createTestingModule({ imports: [AppModule] })`, applying the exact global prefix/pipes/interceptors/filters from `src/main.ts` to match real runtime behavior.
- Concurrency scenarios (`IT-01`..`IT-04`) must use `Promise.all([...])` and assert both HTTP status codes and final DB state.
- Clean up created test data in `beforeEach`/`afterAll` so tests run idempotently.
- **Reminder:** Only write, format, lint & type-check — **NEVER run `npm.cmd run test:e2e`**.

---

## 7. Result Report Template (Step 6)

```markdown
## Kết quả Implement Test Suite — `<T-xxx / module / file>`

### 1. File test đã tạo / cập nhật
- `src/modules/.../*.spec.ts` *(updated — replaced X `it.todo`, added Y test cases)*
- `test/...e2e-spec.ts` *(created — NOT run, requires PostgreSQL/Docker)* *(if any)*
- **Context đã tra cứu (Progressive Discovery):**
  - *Docs:* `<file (section)>` (e.g., `test-plan.md (2.4)`, `business-rules.md (BR-008)`)
  - *Code:* `<inspected production files>`

### 2. Nhóm test case đã bao phủ (theo `test-plan.md`)
- **Entity / DTO:** ...
- **Pure Service / Utils (`it.each`):** ...
- **Service (happy path, `ERROR_CODES`, transaction/edge cases):** ...
- **Controller (auth metadata & delegation):** ...
- **Integration / E2E (code only):** ... *(if any)*

### 3. Kiểm chứng thực tế (Targeted trên file test thay đổi)
- `prettier --write <changed-test-files>`: Pass / Fail
- `eslint <changed-test-files>`: Pass (`0 errors, 0 warnings`) / Fail
- `npx.cmd tsc --noEmit`: Pass / Skipped (no `test/**/*.ts` changes)
- `jest <target-spec-files>`: `X passed, Y total` suites; `A passed, B total` tests *(or Skipped if E2E only)*
- `build` & full `test:cov`: Skipped at this step (no production `src/` edits; `>= 70%` coverage gate runs once at `validate-current-task`)

### 4. Bug phát hiện trong `src/` (nếu có)
- None. *(Or list: `file:line` — spec expects X but code returns Y; spec-compliant test is failing while awaiting `src/` fix.)*

### 5. Lệnh chạy tay cho Integration / E2E Tests (nếu có viết `test/*.e2e-spec.ts`)
> This skill does not run E2E or Docker/PostgreSQL. Once the test DB is ready, run:
```powershell
npm.cmd run test:e2e
```
```
