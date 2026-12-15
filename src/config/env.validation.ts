import { plainToInstance, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  validateSync,
  type ValidationError,
} from 'class-validator';
import { TransformBoolean } from '../common/decorators/transform-boolean.decorator';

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
 * 2. Phase 2 — VNPay Sandbox (để `@IsOptional()` ở Phase 1):
 *    - `VNP_TMN_CODE?: string` (`@IsOptional() @IsString()`)
 *    - `VNP_HASH_SECRET?: string` (`@IsOptional() @IsString()`)
 *    - `VNP_URL?: string` (`@IsOptional() @IsString()`)
 *    - `VNP_RETURN_URL?: string` (`@IsOptional() @IsString()`)
 *
 * 3. Phase 3 — Google OAuth 2.0 & Mailpit SMTP (để `@IsOptional()` ở Phase 1–2):
 *    - `SMTP_HOST?: string` (`@IsOptional() @IsString()`)
 *    - `SMTP_PORT?: number` (`@IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(65535)`)
 *    - `GOOGLE_CLIENT_ID?: string` (`@IsOptional() @IsString()`)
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
  @IsOptional()
  @IsString()
  VNP_TMN_CODE?: string;

  @IsOptional()
  @IsString()
  VNP_HASH_SECRET?: string;

  @IsOptional()
  @IsString()
  VNP_URL?: string;

  @IsOptional()
  @IsString()
  VNP_RETURN_URL?: string;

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
    Object.entries(config).filter(([, value]) => value !== ''),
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
  return validatedConfig;
}
