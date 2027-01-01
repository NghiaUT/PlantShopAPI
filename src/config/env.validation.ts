import { plainToInstance, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  validateSync,
  type ValidationError,
} from 'class-validator';
import { TransformBoolean } from '../common/decorators/transform-boolean.decorator';

const HTTP_URL_VALIDATION_OPTIONS = {
  protocols: ['http', 'https'],
  require_tld: false,
  require_protocol: true,
  require_valid_protocol: true,
};

/**
 * Schema validate biến môi trường khi ứng dụng khởi động (T-101 / NFR-015).
 *
 *
 * 1. Phase 1 — Bắt buộc khi boot (`@IsNotEmpty()`):
 *    - `NODE_ENV`: `@IsOptional() @IsIn(['development', 'production', 'test'])` (mặc định `'development'`)
 *    - `PORT`: `@Type(() => Number) @IsInt() @Min(1) @Max(65535)` (mặc định `3000`)
 *    - `TZ`: `@IsOptional() @IsString() @IsNotEmpty()` (mặc định `'Asia/Ho_Chi_Minh'`)
 *    - `DATABASE_URL`: `@IsString() @IsNotEmpty()`
 *    - `CORS_ORIGINS`: `@IsOptional() @IsString()` (mặc định `'*'`)
 *    - `AUTO_SEED`: QUAN TRỌNG — KHÔNG dùng `@Type(() => Boolean)` vì chuỗi `'false'` sẽ bị ép thành `true`.
 *      Dùng `@IsOptional() @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value)) @IsBoolean()` (mặc định `false`).
 *    - `JWT_ACCESS_SECRET`: `@IsString() @IsNotEmpty()`
 *    - `JWT_REFRESH_SECRET`: `@IsString() @IsNotEmpty()`
 *    - `JWT_ACCESS_EXPIRES`: `@IsString() @IsNotEmpty()` (ví dụ `'15m'`)
 *    - `JWT_REFRESH_EXPIRES`: `@IsString() @IsNotEmpty()` (ví dụ `'1d'`)
 *    - `PUBLIC_BASE_URL`: `@IsString() @IsNotEmpty()`
 *    - `UPLOAD_DIR`: `@IsString() @IsNotEmpty()`
 *
 * 2. Phase 2 — VNPay Sandbox (Bắt buộc khi boot từ P2):
 *    - `VNP_TMN_CODE: string` (`@IsString() @IsNotEmpty()`)
 *    - `VNP_HASH_SECRET: string` (`@IsString() @IsNotEmpty()`)
 *    - `VNP_URL: string` (`@IsString() @IsNotEmpty()`)
 *    - `VNP_RETURN_URL: string` (`@IsString() @IsNotEmpty()`)
 *
 * 3. Phase 3 — Google OAuth 2.0 & Mailpit SMTP (để `@IsOptional()` ở Phase 1–2):
 *    - `SMTP_HOST?: string` (`@IsOptional() @IsString()`)
 *    - `SMTP_PORT?: number` (`@IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(65535)`)
 *    - `GOOGLE_CLIENT_ID?: string` (`@IsOptional() @IsString()`)
 *
 * 4. Phase 4 — Agent-Native Web & Standalone MCP (`T-401` / `NFR-016`, `NFR-021`, `BR-030`, `ADR-017`):
 *    - `FRONTEND_BASE_URL`: URL gốc của Web Frontend (mặc định `'http://localhost:5173'`)
 *    - `MCP_PUBLIC_URL`: URL công khai của MCP Streamable HTTP endpoint (mặc định `'http://localhost:3001/mcp'`)
 *    - `AGENT_TOKEN_RATE_LIMIT_PER_MINUTE`: ngưỡng req/phút/tokenId cho Agent PAT (mặc định `60`, `>= 1`)
 *    - `AGENT_DEFAULT_MAX_ORDERS_PER_DAY`: mặc định hạn mức số đơn/ngày của PAT `order` (mặc định `3`, `>= 1`)
 *    - `AGENT_HARD_MAX_ORDERS_PER_DAY`: trần cứng số đơn/ngày của PAT `order` (mặc định `10`, `>= AGENT_DEFAULT_MAX_ORDERS_PER_DAY`)
 *    - `AGENT_DEFAULT_MAX_ORDER_SUBTOTAL`: mặc định hạn mức subtotal (VND) của PAT `order` (mặc định `2000000`, `>= 1000`)
 *    - `AGENT_HARD_MAX_ORDER_SUBTOTAL`: trần cứng subtotal (VND) của PAT `order` (mặc định `5000000`, `>= AGENT_DEFAULT_MAX_ORDER_SUBTOTAL`)
 */
export class EnvironmentVariables {
  @IsOptional()
  @IsIn(['development', 'production', 'test'])
  NODE_ENV: string = 'development';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  TZ: string = 'Asia/Ho_Chi_Minh';

  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

  @IsOptional()
  @IsString()
  CORS_ORIGINS: string = '*';

