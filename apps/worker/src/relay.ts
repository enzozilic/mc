import type { SystemPrisma } from '@atalaya/db/unsafe';

export interface ClaimedEvent {
  id: string;
  organizationId: string;
  type: string;
  payload: unknown;
}

/**
 * Reclama eventos pendientes del outbox de forma segura entre varios workers
 * (FOR UPDATE SKIP LOCKED) y los marca como despachados.
 */
export async function claimPendingEvents(
  prisma: SystemPrisma,
  limit = 50,
): Promise<ClaimedEvent[]> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<ClaimedEvent[]>`
      SELECT id, "organizationId", type, payload FROM "DomainEvent"
      WHERE "processedAt" IS NULL AND attempts < 5
      ORDER BY "createdAt" ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED`;
    if (rows.length > 0) {
      await tx.domainEvent.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { processedAt: new Date(), attempts: { increment: 1 } },
      });
    }
    return rows;
  });
}
