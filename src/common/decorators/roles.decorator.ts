import { type CustomDecorator, SetMetadata } from '@nestjs/common';
import { UserRole } from '../enums/database.enums';

export const ROLES_KEY = 'roles';

/**
 * Decorator phân quyền theo vai trò (`CUSTOMER`, `ADMIN`) cho `RolesGuard` (`T-106`).
 */
export const Roles = (...roles: UserRole[]): CustomDecorator<string> =>
  SetMetadata(ROLES_KEY, roles);
