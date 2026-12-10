import {
  COMPLIANCE_EVENTS,
  MEMBER_INVITED_EVENT,
  recomputeCompliance,
  scanDomain,
  syncIntegration,
  createNotifications,
  managersOf,
  markNotificationEmailed,
  syncAutomatedTasks,
} from '@atalaya/core';
import { forTenant } from '@atalaya/db';
import type { SystemPrisma } from '@atalaya/db/unsafe';
import {
  invitationEmail,
  notificationEmail,
  trainingEmail,
  trustAccessEmail,
  type MailProvider,
} from '@atalaya/email';
import type { ClaimedEvent } from './relay';

export interface HandlerDeps {
  prisma: SystemPrisma;
  mail: MailProvider;
  appUrl: string;
  appName: string;
  /**
   * Programa un recálculo de cumplimiento de la organización. En producción va a
   * una cola propia con debounce (una ráfaga de eventos = un recálculo) para no
   * retrasar los correos. Sin él (tests) se recalcula en línea.
   */
  scheduleRecompute?: (organizationId: string) => Promise<void>;
  /** Escaneo de un dominio nuevo en la cola `scans` (red, puede tardar segundos). */
  scheduleDomainScan?: (organizationId: string, domainId: string) => Promise<void>;
}

interface MemberInvitedPayload {
  invitationId: string;
  email: string;
  role: string;
  organizationName: string;
  inviterName: string;
  token?: string;
}

async function onMemberInvited(event: ClaimedEvent, deps: HandlerDeps) {
  const p = event.payload as MemberInvitedPayload;
  if (!p.token) return; // ya enviado y depurado
  const url = `${deps.appUrl.replace(/\/$/, '')}/invite/${p.token}`;
  await deps.mail.send(
    invitationEmail({
      appName: deps.appName,
      to: p.email,
      url,
      organizationName: p.organizationName,
      inviterName: p.inviterName,
      role: p.role,
    }),
  );
  // El token en claro no debe quedar persistido una vez enviado el correo.
  const { token: _omit, ...scrubbed } = p;
  await deps.prisma.domainEvent.update({
    where: { id: event.id },
    data: { payload: { ...scrubbed } },
  });
}

/** Recalcula el cumplimiento de la organización del evento (idempotente). */
async function onComplianceRelevant(event: ClaimedEvent, deps: HandlerDeps) {
  if (deps.scheduleRecompute) return deps.scheduleRecompute(event.organizationId);
  const db = forTenant({ organizationId: event.organizationId }, deps.prisma);
  await recomputeCompliance(db, event.organizationId);
  await syncAutomatedTasks(db, event.organizationId);
}

async function onDomainAdded(event: ClaimedEvent, deps: HandlerDeps) {
  const { domainId } = event.payload as { domainId: string };
  if (deps.scheduleDomainScan) return deps.scheduleDomainScan(event.organizationId, domainId);
  await scanDomain(
    forTenant({ organizationId: event.organizationId }, deps.prisma),
    domainId,
  ).catch(() => undefined);
}

interface TrainingAssignedPayload {
  assignmentId: string;
  email: string;
  personName: string;
  trainingTitle: string;
  organizationName: string;
  dueAt: string | null;
  reminder?: number;
  token?: string;
}

async function onTrainingAssigned(event: ClaimedEvent, deps: HandlerDeps) {
  const p = event.payload as TrainingAssignedPayload;
  if (!p.token) return; // ya enviado y depurado
  await deps.mail.send(
    trainingEmail({
      appName: deps.appName,
      to: p.email,
      url: `${deps.appUrl.replace(/\/$/, '')}/t/${p.token}`,
      personName: p.personName,
      trainingTitle: p.trainingTitle,
      organizationName: p.organizationName,
      dueAt: p.dueAt,
      reminder: p.reminder,
    }),
  );
  await deps.prisma.trainingAssignment.updateMany({
    where: { id: p.assignmentId, status: 'pending' },
    data: { status: 'sent' },
  });
  // Igual que las invitaciones (D-13): el token en claro no queda en el outbox.
  const { token: _omit, ...scrubbed } = p;
  await deps.prisma.domainEvent.update({
    where: { id: event.id },
    data: { payload: { ...scrubbed } },
  });
}

/** Importación de inventario (GravityZone) fuera de la petición web. */
async function onIntegrationSync(event: ClaimedEvent, deps: HandlerDeps) {
  const { integrationId } = event.payload as { integrationId: string };
  await syncIntegration(
    forTenant({ organizationId: event.organizationId }, deps.prisma),
    integrationId,
  );
}

/** Crea las notificaciones y envía los correos permitidos por cada persona. */
async function notify(
  event: ClaimedEvent,
  deps: HandlerDeps,
  userIds: string[],
  type: string,
  payload: { title: string; body?: string },
  path: string,
) {
  const org = await deps.prisma.organization.findUnique({
    where: { id: event.organizationId },
    select: { name: true },
  });
  const recipients = await createNotifications(
    deps.prisma,
    event.organizationId,
    userIds,
    type,
    payload,
    path,
  );
  const url = `${deps.appUrl.replace(/\/$/, '')}${path}`;
  for (const r of recipients.filter((x) => x.sendEmail)) {
    await deps.mail.send(
      notificationEmail({
        appName: deps.appName,
        to: r.email,
        title: payload.title,
        body: payload.body,
        url,
        organizationName: org?.name ?? '',
      }),
    );
    await markNotificationEmailed(deps.prisma, event.organizationId, r.userId, type);
  }
}

