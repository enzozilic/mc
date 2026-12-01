import type { Prisma, TenantTx } from '@atalaya/db';
import type { RequestContext } from './context';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
}

function toJson(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  return JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
}

/** Registra en el audit log dentro de la misma transacción que el cambio. */
export type AuditActor = Pick<RequestContext, 'organization'> &
  Partial<Pick<RequestContext, 'user' | 'ip' | 'userAgent'>>;

export async function audit(tx: TenantTx, ctx: AuditActor, e: AuditEntry) {
  await tx.auditLog.create({
    data: {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user?.id ?? null,
      actorType: ctx.user ? 'user' : 'system',
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId ?? null,
      before: toJson(e.before),
      after: toJson(e.after),
      ip: ctx.ip ?? null,
      userAgent: ctx.userAgent ?? null,
    },
  });
}

/** Publica un evento de dominio en el outbox (misma transacción). Lo procesa el worker. */
export async function emitEvent(
  tx: TenantTx,
  ctx: Pick<RequestContext, 'organization'>,
  type: string,
  payload: Record<string, unknown> = {},
) {
  await tx.domainEvent.create({
    data: { organizationId: ctx.organization.id, type, payload: toJson(payload) ?? {} },
  });
}
