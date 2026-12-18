# Mẫu Code Skeleton Chuẩn PlantShop API (`scaffold-next-task`)

Mọi file scaffold phải vượt qua `npm.cmd run lint` (`eslint.config.mjs`) và `npm.cmd run build` (`tsconfig.json`: `strict: true`, `strictPropertyInitialization: false`).

---

## 1. Quy tắc ESLint & TypeScript bắt buộc cho Stub

1. **Không dùng `any`** (`@typescript-eslint/no-explicit-any: error`). Nếu chưa cài package, comment out `import` và dùng kiểu tạm an toàn (`unknown` / `Record<string, unknown>`) kèm `// TODO(T-xxx)`.
2. **Tham số chưa dùng trong stub đặt tiền tố `_`** (`@typescript-eslint/no-unused-vars` với `argsIgnorePattern: '^_'`), ví dụ `_dto: CreateCategoryDto`, `_id: string`.
3. **Không dùng `async` nếu thân hàm chỉ `throw new Error('Not implemented')`** (tránh lỗi `@typescript-eslint/require-await` từ `recommendedTypeChecked`). Khi signature cần trả `Promise<T>`, vẫn khai báo `: Promise<T>` bình thường và bỏ `async` cho tới khi bạn viết `await`.
4. **Explicit return type** cho mọi public method trong Service và Controller.
5. **Query Boolean:** Tuyệt đối dùng `@TransformBoolean()` từ `src/common/decorators/transform-boolean.decorator.ts`, **không** dùng `@Type(() => Boolean)`.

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
 * Entity `<Name>` ánh xạ bảng `<table_name>` (`T-xxx`, `docs/architecture/data-model.md`).
 * Lưu ý: TypeORM dùng `SnakeNamingStrategy` nên thuộc tính `camelCase` tự map sang `snake_case`.
 */
@Entity('<table_name>')
export class ExampleEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // TODO(T-xxx): Bổ sung đầy đủ các cột, constraints (unique, nullable, default, length)
  // và relations (@ManyToOne / @OneToMany) khớp với `data-model.md` và migration.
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
 * DTO đầu vào cho <endpoint> (`T-xxx`, `FR-xxx`).
 */
export class CreateExampleDto {
  @ApiProperty({ example: 'Cây Nội Thất', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'Mô tả ngắn', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  // TODO(T-xxx): Rà soát lại validation decorators & Swagger @ApiProperty theo `api-specification.md`.
  // Lưu ý: Nếu có query boolean (isActive, isPetFriendly...), dùng @TransformBoolean(), KHÔNG dùng @Type(() => Boolean).
}
```

---

## 4. Service & Pure Service Skeleton (`<name>.service.ts`)

```typescript
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExampleEntity } from './entities/example.entity';
// TODO(T-xxx): Import ERROR_CODES và AppException khi triển khai xử lý lỗi nghiệp vụ.

/**
 * Service quản lý <domain> (`T-xxx`, `FR-xxx`, `BR-xxx`).
 */
@Injectable()
export class ExampleService {
  constructor(
    @InjectRepository(ExampleEntity)
    private readonly exampleRepository: Repository<ExampleEntity>,
  ) {}

