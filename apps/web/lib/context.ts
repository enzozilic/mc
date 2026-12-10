import 'server-only';
import { clientIp } from './client-ip';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  DomainError,
  joinOrganizationsByDomain,
  listUserOrganizations,
  resolveMembership,
  touchLastSeen,
  type RequestContext,
  type UserOrganization,
} from '@atalaya/core';
import { forTenant } from '@atalaya/db';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { auth } from '@/auth';
import { ORG_COOKIE } from './session-cookies';

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  isPlatformAdmin: boolean;
}

/** Usuario autenticado o null. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await getSystemPrisma().user.findUnique({ where: { id } });
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    isPlatformAdmin: user.isPlatformAdmin,
  };
});

export const getUserOrganizations = cache(async (userId: string): Promise<UserOrganization[]> =>
  listUserOrganizations(getSystemPrisma(), userId),
);

async function buildContext(user: SessionUser): Promise<RequestContext | 'no-org'> {
  const prisma = getSystemPrisma();
  const jar = await cookies();
  const preferred = jar.get(ORG_COOKIE)?.value;
  let membership = preferred ? await resolveMembership(prisma, user.id, preferred) : null;
  if (!membership) {
    let orgs = await getUserOrganizations(user.id);
    // Primera vez de alguien con correo de un dominio permitido: entra a esa organización.
    if (orgs.length === 0 && (await joinOrganizationsByDomain(prisma, user)) > 0)
      orgs = await listUserOrganizations(prisma, user.id);
    const first = orgs[0];
    if (!first) return 'no-org';
    membership = await resolveMembership(prisma, user.id, first.organizationId);
    if (!membership) return 'no-org';
  }
  const h = await headers();
  const org = membership.organization;
  return {
    user,
    organization: { id: org.id, name: org.name, slug: org.slug, timezone: org.timezone },
    membership: { id: membership.id, role: membership.role },
    db: forTenant({ organizationId: org.id, userId: user.id }),
    ip: clientIp(h),
    userAgent: h.get('user-agent'),
  };
}

const resolveContext = cache(async (): Promise<RequestContext | 'no-session' | 'no-org'> => {
  const user = await getSessionUser();
  if (!user) return 'no-session';
  const ctx = await buildContext(user);
  if (ctx !== 'no-org') await touchLastSeen(ctx).catch(() => undefined);
  return ctx;
});

/** Para páginas: redirige a /login o /setup si corresponde. */
export async function getPageContext(): Promise<RequestContext> {
  const ctx = await resolveContext();
  if (ctx === 'no-session') redirect('/login');
  if (ctx === 'no-org') redirect('/setup');
  return ctx;
}

/** Para route handlers: lanza DomainError (401) en vez de redirigir. */
export async function getApiContext(): Promise<RequestContext> {
  const ctx = await resolveContext();
  if (ctx === 'no-session') throw new DomainError('unauthenticated');
  if (ctx === 'no-org') throw new DomainError('forbidden', 'no_organization');
  return ctx;
}