  @IsOptional()
  @TransformBoolean()
  @IsBoolean()
  AUTO_SEED: boolean = false;

  @IsString()
  @IsNotEmpty()
  JWT_ACCESS_SECRET: string;

  @IsString()
  @IsNotEmpty()
  JWT_REFRESH_SECRET: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d+(ms|s|m|h|d|w|y)?$/)
  JWT_ACCESS_EXPIRES: string = '15m';

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d+(ms|s|m|h|d|w|y)?$/)
  JWT_REFRESH_EXPIRES: string = '1d';

  @IsString()
  @IsNotEmpty()
  PUBLIC_BASE_URL: string;

  @IsString()
  @IsNotEmpty()
  UPLOAD_DIR: string;

  // Phase 2 - VNPAY Sandbox
  @IsString()
  @IsNotEmpty()
  VNP_TMN_CODE: string;

  @IsString()
  @IsNotEmpty()
  VNP_HASH_SECRET: string;

  @IsString()
  @IsNotEmpty()
  VNP_URL: string;

  @IsString()
  @IsNotEmpty()
  VNP_RETURN_URL: string;

  // Phase 3 - Google OAuth 2.0 & Mailpit SMTP
  @IsOptional()
  @IsString()
  SMTP_HOST?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  SMTP_PORT?: number;

  @IsOptional()
  @IsString()
  GOOGLE_CLIENT_ID?: string;

  // Phase 4 - Agent-Native Web & Standalone MCP (T-401 / NFR-016, NFR-021, BR-030, ADR-017)
  @IsOptional()
  @IsString()
  @IsUrl(HTTP_URL_VALIDATION_OPTIONS)
  FRONTEND_BASE_URL: string = 'http://localhost:5173';

  @IsOptional()
  @IsString()
  @IsUrl(HTTP_URL_VALIDATION_OPTIONS)
  MCP_PUBLIC_URL: string = 'http://localhost:3001/mcp';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  AGENT_TOKEN_RATE_LIMIT_PER_MINUTE: number = 60;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  AGENT_DEFAULT_MAX_ORDERS_PER_DAY: number = 3;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  AGENT_HARD_MAX_ORDERS_PER_DAY: number = 10;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000)
  AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: number = 2_000_000;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000)
  AGENT_HARD_MAX_ORDER_SUBTOTAL: number = 5_000_000;
}

/**
 * Chuyển danh sách `ValidationError` thành thông báo lỗi dễ đọc khi boot thất bại.
 */
export function formatValidationErrors(errors: ValidationError[]): string {
  // ghép thành mảng thông báo lỗi chi tiết với property và constraints
  return errors
    .map((error) => {
      const constraints = Object.values(error.constraints ?? {});
      return `- ${error.property}: ${constraints.join(', ')}`;
    })
    .join('\n');
}

/**
 * Hàm validate được truyền vào `ConfigModule.forRoot({ validate: validateEnv })`.
 */
export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  // 1. Dùng `plainToInstance(EnvironmentVariables, config, { enableImplicitConversion: false })`
  //    (giữ `enableImplicitConversion: false` để tránh bug ép boolean).
  // 2. Gọi `validateSync(validatedConfig, { skipMissingProperties: false })`.
  // 3. Nếu `errors.length > 0`, gọi `formatValidationErrors(errors)` và `throw new Error(...)`
  //    để ứng dụng dừng ngay lúc boot với thông báo rõ ràng.
  // 4. Trả về `validatedConfig`.
  const sanitizedConfig = Object.fromEntries(
    Object.entries(config).filter(([, value]) => value !== '' && value !== undefined),
  );
  const validatedConfig = plainToInstance(EnvironmentVariables, sanitizedConfig, {
    enableImplicitConversion: false,
  });
  const errors = validateSync(validatedConfig, { skipMissingProperties: false });
  if (errors && errors.length > 0) {
    const errMessage = formatValidationErrors(errors);
    throw new Error(errMessage);
  }
  if (validatedConfig.JWT_ACCESS_SECRET === validatedConfig.JWT_REFRESH_SECRET)
    throw new Error('JWT access and refresh secret must be distinguished');
  if (
    validatedConfig.AGENT_DEFAULT_MAX_ORDERS_PER_DAY > validatedConfig.AGENT_HARD_MAX_ORDERS_PER_DAY
  ) {
    throw new Error(
      'AGENT_DEFAULT_MAX_ORDERS_PER_DAY must not exceed AGENT_HARD_MAX_ORDERS_PER_DAY',
    );
  }
  if (
    validatedConfig.AGENT_DEFAULT_MAX_ORDER_SUBTOTAL > validatedConfig.AGENT_HARD_MAX_ORDER_SUBTOTAL
  ) {
    throw new Error(
      'AGENT_DEFAULT_MAX_ORDER_SUBTOTAL must not exceed AGENT_HARD_MAX_ORDER_SUBTOTAL',
    );
  }
  return validatedConfig;
}
