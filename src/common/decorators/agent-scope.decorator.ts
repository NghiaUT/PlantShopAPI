import { type CustomDecorator, SetMetadata } from '@nestjs/common';
import { type AgentScope as AgentScopeEnum } from '../enums/database.enums';

export const AGENT_SCOPE_KEY = 'agentScope';

/**
 * Kiểu giá trị scope hợp lệ cho decorator `@AgentScope(...)` (`T-403`, `FR-030`, `BR-031`, `ADR-015`).
 * Chấp nhận cả enum `AgentScope.READ` lẫn string literal `'read' | 'plan' | 'order'`.
 */
export type AgentScopeValue = AgentScopeEnum | `${AgentScopeEnum}`;

/**
 * Decorator khai báo scope bắt buộc để Agent PAT được phép truy cập route (`T-403`, `BR-031`).
 *
 * Nguyên tắc Default-Deny (`NFR-016`, `ADR-015`):
 * - Mọi route KHÔNG gắn `@AgentScope(...)` tự động từ chối Agent PAT với `403 AGENT_SCOPE_DENIED`.
 * - Các route cấm PAT tuyệt đối (`/auth/*`, `/agent-tokens*`, `POST /reviews`, `/admin/*`,
 *   `/uploads/*`, `/payments/*`) tuyệt đối không gắn decorator này.
 */
export const AgentScope = (scope: AgentScopeValue): CustomDecorator<string> =>
  SetMetadata(AGENT_SCOPE_KEY, scope);
