/**
 * Control de acceso a la plataforma (quién puede iniciar sesión y en qué organización).
 *
 * - El administrador de plataforma crea cada organización y define sus dominios de correo.
 * - Puede entrar: un administrador de plataforma, quien ya tiene una membresía activa, quien
 *   tiene una invitación pendiente, o quien tiene un correo de un dominio permitido.
 * - La primera vez que entra alguien de un dominio permitido se le crea la membresía con el
 *   rol configurado (`domainRole`). Excepción: si la organización aún no tiene ningún miembro
 *   activo propio (los administradores de plataforma no cuentan), esa primera persona queda
 *   como propietaria para que gestione los permisos del resto.
 * - El administrador de plataforma puede entrar a cualquier organización (queda auditado).
 *
 * `AUTH_OPEN_REGISTRATION=true` desactiva la restricción (solo pruebas E2E/desarrollo).
 */
import { z } from 'zod';
import type { SystemPrisma } from '@atalaya/db/unsafe';
import { DomainError } from '../lib/errors';
import { emailDomainsSchema } from '../schemas';
import { ROLES } from '../rbac/permissions';

export const openRegistration = () => process.env.AUTH_OPEN_REGISTRATION === 'true';

/** Correos que son administradores de plataforma por configuración (PLATFORM_ADMIN_EMAILS). */
export function platformAdminEmails(): Set<string> {
  return new Set(
    (process.env.PLATFORM_ADMIN_EMAILS ?? '')
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function emailDomain(email: string): string {
  return email.trim().toLowerCase().split('@').pop() ?? '';
}

/** Organizaciones (no eliminadas) que aceptan el dominio del correo. */
export async function organizationsForEmailDomain(prisma: SystemPrisma, email: string) {
  const domain = emailDomain(email);
  if (!domain) return [];
  return prisma.organization.findMany({
    where: { deletedAt: null, allowedDomains: { has: domain } },
    select: { id: true, name: true, domainRole: true },
    orderBy: { name: 'asc' },
  });
}

/** ¿Este correo puede iniciar sesión o registrarse? */
export async function isEmailAllowed(prisma: SystemPrisma, rawEmail: string): Promise<boolean> {
  if (openRegistration()) return true;
  const email = rawEmail.trim().toLowerCase();
  if (!email.includes('@')) return false;
  if (platformAdminEmails().has(email)) return true;
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      isPlatformAdmin: true,
      memberships: {
        where: { status: 'active', organization: { deletedAt: null } },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (user?.isPlatformAdmin || (user?.memberships.length ?? 0) > 0) return true;
  const invite = await prisma.invitation.findFirst({
    where: {
      email: { equals: email, mode: 'insensitive' },
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });
  if (invite) return true;
  return (await organizationsForEmailDomain(prisma, email)).length > 0;
}

/** Marca como administrador de plataforma a quien esté en PLATFORM_ADMIN_EMAILS. */
export async function syncPlatformAdmin(prisma: SystemPrisma, user: { id: string; email: string }) {
  if (!platformAdminEmails().has(user.email.toLowerCase())) return false;
  await prisma.user.updateMany({
    where: { id: user.id, isPlatformAdmin: false },
    data: { isPlatformAdmin: true },
  });
  return true;
}

/**
 * Da membresía en las organizaciones cuyo dominio coincide con el correo del usuario
 * (solo si aún no tiene una ahí, ni siquiera suspendida o eliminada). Devuelve cuántas creó.
 */
export async function joinOrganizationsByDomain(
  prisma: SystemPrisma,
  user: { id: string; email: string },
) {
  const orgs = await organizationsForEmailDomain(prisma, user.email);
  let joined = 0;
  for (const org of orgs) {
    const existing = await prisma.membership.findFirst({
      where: { userId: user.id, organizationId: org.id },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.$transaction(
      async (tx) => {
        const ownMembers = await tx.membership.count({
          where: { organizationId: org.id, status: 'active', user: { isPlatformAdmin: false } },
        });
        const first = ownMembers === 0;
        const role = first ? ('owner' as const) : org.domainRole;
        await tx.membership.create({ data: { organizationId: org.id, userId: user.id, role } });
        await tx.auditLog.create({
          data: {
            organizationId: org.id,
            actorUserId: user.id,
            action: 'membership.joined_by_domain',
            entityType: 'User',
            entityId: user.id,
            after: { email: user.email, role, domain: emailDomain(user.email), first },
          },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    joined += 1;
  }
  return joined;
}

/**
 * El administrador de plataforma entra a una organización donde no es miembro: se le crea
 * (o reactiva) una membresía de propietario y queda registrado en la auditoría de esa empresa.
 */
export async function enterOrganizationAsPlatformAdmin(
  prisma: SystemPrisma,
  user: { id: string; email: string; isPlatformAdmin: boolean },
  organizationId: string,
) {
  if (!user.isPlatformAdmin) throw new DomainError('forbidden');
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!org) throw new DomainError('not_found');
  const existing = await prisma.membership.findFirst({
    where: { userId: user.id, organizationId },
  });
  if (existing?.status === 'active' && (!existing.expiresAt || existing.expiresAt > new Date()))
    return existing;
  return prisma.$transaction(async (tx) => {
    const m = existing
      ? await tx.membership.update({
          where: { id: existing.id },
          data: { status: 'active', role: 'owner', expiresAt: null },
        })
      : await tx.membership.create({
          data: { organizationId, userId: user.id, role: 'owner' },
        });
    await tx.auditLog.create({
      data: {
        organizationId,
        actorUserId: user.id,
        action: 'platform_admin.entered',
        entityType: 'Membership',
        entityId: m.id,
        after: { email: user.email, role: 'owner' },
      },
    });
    return m;
  });
}

/** Todas las organizaciones, para el panel del administrador de plataforma. */
export async function listAllOrganizations(prisma: SystemPrisma) {
  const orgs = await prisma.organization.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      name: true,
      slug: true,
      allowedDomains: true,
      domainRole: true,
      createdAt: true,
      _count: { select: { memberships: { where: { status: 'active' } } } },
    },
    orderBy: { name: 'asc' },
  });
  return orgs.map(({ _count, ...o }) => ({ ...o, members: _count.memberships }));
}

const ASSIGNABLE = ROLES.filter((r) => r !== 'owner') as unknown as [string, ...string[]];

export const organizationAccessSchema = z.object({
  allowedDomains: emailDomainsSchema,
  domainRole: z.enum(ASSIGNABLE),
});

/** El administrador de plataforma cambia los dominios con acceso y el rol inicial. */
export async function setOrganizationAccess(
  prisma: SystemPrisma,
  user: { id: string; isPlatformAdmin: boolean },
  organizationId: string,
  raw: unknown,
) {
  if (!user.isPlatformAdmin) throw new DomainError('forbidden');
  const input = organizationAccessSchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    const before = await tx.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { allowedDomains: true, domainRole: true },
    });
    if (!before) throw new DomainError('not_found');
    const org = await tx.organization.update({
      where: { id: organizationId },
      data: {
        allowedDomains: input.allowedDomains,
        domainRole: input.domainRole as (typeof ROLES)[number],
      },
    });
    await tx.auditLog.create({
      data: {
        organizationId,
        actorUserId: user.id,
        action: 'organization.access_changed',
        entityType: 'Organization',
        entityId: organizationId,
        before,
        after: { allowedDomains: org.allowedDomains, domainRole: org.domainRole },
      },
    });
    return org;
  });
}
