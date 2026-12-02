/**
 * Comentarios en actividades y documentos (consultor y equipo conversan sobre un
 * entregable) y responsable de documentos.
 */
import { z } from 'zod';
import type { TenantTx } from '@atalaya/db';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent } from '../audit';
import { DomainError } from '../lib/errors';
import { can } from '../rbac';

export const COMMENT_ENTITIES = ['OrgActivity', 'Document'] as const;
export type CommentEntity = (typeof COMMENT_ENTITIES)[number];

/** La entidad debe existir en la organización (RLS además lo garantiza). */
async function entityOwner(tx: TenantTx, entityType: CommentEntity, entityId: string) {
  if (entityType === 'OrgActivity') {
    const a = await tx.orgActivity.findUnique({
      where: { id: entityId },
      include: { activityTemplate: { select: { title: true } } },
    });
    if (!a) throw new DomainError('not_found');
    return {
      ownerMembershipId: a.ownerMembershipId,
      title: a.activityTemplate.title,
      link: `/implementation/${a.id}`,
    };
  }
  const d = await tx.document.findFirst({ where: { id: entityId, deletedAt: null } });
  if (!d) throw new DomainError('not_found');
  return { ownerMembershipId: d.ownerMembershipId, title: d.name, link: `/documents/${d.id}` };
}

export async function listComments(
  ctx: RequestContext,
  entityType: CommentEntity,
  entityId: string,
) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    await entityOwner(tx, entityType, entityId);
    const rows = await tx.comment.findMany({
      where: { entityType, entityId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    const authors = await tx.membership.findMany({
      where: {
        userId: {
          in: [...new Set(rows.map((r) => r.authorUserId).filter((x): x is string => !!x))],
        },
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    return rows.map((r) => {
      const a = authors.find((m) => m.userId === r.authorUserId)?.user;
      return {
        id: r.id,
        body: r.body,
        createdAt: r.createdAt,
        author: a ? (a.name ?? a.email) : null,
        mine: r.authorUserId === ctx.user.id,
      };
    });
  });
}

export const commentSchema = z.object({
  entityType: z.enum(COMMENT_ENTITIES),
  entityId: z.string().min(1).max(40),
  body: z.string().trim().min(1).max(4000),
});

export async function addComment(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'comments:create');
  const input = commentSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const target = await entityOwner(tx, input.entityType, input.entityId);
    const c = await tx.comment.create({
      data: { organizationId: ctx.organization.id, ...input, authorUserId: ctx.user.id },
    });
    await audit(tx, ctx, {
      action: 'comment.created',
      entityType: input.entityType,
      entityId: input.entityId,
      after: { commentId: c.id },
    });
    if (target.ownerMembershipId && target.ownerMembershipId !== ctx.membership.id) {
      await emitEvent(tx, ctx, 'comment.created', {
        membershipId: target.ownerMembershipId,
        title: target.title,
        author: ctx.user.name ?? ctx.user.email,
        link: target.link,
      });
    }
    return c;
  });
}

/** Borra el autor; los administradores pueden moderar. */
export async function deleteComment(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'comments:create');
  return ctx.db.run(async (tx) => {
    const c = await tx.comment.findFirst({ where: { id, deletedAt: null } });
    if (!c) throw new DomainError('not_found');
    if (c.authorUserId !== ctx.user.id && !can(ctx.membership.role, 'organization:update')) {
      throw new DomainError('forbidden', 'not_comment_author');
    }
    await tx.comment.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(tx, ctx, {
      action: 'comment.deleted',
      entityType: c.entityType,
      entityId: c.entityId,
      before: { commentId: id },
    });
  });
}

/** Responsable (miembro activo) de un documento. */
export async function setDocumentOwner(ctx: RequestContext, documentId: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const { ownerMembershipId } = z
    .object({
      ownerMembershipId: z.preprocess((v) => (v === '' ? null : v), z.string().min(1).nullable()),
    })
    .parse(raw);
  return ctx.db.run(async (tx) => {
    const d = await tx.document.findFirst({ where: { id: documentId, deletedAt: null } });
    if (!d) throw new DomainError('not_found');
    if (ownerMembershipId) {
      const m = await tx.membership.findUnique({ where: { id: ownerMembershipId } });
      if (!m || m.status !== 'active') throw new DomainError('validation', 'assignee_invalid');
    }
    const updated = await tx.document.update({
      where: { id: documentId },
      data: { ownerMembershipId },
    });
    await audit(tx, ctx, {
      action: 'document.owner_set',
      entityType: 'Document',
      entityId: documentId,
      before: { owner: d.ownerMembershipId },
      after: { owner: ownerMembershipId },
    });
    return updated;
  });
}
