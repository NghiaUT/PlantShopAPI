import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { UserRole } from '../enums/database.enums';

/**
 * Payload JWT stateless được `JwtAuthGuard` (triển khai ở `T-106`)
 * xác thực và gắn vào `request.user`.
 */
export interface JwtUserPayload {
  sub: string;
  email: string;
  role: UserRole;
}

/**
 * Kiểu Request đã được gắn `user` sau khi đi qua `JwtAuthGuard`.
 */
export interface AuthenticatedRequest {
  user?: JwtUserPayload;
}

/**
 * Hàm thuần trích xuất thông tin người dùng hiện tại từ `ExecutionContext`.
 * Tách riêng để dễ unit test độc lập với decorator NestJS.
 */
export function extractCurrentUser(
  data: keyof JwtUserPayload | undefined,
  ctx: ExecutionContext,
): JwtUserPayload | JwtUserPayload[keyof JwtUserPayload] | undefined {
  const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
  const user = request.user;
  return data ? user?.[data] : user;
}

/**
 * Parameter decorator lấy toàn bộ `JwtUserPayload` hoặc một trường cụ thể (`sub`, `email`, `role`)
 * từ `request.user`.
 */
export const CurrentUser = createParamDecorator(extractCurrentUser);
