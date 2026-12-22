# Standard PlantShop API Code Skeletons (`scaffold-next-task`)

Every scaffolded file must pass `npm.cmd run lint` (`eslint.config.mjs`) and `npm.cmd run build` (`tsconfig.json`: `strict: true`, `strictPropertyInitialization: false`).

---

## 1. Mandatory ESLint & TypeScript Rules for Stubs

1. **Forbid `any`** (`@typescript-eslint/no-explicit-any: error`). If a package is not installed yet, comment out the `import` and use a safe temporary type (`unknown` / `Record<string, unknown>`) with `// TODO(T-xxx)`.
2. **Prefix unused stub parameters with `_`** (`@typescript-eslint/no-unused-vars` with `argsIgnorePattern: '^_'`), e.g., `_dto: CreateCategoryDto`, `_id: string`.
3. **Do not use `async` if the body only throws `new Error('Not implemented')`** (avoids `@typescript-eslint/require-await` from `recommendedTypeChecked`). When the signature must return `Promise<T>`, keep `: Promise<T>` and omit `async` until `await` is added.
4. **Explicit return types** on all public Service and Controller methods.
5. **Query Booleans:** Always use `@TransformBoolean()` from `src/common/decorators/transform-boolean.decorator.ts`; **never** use `@Type(() => Boolean)`.

---

## 2. Entity Skeleton (`entities/<name>.entity.ts`)

```typescript
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Entity `<Name>` mapping table `<table_name>` (`T-xxx`, `docs/architecture/data-model.md`).
 * Note: TypeORM uses `SnakeNamingStrategy`, so `camelCase` properties map automatically to `snake_case`.
 */
@Entity('<table_name>')
export class ExampleEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // TODO(T-xxx): Add all columns, constraints (unique, nullable, default, length),
  // and relations (@ManyToOne / @OneToMany) matching `data-model.md` and migrations.
  @Column({ type: 'varchar', length: 120 })
  name: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
```

---

## 3. DTO Skeleton (`dto/<action>.dto.ts`)

```typescript
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Input DTO for <endpoint> (`T-xxx`, `FR-xxx`).
 */
export class CreateExampleDto {
  @ApiProperty({ example: 'Cây Nội Thất', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'Short description', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  // TODO(T-xxx): Review validation decorators & Swagger @ApiProperty per `api-specification.md`.
  // Note: For query booleans (isActive, isPetFriendly...), use @TransformBoolean(), NEVER @Type(() => Boolean).
}
```

---

## 4. Service & Pure Service Skeleton (`<name>.service.ts`)

```typescript
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExampleEntity } from './entities/example.entity';
// TODO(T-xxx): Import ERROR_CODES and AppException when implementing business error handling.

/**
 * Service managing <domain> (`T-xxx`, `FR-xxx`, `BR-xxx`).
 */
@Injectable()
export class ExampleService {
  constructor(
    @InjectRepository(ExampleEntity)
    private readonly exampleRepository: Repository<ExampleEntity>,
  ) {}

  /**
   * <Short description of method responsibility>.
   */
  create(_input: unknown): Promise<ExampleEntity> {
    // TODO(T-xxx):
    // 1. Validate business rules & normalize input (BR-xxx).
    // 2. Handle persistence / transaction (if any) and catch PG error codes (e.g., '23505') -> AppException (ERROR_CODES.xxx).
    // 3. Return result matching the declared return type.
    throw new Error('Not implemented');
  }
}
```

> **Note for Pure Domain Services (`T-112`, `T-113`):** Do not inject `@InjectRepository` or `DataSource` into the constructor; keep it a pure `@Injectable()` class so table-driven unit tests run without a DB.

---

## 5. Controller Skeleton (`<name>.controller.ts`)

