import { z } from 'zod';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { inSequence } from '../lib/sequence';

export const auditLogQuerySchema = z.object({
  entityType: z.string().trim().max(64).optional(),
  action: z.string().trim().max(64).optional(),
  actorUserId: z.string().trim().max(64).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export type AuditLogQuery = z.input<typeof auditLogQuerySchema>;

export async function listAuditLog(ctx: RequestContext, raw: AuditLogQuery) {
  requirePermission(ctx, 'auditLog:read');
  const q = auditLogQuerySchema.parse(raw);
  const where = {
    ...(q.entityType ? { entityType: q.entityType } : {}),
    ...(q.action ? { action: { contains: q.action, mode: 'insensitive' as const } } : {}),
    ...(q.actorUserId ? { actorUserId: q.actorUserId } : {}),
    ...(q.from || q.to
      ? { at: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } }
      : {}),
  };
  return ctx.db.run(async (tx) => {
    const [total, rows, entityTypes] = await inSequence([
      tx.auditLog.count({ where }),
      tx.auditLog.findMany({
        where,
        orderBy: { at: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { actor: { select: { name: true, email: true } } },
      }),
      tx.auditLog.groupBy({ by: ['entityType'], orderBy: { entityType: 'asc' } }),
    ]);
    return {
      total,
      page: q.page,
      pageSize: q.pageSize,
      pages: Math.max(1, Math.ceil(total / q.pageSize)),
      rows,
      entityTypes: entityTypes.map((e) => e.entityType),
    };
  });
}
