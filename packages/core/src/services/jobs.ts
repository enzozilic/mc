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

/**
 * Autentica un token de ingesta (Bearer) sin contexto de organización: busca el
 * hash en todas las organizaciones y devuelve la organización dueña.
 */
export async function authenticateIngestToken(
  prisma: SystemPrisma,
  token: string,
  kind: 'devices' | 'incidents',
) {
  const { createHash } = await import('node:crypto');
  if (!/^atl_(dev|inc)_[A-Za-z0-9_-]{20,}$/.test(token)) return null;
  const t = await prisma.ingestToken.findUnique({
    where: { tokenHash: createHash('sha256').update(token).digest('hex') },
  });
  if (!t || t.revokedAt || t.kind !== kind) return null;
  await prisma.ingestToken.update({ where: { id: t.id }, data: { lastUsedAt: new Date() } });
  return { organizationId: t.organizationId, tokenId: t.id };
}

/** Objetivos de monitoreo de todas las organizaciones, para el job diario. */
export async function listMonitoringTargets(prisma: SystemPrisma) {
  const [domains, integrations] = await Promise.all([
    prisma.monitoredDomain.findMany({ select: { id: true, organizationId: true } }),
    prisma.integration.findMany({
      where: { status: { not: 'disconnected' } },
      select: { id: true, organizationId: true },
    }),
  ]);
  return { domains, integrations };
}