```typescript
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { CreateExampleDto } from './dto/create-example.dto';
import { ExampleService } from './example.service';

/**
 * Controller for <domain> (`T-xxx`, `FR-xxx`).
 */
@ApiTags('<Domain>')
@Controller('<route-prefix>')
export class ExampleController {
  constructor(private readonly exampleService: ExampleService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: '<Public endpoint summary>' })
  findAll(): Promise<unknown[]> {
    // TODO(T-xxx): Call service and add @ApiOkResponse({ type: ... }).
    throw new Error('Not implemented');
  }

  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @Post()
  @ApiOperation({ summary: '<Admin endpoint summary>' })
  create(@Body() _dto: CreateExampleDto): Promise<unknown> {
    // TODO(T-xxx): Pass _dto to service, add @ApiCreatedResponse & @ApiConflictResponse/@ApiBadRequestResponse.
    throw new Error('Not implemented');
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: '<UUID endpoint summary>' })
  findOne(@Param('id', AppParseUUIDPipe) _id: string): Promise<unknown> {
    // TODO(T-xxx): Call service with _id (already UUID-validated by AppParseUUIDPipe).
    throw new Error('Not implemented');
  }
}
```

---

## 6. Module Skeleton (`<name>.module.ts`)

```typescript
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ExampleEntity } from './entities/example.entity';
import { ExampleController } from './example.controller';
import { ExampleService } from './example.service';

@Module({
  imports: [TypeOrmModule.forFeature([ExampleEntity])],
  controllers: [ExampleController],
  providers: [ExampleService],
  exports: [ExampleService],
})
export class ExampleModule {}
```

---

## 7. Unit Test Skeleton (`<name>.service.spec.ts`)

```typescript
describe('ExampleService (T-xxx)', () => {
  describe('create', () => {
    it.todo('should create successfully when input is valid (FR-xxx)');
    it.todo('should throw 409 on duplicate business key (BR-xxx)');
  });

  // TODO(T-xxx): Add remaining cases from Acceptance Criteria and docs/planning/test-plan.md.
});
```

---

## 8. Comment Pattern for Uninstalled External Packages (`package.json`)

```typescript
// TODO(T-xxx): Run `npm.cmd install <package>` then uncomment the import below:
// import { SomeHelper } from '<package>';
```

---

## 9. In-Place Extension Patterns for Existing Modules/Methods

Applies to tasks deeply extending existing modules (`T-206`, `T-301`, `T-302`, `T-303`) to keep `npm.cmd test` green across the repo:

### 9.1. Inline `// TODO(T-xxx)` Hook + Separate Helper Stub

```typescript
// Inside an active method (e.g., OrdersService.createOrder):
// Keep 100% of passing legacy (COD) logic intact!
// TODO(T-206): If dto.paymentMethod === PaymentMethod.VNPAY:
// 1. After locking the users row FOR UPDATE, enforce max 2 PENDING/UNPAID VNPAY orders (BR-018 -> 409 TOO_MANY_PENDING_PAYMENTS).
// 2. Generate 32-char hex vnpTxnRef & paymentExpiresAt = createdAt + 15m, call this.buildVnpayPaymentUrl(...) to return paymentUrl once.

/**
 * Helper stub for a separate extension flow (`T-206`, `BR-019`).
 */
private buildVnpayPaymentUrl(_order: Order): string {
  // TODO(T-206): Build VNPay query in Asia/Ho_Chi_Minh (GMT+7) and sign with HMAC-SHA512.
  throw new Error('Not implemented');
}
```

### 9.2. Updating Constructor & `createServiceHarness()` for Installed/Internal Dependencies

```typescript
// In *.service.ts (only for already-installed packages or internal services/repos):
constructor(
  // ... keep existing dependencies in the same order
  private readonly configService: ConfigService, // append at the end to minimize impact
) {}

// In *.service.spec.ts -> createServiceHarness():
const configService = {
  get: jest.fn(),
  getOrThrow: jest.fn(),
} as unknown as ConfigService;
const service = new OrdersService(/* ...existing deps, */ configService);
```

### 9.3. Converting Replaced P1/P2 Temporary Guard Tests to `it.todo(...)`

```typescript
// Applies ONLY to old tests asserting a temporary P1/P2 guard that this task unlocks.
// NEVER convert tests of active flows (COD, stock deduction, auth...).
// TODO(T-206): Replace P1 VNPAY temporary guard test with real VNPAY order creation tests:
it.todo('should create VNPAY order with 32-hex vnpTxnRef, paymentExpiresAt +15m, and one-time paymentUrl (FR-016, BR-018)');
```
