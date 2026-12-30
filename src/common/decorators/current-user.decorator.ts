import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { type AgentScope, UserRole } from '../enums/database.enums';

/**
 * Payload người dùng được `JwtAuthGuard` / `DualAuthGuard` xác thực và gắn vào `request.user`
 * (`T-106`, mở rộng Phase 4 ở `T-403` / `FR-030`).
 */
export interface JwtUserPayload {
  sub: string;
  email: string;
  role: UserRole;
}

/**
 * Thông tin Agent PAT đã xác thực được `DualAuthGuard` gắn trong `request.authContext` (`T-403`, `FR-030`).
 * Không bao giờ chứa `tokenHash` hay raw token (`NFR-016`).
 */
export interface AgentTokenAuthPayload {
  id: string;
  userId: string;
  name: string;
  tokenPrefix: string;
  scopes: AgentScope[];
  allowUsePoints: boolean;
  maxOrdersPerDay: number | null;
  maxOrderSubtotal: number | null;
  shippingReceiverName: string | null;
  shippingPhone: string | null;
  shippingAddress: string | null;
  expiresAt: Date;
  lastUsedAt?: Date | null;
}

/**
 * Ngữ cảnh xác thực gắn vào request sau khi đi qua `DualAuthGuard` (`T-403`, `FR-030`, `ADR-015`).
 */
export type AuthContext = { type: 'JWT' } | { type: 'PAT'; token: AgentTokenAuthPayload };

/**
 * Kiểu Request đã được gắn `user` (và `authContext` ở Phase 4) sau khi đi qua `DualAuthGuard`.
 */
export interface AuthenticatedRequest {
  user?: JwtUserPayload;
  authContext?: AuthContext;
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
 * Hàm thuần trích xuất `AuthContext` (`JWT` hoặc `PAT`) từ `ExecutionContext` (`T-403`, `FR-030`).
 */
export function extractAuthContext(_data: unknown, ctx: ExecutionContext): AuthContext | undefined {
  const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
  return request.authContext;
}

/**
 * Parameter decorator lấy toàn bộ `JwtUserPayload` hoặc một trường cụ thể (`sub`, `email`, `role`)
 * từ `request.user`.
 */
export const CurrentUser = createParamDecorator(extractCurrentUser);

/**
 * Parameter decorator lấy `AuthContext` (`{ type: 'JWT' }` hoặc `{ type: 'PAT', token }`)
 * từ `request.authContext` (`T-403`, `FR-030`).
 */
export const CurrentAuthContext = createParamDecorator(extractAuthContext);
