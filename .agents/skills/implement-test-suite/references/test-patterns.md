# Mẫu Viết Test Chuẩn PlantShop API (`implement-test-suite`)

Tất cả file test (`src/**/*.spec.ts`, `test/**/*.ts`) đều bị kiểm tra bởi `eslint.config.mjs` (`@typescript-eslint/no-explicit-any: error`, `recommendedTypeChecked`, `prettier/prettier`).

---

## 1. Helper kiểm tra `AppException` chuẩn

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

## 2. Kiểm tra Metadata Entity & Validation DTO

```typescript
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { getMetadataArgsStorage } from 'typeorm';

// Entity metadata
const columns = getMetadataArgsStorage().columns.filter((c) => c.target === MyEntity);
const columnMap = new Map(columns.map((c) => [c.propertyName, c]));
expect(columnMap.get('slug')?.options.unique).toBe(true);

// DTO validation & transform (không cần HTTP server)
const dto = plainToInstance(MyQueryDto, { isActive: 'false' });
expect(dto.isActive).toBe(false);
expect(validateSync(dto)).toHaveLength(0);
```

---

## 3. Table-Driven Unit Test (`it.each`) cho Pure Services & Utils

```typescript
describe('OrderPricingService (BR-002..BR-007)', () => {
  const service = new OrderPricingService();

  it.each([
    { name: 'miễn ship khi subtotal >= 500k dù có PLANT LARGE', subtotal: 500_000, hasLargePlant: true, expectedShip: 0 },
    { name: 'phí cơ bản 30k khi subtotal < 500k', subtotal: 300_000, hasLargePlant: false, expectedShip: 30_000 },
    { name: 'phụ thu +20k tối đa 1 lần cho PLANT LARGE', subtotal: 300_000, hasLargePlant: true, expectedShip: 50_000 },
  ])('$name', ({ subtotal, hasLargePlant, expectedShip }) => {
    // assert kết quả tường minh
  });
});
```

---

## 4. Mock TypeORM Repository, `QueryFailedError` & `DataSource.transaction`

```typescript
import { QueryFailedError, type DataSource, type EntityManager, type Repository } from 'typeorm';

// Typed mock repository — không dùng `any`
const save = jest.fn();
const repo = { save } as unknown as Repository<MyEntity>;

// Giả lập lỗi PostgreSQL unique violation (23505) hoặc FK restrict (23503)
const pgError = new QueryFailedError('INSERT ...', [], Object.assign(new Error('dup'), { code: '23505' }));
save.mockRejectedValueOnce(pgError);

// Giả lập DataSource.transaction chạy callback với mock EntityManager
const transaction = jest.fn(async <T>(cb: (manager: EntityManager) => Promise<T>): Promise<T> => {
  return cb(mockManager);
});
const dataSource = { transaction } as unknown as DataSource;
```

---

## 5. Kiểm tra Metadata & Delegation của Controller

```typescript
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';

const descriptor = Object.getOwnPropertyDescriptor(MyController.prototype, 'create');
expect(Reflect.getMetadata(ROLES_KEY, descriptor?.value as object)).toEqual([UserRole.ADMIN]);
expect(Reflect.getMetadata(IS_PUBLIC_KEY, descriptor?.value as object)).toBeUndefined();
```

---

## 6. Quy ước cho Integration / E2E Test (`test/*.e2e-spec.ts`)

- Dùng `Test.createTestingModule({ imports: [AppModule] })`, áp dụng đúng global prefix/pipes/interceptors/filters như `src/main.ts` để test sát runtime thật.
- Kịch bản concurrency (`IT-01`..`IT-04`) luôn dùng `Promise.all([...])` và khẳng định cả HTTP status lẫn trạng thái cuối trong DB.
- Dọn dữ liệu tạo ra trong `beforeEach`/`afterAll` để test chạy lặp ổn định.
- **Nhắc lại:** Chỉ viết, format, lint & type-check — **KHÔNG tự chạy `npm.cmd run test:e2e`**.

---

## 7. Mẫu báo cáo kết quả (Bước 6)

```markdown
## Kết quả Implement Test Suite — `<T-xxx / module / file>`

### 1. File test đã tạo / cập nhật
- `src/modules/.../*.spec.ts` *(cập nhật — thay X `it.todo`, thêm Y test cases)*
- `test/...e2e-spec.ts` *(tạo mới — CHƯA chạy, cần PostgreSQL/Docker)* *(nếu có)*
- **Context đã tra cứu (Progressive Discovery):**
  - *Docs:* `<file (section)>` (vd `test-plan.md (2.4)`, `business-rules.md (BR-008)`)
  - *Code:* `<các file production đã inspect>`

### 2. Nhóm test case đã bao phủ (theo `test-plan.md`)
- **Entity / DTO:** ...
- **Pure Service / Utils (`it.each`):** ...
- **Service (happy path, `ERROR_CODES`, transaction/edge cases):** ...
- **Controller (auth metadata & delegation):** ...
- **Integration / E2E (chỉ viết code):** ... *(nếu có)*

### 3. Kiểm chứng thực tế (Targeted trên file test thay đổi)
- `prettier --write <changed-test-files>`: Pass / Fail
- `eslint <changed-test-files>`: Pass (`0 errors, 0 warnings`) / Fail
- `npx.cmd tsc --noEmit`: Pass / Bỏ qua (không sửa `test/**/*.ts`)
- `jest <target-spec-files>`: `X passed, Y total` suites; `A passed, B total` tests *(hoặc Bỏ qua nếu chỉ viết E2E)*
- `build` & full `test:cov`: Bỏ qua ở bước này (không sửa production `src/`; coverage gate `>= 70%` chạy 1 lần chốt ở `validate-current-task`)

### 4. Bug phát hiện trong `src/` (nếu có)
- Không có. *(Hoặc liệt kê: `file:line` — đặc tả yêu cầu X nhưng code đang trả Y; test đang fail đúng đặc tả để chờ bạn sửa `src/`.)*

### 5. Lệnh chạy tay cho Integration / E2E Tests (nếu có viết `test/*.e2e-spec.ts`)
> Skill không tự chạy E2E hoặc Docker/PostgreSQL. Khi DB test đã sẵn sàng, hãy chạy:
```powershell
npm.cmd run test:e2e
```
```
