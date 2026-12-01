import type { MemberRole } from '@atalaya/db';

export const ROLES = [
  'owner',
  'admin',
  'editor',
  'viewer',
  'sales',
  'consultant',
  'auditor',
] as const satisfies readonly MemberRole[];
export type Role = (typeof ROLES)[number];

const ALL: Role[] = [...ROLES];
const MANAGERS: Role[] = ['owner', 'admin'];
const WRITERS: Role[] = ['owner', 'admin', 'editor'];
const INTERNAL_READERS: Role[] = ['owner', 'admin', 'editor', 'viewer', 'consultant'];

/**
 * Matriz declarativa de permisos `recurso:acción` → roles.
 * La usan el servidor (requirePermission) y la UI (botones deshabilitados con motivo).
 */
export const PERMISSIONS = {
  'organization:read': ALL,
  'organization:update': MANAGERS,
  'plan:manage': ['owner'],
  'members:read': INTERNAL_READERS,
  'members:invite': MANAGERS,
  'members:update': MANAGERS,
  'auditLog:read': MANAGERS,
  'integrations:manage': MANAGERS,
  'settings:manage': MANAGERS,
  'onboarding:read': WRITERS,
  'commandCenter:read': INTERNAL_READERS,
  'sgsi:read': INTERNAL_READERS,
  'sgsi:write': WRITERS,
  'activities:review': ['owner', 'admin', 'consultant'],
  'activities:approve': MANAGERS,
  'comments:create': ['owner', 'admin', 'editor', 'consultant'],
  'trustReport:read': ['owner', 'admin', 'editor', 'viewer', 'sales'],
  'trustReport:edit': WRITERS,
  'trustReport:share': ['owner', 'admin', 'sales'],
  'audit:read': ['owner', 'admin', 'editor', 'viewer', 'consultant', 'auditor'],
  'audit:export': ['owner', 'admin', 'auditor'],
  'monitoring:read': INTERNAL_READERS,
  'monitoring:manage': MANAGERS,
  'search:use': INTERNAL_READERS,
  'help:read': ALL,
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export interface PermissionCheck {
  allowed: boolean;
  permission: Permission;
  /** Roles que sí tienen el permiso, para explicar al usuario por qué un botón está deshabilitado. */
  requiredRoles: readonly Role[];
}

export function check(role: Role, permission: Permission): PermissionCheck {
  return { allowed: can(role, permission), permission, requiredRoles: PERMISSIONS[permission] };
}

export function permissionsFor(role: Role): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(role, p));
}
