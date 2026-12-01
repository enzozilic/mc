import 'server-only';
import { getTranslations } from 'next-intl/server';
import { check, type Permission, type RequestContext } from '@atalaya/core';

/** Devuelve una función permiso → motivo legible (o null si el rol lo permite). */
export async function reasonResolver(ctx: Pick<RequestContext, 'membership'>) {
  const [tr, trules] = await Promise.all([getTranslations('roles'), getTranslations('rules')]);
  return (perm: Permission) => {
    const c = check(ctx.membership.role, perm);
    return c.allowed
      ? null
      : trules('requiresRoles', { roles: c.requiredRoles.map((r) => tr(r)).join(', ') });
  };
}
