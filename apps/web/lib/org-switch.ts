import 'server-only';
import { cookies } from 'next/headers';
import { DomainError, resolveMembership } from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { ORG_COOKIE } from './session-cookies';

/** Cambia la organización activa tras verificar que el usuario tiene membresía vigente. */
export async function switchOrganization(userId: string, organizationId: string) {
  const membership = await resolveMembership(getSystemPrisma(), userId, organizationId);
  if (!membership) throw new DomainError('forbidden', 'not_a_member');
  (await cookies()).set(ORG_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 365,
  });
  return membership;
}
