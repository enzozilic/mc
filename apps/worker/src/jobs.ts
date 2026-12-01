import { recomputeCompliance, refreshDocumentStatuses, syncAutomatedTasks } from '@atalaya/core';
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
    const db = forTenant({ organizationId: o.id }, prisma);
    await recomputeCompliance(db, o.id, now);
    await syncAutomatedTasks(db, o.id, now);
  }
  console.log(
    `[worker] job diario: ${docs.changed}/${docs.checked} documentos cambiaron de estado; ${orgs.length} organizaciones recalculadas`,
  );
  return { ...docs, organizations: orgs.length };
}
