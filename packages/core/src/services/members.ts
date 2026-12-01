import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { inSequence } from '../lib/sequence';
import { audit } from '../audit';
import { DomainError } from '../lib/errors';
import { canChangeRole, canDisable, type Role } from '../rbac';
import { changeRoleSchema, memberStatusSchema } from '../schemas';

export async function listMembers(ctx: RequestContext) {
  requirePermission(ctx, 'members:read');
  return ctx.db.run(async (tx) => {
    const [members, invitations] = await inSequence([
      tx.membership.findMany({
        include: { user: { select: { id: true, email: true, name: true, image: true } } },
        orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      }),
      tx.invitation.findMany({
        where: { acceptedAt: null, revokedAt: null },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { members, invitations };
  });
}

async function activeOwnerCount(ctx: RequestContext) {
  return ctx.db.run((tx) => tx.membership.count({ where: { role: 'owner', status: 'active' } }));
}

export async function changeMemberRole(ctx: RequestContext, membershipId: string, raw: unknown) {
  requirePermission(ctx, 'members:update');
  const input = changeRoleSchema.parse(raw);
  const owners = await activeOwnerCount(ctx);
  return ctx.db.run(async (tx) => {
    const target = await tx.membership.findUnique({ where: { id: membershipId } });
    if (!target) throw new DomainError('not_found');
    const rule = canChangeRole({
      actorRole: ctx.membership.role,
      actorMembershipId: ctx.membership.id,
      targetMembershipId: target.id,
      targetRole: target.role as Role,
      newRole: input.role,
      activeOwnerCount: owners,
      expiresAt: input.expiresAt ?? null,
    });
    if (!rule.ok) throw new DomainError('forbidden', rule.reason, { reason: rule.reason });
    const updated = await tx.membership.update({
      where: { id: target.id },
      data: { role: input.role, expiresAt: input.expiresAt ?? null },
    });
    await audit(tx, ctx, {
      action: 'member.role_changed',
      entityType: 'Membership',
      entityId: target.id,
      before: { role: target.role, expiresAt: target.expiresAt },
      after: { role: updated.role, expiresAt: updated.expiresAt },
    });
    return updated;
  });
}

export async function setMemberStatus(ctx: RequestContext, membershipId: string, raw: unknown) {
  requirePermission(ctx, 'members:update');
  const { status } = memberStatusSchema.parse(raw);
  const owners = await activeOwnerCount(ctx);
  return ctx.db.run(async (tx) => {
    const target = await tx.membership.findUnique({ where: { id: membershipId } });
    if (!target) throw new DomainError('not_found');
    if (status === 'disabled') {
      const rule = canDisable({
        actorRole: ctx.membership.role,
        actorMembershipId: ctx.membership.id,
        targetMembershipId: target.id,
        targetRole: target.role as Role,
        activeOwnerCount: owners,
      });
      if (!rule.ok) throw new DomainError('forbidden', rule.reason, { reason: rule.reason });
    }
    const updated = await tx.membership.update({ where: { id: target.id }, data: { status } });
    await audit(tx, ctx, {
      action: status === 'disabled' ? 'member.disabled' : 'member.enabled',
      entityType: 'Membership',
      entityId: target.id,
      before: { status: target.status },
      after: { status },
    });
    return updated;
  });
}

const LAST_SEEN_THROTTLE_MS = 60 * 60 * 1000;

/** Actualiza el último acceso como máximo una vez por hora. */
export async function touchLastSeen(ctx: RequestContext, now = new Date()) {
  const threshold = new Date(now.getTime() - LAST_SEEN_THROTTLE_MS);
  await ctx.db.run((tx) =>
    tx.membership.updateMany({
      where: {
        id: ctx.membership.id,
        OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: threshold } }],
      },
      data: { lastSeenAt: now },
    }),
  );
}