async function onTaskAssigned(event: ClaimedEvent, deps: HandlerDeps) {
  const p = event.payload as { taskId: string; membershipId: string; title: string };
  const m = await deps.prisma.membership.findUnique({
    where: { id: p.membershipId },
    select: { userId: true },
  });
  if (!m) return;
  await notify(
    event,
    deps,
    [m.userId],
    'task.assigned',
    { title: `Te asignaron una tarea: ${p.title}` },
    '/tasks?mine=1',
  );
}

async function onIncidentCreated(event: ClaimedEvent, deps: HandlerDeps) {
  const p = event.payload as { incidentId: string; severity: string };
  if (p.severity !== 'critical' && p.severity !== 'high') return;
  const inc = await deps.prisma.incident.findUnique({
    where: { id: p.incidentId },
    select: { code: true, title: true, owner: { select: { userId: true } } },
  });
  if (!inc) return;
  const users = [
    ...(await managersOf(deps.prisma, event.organizationId)),
    ...(inc.owner ? [inc.owner.userId] : []),
  ];
  const sev = p.severity === 'critical' ? 'crítico' : 'alto';
  await notify(
    event,
    deps,
    users,
    'incident.created',
    { title: `Incidente ${sev} ${inc.code}: ${inc.title}` },
    `/incidents/${p.incidentId}`,
  );
}

async function onDocumentStatusChanged(event: ClaimedEvent, deps: HandlerDeps) {
  const p = event.payload as { documentId: string; to: string };
  if (p.to !== 'expired' && p.to !== 'expiring') return;
  const doc = await deps.prisma.document.findUnique({
    where: { id: p.documentId },
    select: { name: true, expiresAt: true, owner: { select: { userId: true } } },
  });
  if (!doc) return;
  const users = [
    ...(await managersOf(deps.prisma, event.organizationId)),
    ...(doc.owner ? [doc.owner.userId] : []),
  ];
  const expiring = p.to === 'expiring';
  await notify(
    event,
    deps,
    users,
    expiring ? 'document.expiring' : 'document.expired',
    expiring
      ? {
          title: `Documento por vencer: ${doc.name}`,
          body: `Vence el ${doc.expiresAt?.toISOString().slice(0, 10) ?? '—'}. Revísalo y usa «Mantener documentación» o sube una nueva versión.`,
        }
      : {
          title: `Documento vencido: ${doc.name}`,
          body: 'Sube una nueva versión o usa «Mantener documentación».',
        },
    `/documents/${p.documentId}`,
  );
}

async function onIntegrationFailed(event: ClaimedEvent, deps: HandlerDeps) {
  const p = event.payload as { provider: string; error: string };
  const names: Record<string, string> = { mdm: 'Bitdefender GravityZone', github: 'GitHub' };
  await notify(
    event,
    deps,
    await managersOf(deps.prisma, event.organizationId),
    'integration.failed',
    { title: `Falló la sincronización de ${names[p.provider] ?? p.provider}`, body: p.error },
    '/settings/integrations',
  );
}

async function onCommentCreated(event: ClaimedEvent, deps: HandlerDeps) {
  const p = event.payload as { membershipId: string; title: string; author: string; link: string };
  const m = await deps.prisma.membership.findUnique({
    where: { id: p.membershipId },
    select: { userId: true },
  });
  if (!m) return;
  await notify(
    event,
    deps,
    [m.userId],
    'comment.created',
    { title: `${p.author} comentó en «${p.title}»` },
    p.link,
  );
}

async function onTrustAccessRequested(event: ClaimedEvent, deps: HandlerDeps) {
  const p = event.payload as { name: string; company: string };
  await notify(
    event,
    deps,
    await managersOf(deps.prisma, event.organizationId),
    'trust.access_requested',
    { title: `${p.name} (${p.company}) solicita acceso al reporte de cumplimiento` },
    '/trust-report',
  );
}

async function onTrustAccessApproved(event: ClaimedEvent, deps: HandlerDeps) {
  const p = event.payload as {
    email: string;
    name: string;
    organizationName: string;
    slug: string;
    expiresAt: string | null;
    token?: string;
  };
  if (!p.token) return; // ya enviado y depurado
  await deps.mail.send(
    trustAccessEmail({
      appName: deps.appName,
      to: p.email,
      url: `${deps.appUrl.replace(/\/$/, '')}/trust/${encodeURIComponent(p.slug)}?t=${p.token}`,
      name: p.name,
      organizationName: p.organizationName,
      expiresAt: p.expiresAt,
    }),
  );
  const { token: _omit, ...scrubbed } = p;
  await deps.prisma.domainEvent.update({
    where: { id: event.id },
    data: { payload: { ...scrubbed } },
  });
}

const HANDLERS: Record<string, (e: ClaimedEvent, d: HandlerDeps) => Promise<void>> = {
  [MEMBER_INVITED_EVENT]: onMemberInvited,
  'domain.added': onDomainAdded,
  'training.assigned': onTrainingAssigned,
  'integration.sync_requested': onIntegrationSync,
  'task.assigned': onTaskAssigned,
  'incident.created': onIncidentCreated,
  'document.status_changed': onDocumentStatusChanged,
  'integration.failed': onIntegrationFailed,
  'comment.created': onCommentCreated,
  'trust.access_requested': onTrustAccessRequested,
  'trust.access_approved': onTrustAccessApproved,
};

const COMPLIANCE_SET = new Set<string>(COMPLIANCE_EVENTS);

/**
 * Despacha un evento: su manejador propio (si tiene) y, si afecta al cumplimiento,
 * el recálculo. Un mismo evento puede necesitar ambos (p. ej. `document.status_changed`
 * notifica y recalcula).
 */
export async function handleDomainEvent(event: ClaimedEvent, deps: HandlerDeps): Promise<void> {
  const handler = HANDLERS[event.type];
  if (handler) await handler(event, deps);
  if (COMPLIANCE_SET.has(event.type)) await onComplianceRelevant(event, deps);
}
