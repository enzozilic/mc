import type { SystemPrisma } from '@atalaya/db/unsafe';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent } from '../audit';
import { DomainError } from '../lib/errors';
import { generateToken, hashToken } from '../lib/tokens';
import { canInviteRole, type Role } from '../rbac';
import { inviteMemberSchema } from '../schemas';

export const INVITATION_TTL_DAYS = 7;
export const MEMBER_INVITED_EVENT = 'member.invited';

function invitationExpiry(now = new Date()) {
  return new Date(now.getTime() + INVITATION_TTL_DAYS * 86_400_000);
}

/**
 * Invita a un miembro. El token en claro solo viaja en el evento del outbox
 * (el worker lo usa para el correo y luego lo borra del payload); en la tabla
 * Invitation solo se guarda su hash.
 */
export async function inviteMember(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'members:invite');
  const input = inviteMemberSchema.parse(raw);
  const rule = canInviteRole(ctx.membership.role, input.role, input.expiresAt ?? null);
  if (!rule.ok) throw new DomainError('forbidden', rule.reason, { reason: rule.reason });

  const token = generateToken();
  return ctx.db.run(async (tx) => {
    const existingMember = await tx.membership.findFirst({
      where: { user: { email: { equals: input.email, mode: 'insensitive' } }, status: 'active' },
    });
    if (existingMember) throw new DomainError('conflict', 'already_member');

    await tx.invitation.updateMany({
      where: { email: input.email, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const invitation = await tx.invitation.create({
      data: {
        organizationId: ctx.organization.id,
        email: input.email,
        role: input.role,
        membershipExpiresAt: input.expiresAt ?? null,
        tokenHash: hashToken(token),
        expiresAt: invitationExpiry(),
        invitedById: ctx.user.id,
      },
    });
    await audit(tx, ctx, {
      action: 'member.invited',
      entityType: 'Invitation',
      entityId: invitation.id,
      after: { email: input.email, role: input.role },
    });
    await emitEvent(tx, ctx, MEMBER_INVITED_EVENT, {
      invitationId: invitation.id,
      email: input.email,
      role: input.role,
      organizationName: ctx.organization.name,
      inviterName: ctx.user.name ?? ctx.user.email,
      token,
    });
    return invitation;
  });
}

export async function resendInvitation(ctx: RequestContext, invitationId: string) {
  requirePermission(ctx, 'members:invite');
  const token = generateToken();
  return ctx.db.run(async (tx) => {
    const inv = await tx.invitation.findUnique({ where: { id: invitationId } });
    if (!inv || inv.acceptedAt || inv.revokedAt) throw new DomainError('not_found');
    const updated = await tx.invitation.update({
      where: { id: inv.id },
      data: { tokenHash: hashToken(token), expiresAt: invitationExpiry() },
    });
    await audit(tx, ctx, {
      action: 'member.invitation_resent',
      entityType: 'Invitation',
      entityId: inv.id,
    });
    await emitEvent(tx, ctx, MEMBER_INVITED_EVENT, {
      invitationId: inv.id,
      email: inv.email,
      role: inv.role,
      organizationName: ctx.organization.name,
      inviterName: ctx.user.name ?? ctx.user.email,
      token,
    });
    return updated;
  });
}

export async function revokeInvitation(ctx: RequestContext, invitationId: string) {
  requirePermission(ctx, 'members:invite');
  return ctx.db.run(async (tx) => {
    const inv = await tx.invitation.findUnique({ where: { id: invitationId } });
    if (!inv || inv.acceptedAt || inv.revokedAt) throw new DomainError('not_found');
    await tx.invitation.update({ where: { id: inv.id }, data: { revokedAt: new Date() } });
    await audit(tx, ctx, {
      action: 'member.invitation_revoked',
      entityType: 'Invitation',
      entityId: inv.id,
    });
  });
}

export type InvitationPreview =
  | { state: 'invalid' }
  | { state: 'used' | 'expired'; organizationName: string }
  | { state: 'valid'; email: string; role: Role; organizationName: string };

/** Vista previa pública de una invitación (página /invite/[token]). Operación de plataforma. */
export async function getInvitationPreview(
  prisma: SystemPrisma,
  token: string,
  now = new Date(),
): Promise<InvitationPreview> {
  const inv = await prisma.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { organization: { select: { name: true } } },
  });
  if (!inv || inv.revokedAt) return { state: 'invalid' };
  if (inv.acceptedAt) return { state: 'used', organizationName: inv.organization.name };
  if (inv.expiresAt <= now) return { state: 'expired', organizationName: inv.organization.name };
  return {
    state: 'valid',
    email: inv.email,
    role: inv.role,
    organizationName: inv.organization.name,
  };
}

/** Acepta una invitación para el usuario autenticado. Operación de plataforma (cruza tenants). */
export async function acceptInvitation(
  prisma: SystemPrisma,
  token: string,
  user: { id: string; email: string },
  now = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    const inv = await tx.invitation.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!inv || inv.revokedAt || inv.acceptedAt) throw new DomainError('invitation_invalid');
    if (inv.expiresAt <= now) throw new DomainError('invitation_expired');
    if (inv.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new DomainError('invitation_email_mismatch');
    }
    const expiresAt = inv.membershipExpiresAt;

    const membership = await tx.membership.upsert({
      where: { organizationId_userId: { organizationId: inv.organizationId, userId: user.id } },
      update: { role: inv.role, status: 'active', expiresAt },
      create: { organizationId: inv.organizationId, userId: user.id, role: inv.role, expiresAt },
    });
    await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: now } });
    await tx.auditLog.create({
      data: {
        organizationId: inv.organizationId,
        actorUserId: user.id,
        action: 'member.joined',
        entityType: 'Membership',
        entityId: membership.id,
        after: { role: membership.role },
      },
    });
    return membership;
  });
}
