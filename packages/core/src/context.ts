import type { TenantDb } from '@atalaya/db';
import { check, type Permission, type Role } from './rbac';
import { DomainError } from './lib/errors';

export interface ActorInfo {
  id: string;
  email: string;
  name: string | null;
  isPlatformAdmin: boolean;
}

export interface OrgInfo {
  id: string;
  name: string;
  slug: string;
  timezone: string;
}

/** Contexto de una petición autenticada dentro de una organización. */
export interface RequestContext {
  user: ActorInfo;
  organization: OrgInfo;
  membership: { id: string; role: Role };
  db: TenantDb;
  ip?: string | null;
  userAgent?: string | null;
}

export function requirePermission(
  ctx: Pick<RequestContext, 'membership'>,
  permission: Permission,
): void {
  const res = check(ctx.membership.role, permission);
  if (!res.allowed) {
    throw new DomainError('forbidden', `Permiso requerido: ${permission}`, {
      permission,
      requiredRoles: res.requiredRoles,
    });
  }
}
