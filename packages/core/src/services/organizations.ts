import type { SystemPrisma } from '@atalaya/db/unsafe';
import {
  DEFAULT_ASSET_TYPES,
  DEFAULT_CLASSIFICATION_SCALE,
  DEFAULT_CRITICALITY_SCALE,
  DEFAULT_RISK_MATRIX,
  PRIMARY_FRAMEWORK_KEY,
} from '@atalaya/catalog';
import { createOrganizationSchema, type CreateOrganizationInput } from '../schemas';
import { generateToken, slugify } from '../lib/tokens';
import type { Role } from '../rbac';

/**
 * Crea una organización con su owner. Es una operación de plataforma (aún no hay
 * tenant), por eso usa el cliente de sistema.
 */
export async function createOrganization(
  prisma: SystemPrisma,
  userId: string,
  raw: CreateOrganizationInput,
) {
  const input = createOrganizationSchema.parse(raw);
  return prisma.$transaction(async (tx) => {
    const base = slugify(input.name);
    const taken = await tx.organization.findUnique({ where: { slug: base } });
    const slug = taken
      ? `${base}-${generateToken(4)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')}`
      : base;
    const plan = await tx.plan.findUnique({ where: { key: 'starter' } });
    const org = await tx.organization.create({
      data: {
        name: input.name,
        slug,
        timezone: input.timezone,
        planId: plan?.id ?? null,
        allowedDomains: input.allowedDomains,
      },
    });
    await tx.organizationSettings.create({
      data: {
        organizationId: org.id,
        assetTypes: DEFAULT_ASSET_TYPES,
        criticalityScale: DEFAULT_CRITICALITY_SCALE,
        classificationScale: DEFAULT_CLASSIFICATION_SCALE,
        riskMatrixConfig: DEFAULT_RISK_MATRIX,
      },
    });
    const membership = await tx.membership.create({
      data: { organizationId: org.id, userId, role: 'owner' },
    });
    const versions = await tx.frameworkVersion.findMany({ include: { framework: true } });
    if (versions.length > 0) {
      await tx.orgFramework.createMany({
        data: versions.map((v) => ({
          organizationId: org.id,
          frameworkVersionId: v.id,
          status:
            v.framework.key === PRIMARY_FRAMEWORK_KEY ? ('active' as const) : ('locked' as const),
        })),
      });
    }
    await tx.auditLog.create({
      data: {
        organizationId: org.id,
        actorUserId: userId,
        action: 'organization.created',
        entityType: 'Organization',
        entityId: org.id,
        after: { name: org.name, slug: org.slug, allowedDomains: org.allowedDomains },
      },
    });
    return { organization: org, membership };
  });
}

export interface UserOrganization {
  organizationId: string;
  name: string;
  slug: string;
  timezone: string;
  membershipId: string;
  role: Role;
}

function activeMembershipWhere(userId: string, now = new Date()) {
  return {
    userId,
    status: 'active' as const,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    organization: { deletedAt: null },
  };
}

/** Organizaciones a las que el usuario tiene acceso vigente (selector de organización). */
export async function listUserOrganizations(
  prisma: SystemPrisma,
  userId: string,
): Promise<UserOrganization[]> {
  const rows = await prisma.membership.findMany({
    where: activeMembershipWhere(userId),
    include: { organization: true },
    orderBy: { organization: { name: 'asc' } },
  });
  return rows.map((m) => ({
    organizationId: m.organizationId,
    name: m.organization.name,
    slug: m.organization.slug,
    timezone: m.organization.timezone,
    membershipId: m.id,
    role: m.role,
  }));
}

/** Resuelve la membresía vigente de un usuario en una organización, o null. */
export async function resolveMembership(
  prisma: SystemPrisma,
  userId: string,
  organizationId: string,
) {
  return prisma.membership.findFirst({
    where: { ...activeMembershipWhere(userId), organizationId },
    include: { organization: true },
  });
}
