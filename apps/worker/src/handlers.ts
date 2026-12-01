import {
  COMPLIANCE_EVENTS,
  MEMBER_INVITED_EVENT,
  recomputeCompliance,
  scanDomain,
  syncAutomatedTasks,
} from '@atalaya/core';
import { forTenant } from '@atalaya/db';
import type { SystemPrisma } from '@atalaya/db/unsafe';
import { invitationEmail, type MailProvider } from '@atalaya/email';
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

const HANDLERS: Record<string, (e: ClaimedEvent, d: HandlerDeps) => Promise<void>> = {
  [MEMBER_INVITED_EVENT]: onMemberInvited,
  'domain.added': onDomainAdded,
  ...Object.fromEntries(COMPLIANCE_EVENTS.map((t) => [t, onComplianceRelevant])),
};

export async function handleDomainEvent(event: ClaimedEvent, deps: HandlerDeps): Promise<void> {
  const handler = HANDLERS[event.type];
  if (!handler) return; // eventos sin consumidor todavía (fases siguientes)
  await handler(event, deps);
}
