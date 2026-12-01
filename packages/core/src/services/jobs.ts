/**
 * Jobs de sistema (sin tenant): los ejecuta el worker sobre todas las organizaciones.
 * Único archivo de servicios de dominio con acceso al cliente sin alcance (eslint UNSAFE_ALLOWED).
 */
import { createHash } from 'node:crypto';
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

// ── Notificaciones (las crea el worker a partir de eventos) ─────────────

export interface NotificationToSend {
  userId: string;
  email: string;
  name: string | null;
  sendEmail: boolean;
}

/** Owners y admins activos de la organización. */
export async function managersOf(prisma: SystemPrisma, organizationId: string): Promise<string[]> {
  const rows = await prisma.membership.findMany({
    where: { organizationId, status: 'active', role: { in: ['owner', 'admin'] } },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

/**
 * Crea una notificación por destinatario (miembros activos de esa organización) y
 * devuelve a quién enviarle además un correo según sus preferencias.
 */
export async function createNotifications(
  prisma: SystemPrisma,
  organizationId: string,
  userIds: readonly string[],
  type: string,
  payload: { title: string; body?: string },
  link: string | null,
): Promise<NotificationToSend[]> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return [];
  const members = await prisma.membership.findMany({
    where: { organizationId, status: 'active', userId: { in: unique } },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  const prefs = await prisma.userPreference.findMany({
    where: { organizationId, userId: { in: unique }, key: 'notifications.email' },
  });
  const out: NotificationToSend[] = [];
  for (const m of members) {
    await prisma.notification.create({
      data: { organizationId, userId: m.userId, type, payload: { ...payload }, link },
    });
    const disabled =
      ((prefs.find((p) => p.userId === m.userId)?.value ?? {}) as { disabled?: string[] })
        .disabled ?? [];
    out.push({
      userId: m.userId,
      email: m.user.email,
      name: m.user.name,
      sendEmail: !disabled.includes(type),
    });
  }
  return out;
}

export async function markNotificationEmailed(
  prisma: SystemPrisma,
  organizationId: string,
  userId: string,
  type: string,
) {
  await prisma.notification.updateMany({
    where: { organizationId, userId, type, emailedAt: null },
    data: { emailedAt: new Date() },
  });
}

// ── Recordatorios de capacitación ───────────────────────────────────────

export const TRAINING_REMINDER_EVERY_DAYS = 3;
export const TRAINING_MAX_REMINDERS = 3;

/**
 * Job diario: reenvía el enlace a quienes no han aprobado (máximo 3 recordatorios,
 * cada 3 días). Como solo se guarda el hash del token, cada recordatorio genera un
 * enlace nuevo (el anterior deja de servir; el correo lo indica).
 */
export async function queueTrainingReminders(prisma: SystemPrisma, now = new Date()) {
  const { randomBytes } = await import('node:crypto');
  const before = new Date(now.getTime() - TRAINING_REMINDER_EVERY_DAYS * 86_400_000);
  const due = await prisma.trainingAssignment.findMany({
    where: {
      status: { in: ['sent', 'started', 'failed'] },
      remindersSent: { lt: TRAINING_MAX_REMINDERS },
      updatedAt: { lt: before },
      person: { status: 'active' },
    },
    include: {
      person: { select: { firstName: true, lastName: true, email: true } },
      campaign: {
        include: {
          training: { select: { title: true } },
          organization: { select: { name: true } },
        },
      },
    },
    take: 500,
  });
  for (const a of due) {
    const token = randomBytes(24).toString('base64url');
    await prisma.$transaction([
      prisma.trainingAssignment.update({
        where: { id: a.id },
        data: {
          tokenHash: createHash('sha256').update(token).digest('hex'),
          remindersSent: { increment: 1 },
        },
      }),
      prisma.domainEvent.create({
        data: {
          organizationId: a.organizationId,
          type: 'training.assigned',
          payload: {
            assignmentId: a.id,
            email: a.person.email,
            personName: `${a.person.firstName} ${a.person.lastName}`,
            trainingTitle: a.campaign.training.title,
            organizationName: a.campaign.organization.name,
            dueAt: a.campaign.dueAt?.toISOString().slice(0, 10) ?? null,
            reminder: a.remindersSent + 1,
            token,
          },
        },
      }),
    ]);
  }
  return { reminded: due.length };
}
