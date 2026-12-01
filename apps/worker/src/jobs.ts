import { recomputeCompliance, refreshDocumentStatuses } from '@atalaya/core';
import { forTenant } from '@atalaya/db';
import type { SystemPrisma } from '@atalaya/db/unsafe';

/**
 * Job diario: marca documentos por vencer/vencidos (emite eventos que recalculan
 * cumplimiento) y hace un recálculo completo como red de seguridad (ARCHITECTURE §5).
 */
export async function runDailyJobs(prisma: SystemPrisma, now = new Date()) {
  const docs = await refreshDocumentStatuses(prisma, now);
  const orgs = await prisma.organization.findMany({ select: { id: true } });
  for (const o of orgs) {
    await recomputeCompliance(forTenant({ organizationId: o.id }, prisma), o.id, now);
  }
  console.log(
    `[worker] job diario: ${docs.changed}/${docs.checked} documentos cambiaron de estado; ${orgs.length} organizaciones recalculadas`,
  );
  return { ...docs, organizations: orgs.length };
}
