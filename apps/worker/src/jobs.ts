import {
  listMonitoringTargets,
  queueTrainingReminders,
  recomputeCompliance,
  refreshDocumentStatuses,
  relaunchRecurringCampaigns,
  scanDomain,
  syncAutomatedTasks,
  syncIntegration,
} from '@atalaya/core';
import { forTenant } from '@atalaya/db';
import type { SystemPrisma } from '@atalaya/db/unsafe';

/**
 * Job diario: marca documentos por vencer/vencidos (emite eventos que recalculan
 * cumplimiento) y hace un recálculo completo como red de seguridad (ARCHITECTURE §5).
 */
export async function runDailyJobs(prisma: SystemPrisma, now = new Date()) {
  const docs = await refreshDocumentStatuses(prisma, now);
  const reminders = await queueTrainingReminders(prisma, now);
  // Monitoreo: reescaneo de dominios y sincronización de integraciones (errores por objetivo no cortan el job).
  const targets = await listMonitoringTargets(prisma);
  for (const d of targets.domains) {
    await scanDomain(forTenant({ organizationId: d.organizationId }, prisma), d.id).catch(
      (e: Error) => console.warn(`[worker] escaneo de dominio ${d.id} falló: ${e.message}`),
    );
  }
  for (const i of targets.integrations) {
    await syncIntegration(forTenant({ organizationId: i.organizationId }, prisma), i.id);
  }
  const orgs = await prisma.organization.findMany({ select: { id: true } });
  for (const o of orgs) {
    const db = forTenant({ organizationId: o.id }, prisma);
    await recomputeCompliance(db, o.id, now);
    await syncAutomatedTasks(db, o.id, now);
    await relaunchRecurringCampaigns(db, o.id, now).catch((e: Error) =>
      console.warn(`[worker] campañas recurrentes de ${o.id} fallaron: ${e.message}`),
    );
  }
  console.log(
    `[worker] job diario: ${reminders.reminded} recordatorios de capacitación; ${docs.changed}/${docs.checked} documentos cambiaron de estado; ${orgs.length} organizaciones recalculadas`,
  );
  return { ...docs, organizations: orgs.length };
}