  /**
   * <Mô tả ngắn gọn nhiệm vụ của method>.
   */
  create(_input: unknown): Promise<ExampleEntity> {
    // TODO(T-xxx):
    // 1. Validate nghiệp vụ & chuẩn hóa dữ liệu (BR-xxx).
    // 2. Xử lý persistence / transaction (nếu có) và bắt PG error code (vd '23505') -> AppException (ERROR_CODES.xxx).
    // 3. Trả về kết quả đúng kiểu đã khai báo.
    throw new Error('Not implemented');
  }
}
```

> **Lưu ý cho Pure Domain Services (`T-112`, `T-113`):** Không inject `@InjectRepository` hoặc `DataSource` vào constructor; chỉ giữ class `@Injectable()` thuần túy để unit test table-driven chạy không cần DB.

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
 * Controller cho <domain> (`T-xxx`, `FR-xxx`).
 */
@ApiTags('<Domain>')
@Controller('<route-prefix>')
export class ExampleController {
  constructor(private readonly exampleService: ExampleService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: '<Mô tả endpoint public>' })
  findAll(): Promise<unknown[]> {
    // TODO(T-xxx): Gọi service và bổ sung @ApiOkResponse({ type: ... }).
    throw new Error('Not implemented');
  }

  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @Post()
  @ApiOperation({ summary: '<Mô tả endpoint admin>' })
  create(@Body() _dto: CreateExampleDto): Promise<unknown> {
    // TODO(T-xxx): Truyền _dto vào service, bổ sung @ApiCreatedResponse & @ApiConflictResponse/@ApiBadRequestResponse.
    throw new Error('Not implemented');
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: '<Mô tả endpoint theo UUID>' })
  findOne(@Param('id', AppParseUUIDPipe) _id: string): Promise<unknown> {
    // TODO(T-xxx): Gọi service theo _id (đã validate UUID bởi AppParseUUIDPipe).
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
    it.todo('nên tạo mới thành công khi dữ liệu hợp lệ (FR-xxx)');
    it.todo('nên ném 409 khi trùng khóa nghiệp vụ (BR-xxx)');
  });

  // TODO(T-xxx): Bổ sung thêm các case từ Acceptance Criteria và docs/planning/test-plan.md.
});
```

---

## 8. Mẫu comment cho thư viện ngoài chưa cài (`package.json`)

```typescript
// TODO(T-xxx): Chạy `npm.cmd install <package>` rồi mở comment dòng import bên dưới:
// import { SomeHelper } from '<package>';
```

---

## 9. Mẫu Mở rộng Module/Method Có Sẵn (In-Place Extension)

Áp dụng cho các task mở rộng sâu module đã có (`T-206`, `T-301`, `T-302`, `T-303`) để giữ `npm.cmd test` pass xanh toàn repo:

### 9.1. Inline `// TODO(T-xxx)` Hook + Helper Stub riêng

```typescript
// Bên trong method đang chạy (vd OrdersService.createOrder):
// Giữ nguyên 100% logic nhánh cũ (COD) đang pass test!
// TODO(T-206): Nếu dto.paymentMethod === PaymentMethod.VNPAY:
// 1. Sau khi khóa FOR UPDATE dòng users, kiểm tra tối đa 2 đơn VNPAY PENDING/UNPAID (BR-018 -> 409 TOO_MANY_PENDING_PAYMENTS).
// 2. Sinh vnpTxnRef 32 hex & paymentExpiresAt = createdAt + 15m, gọi this.buildVnpayPaymentUrl(...) trả paymentUrl 1 lần duy nhất.

/**
 * Helper stub cho luồng mở rộng tách biệt (`T-206`, `BR-019`).
 */
private buildVnpayPaymentUrl(_order: Order): string {
  // TODO(T-206): Xây dựng query VNPay theo Asia/Ho_Chi_Minh (GMT+7) và ký HMAC-SHA512.
  throw new Error('Not implemented');
}
```

### 9.2. Cập nhật Constructor & `createServiceHarness()` cho dependency đã cài/nội bộ

```typescript
// Trong *.service.ts (chỉ với dependency đã cài hoặc service/repo nội bộ):
constructor(
  // ... các dependency cũ giữ nguyên thứ tự
  private readonly configService: ConfigService, // thêm ở cuối để ít ảnh hưởng nhất
) {}

// Trong *.service.spec.ts -> createServiceHarness():
const configService = {
  get: jest.fn(),
  getOrThrow: jest.fn(),
} as unknown as ConfigService;
const service = new OrdersService(/* ...deps cũ, */ configService);
```

### 9.3. Chuyển test chặn tạm P1/P2 bị thay thế sang `it.todo(...)`

```typescript
// Chỉ áp dụng cho test cũ đang assert nhánh chặn tạm P1/P2 mà task này vừa mở khóa.
// TUYỆT ĐỐI không chuyển test của luồng đang hoạt động (COD, trừ kho, auth...).
// TODO(T-206): Thay test chặn tạm VNPAY ở P1 bằng test luồng tạo đơn VNPAY thật:
it.todo('nên tạo đơn VNPAY với vnpTxnRef 32 hex, paymentExpiresAt +15m và trả paymentUrl (FR-016, BR-018)');
```
