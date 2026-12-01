/**
 * Jobs de sistema (sin tenant): los ejecuta el worker sobre todas las organizaciones.
 * Único archivo de servicios de dominio con acceso al cliente sin alcance (eslint UNSAFE_ALLOWED).
 */
import type { SystemPrisma } from '@atalaya/db/unsafe';
import { documentStatus } from '../documents/lifecycle';

/**
 * Job diario (sistema): recalcula `status` de los documentos aprobados según su vencimiento
 * y emite `document.status_changed` (alimenta tareas, notificaciones y cumplimiento).
 */
export async function refreshDocumentStatuses(prisma: SystemPrisma, now = new Date()) {
  const docs = await prisma.document.findMany({
    where: { deletedAt: null, approvedAt: { not: null } },
    select: { id: true, organizationId: true, status: true, approvedAt: true, expiresAt: true },
  });
  let changed = 0;
  for (const d of docs) {
    const status = documentStatus(d, now);
    if (status === d.status) continue;
    changed += 1;
    await prisma.$transaction([
      prisma.document.update({ where: { id: d.id }, data: { status } }),
      prisma.auditLog.create({
        data: {
          organizationId: d.organizationId,
          actorType: 'system',
          action: 'document.status_changed',
          entityType: 'Document',
          entityId: d.id,
          before: { status: d.status },
          after: { status },
        },
      }),
      prisma.domainEvent.create({
        data: {
          organizationId: d.organizationId,
          type: 'document.status_changed',
          payload: { documentId: d.id, from: d.status, to: status },
        },
      }),
    ]);
  }
  return { checked: docs.length, changed };
}
