import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createOrganization,
  createPerson,
  createTask,
  createIncident,
  getEmailPreferences,
  launchTrainingCampaign,
  listNotifications,
  markNotificationsRead,
  queueTrainingReminders,
  setEmailPreferences,
  type RequestContext,
} from '@atalaya/core';
import { forTenant } from '@atalaya/db';
import { seedBaseTrainings, seedNmxCatalog, seedPlatform } from '@atalaya/db/seed';
import { createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import type { MailMessage, MailProvider } from '@atalaya/email';
import { claimPendingEvents } from '../src/relay';
import { handleDomainEvent } from '../src/handlers';

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());

class MemoryMail implements MailProvider {
  readonly name = 'memory';
  sent: MailMessage[] = [];
  async send(m: MailMessage) {
    this.sent.push(m);
  }
}

let owner: RequestContext;
let editor: RequestContext;
const mail = new MemoryMail();
const deps = () => ({ prisma, mail, appUrl: 'http://app.test', appName: 'Panoptes' });

/** Procesa el outbox sin colas (tests): cada evento por su manejador. */
async function drain() {
  for (let i = 0; i < 5; i++) {
    const events = await claimPendingEvents(prisma);
    if (events.length === 0) return;
    for (const e of events) await handleDomainEvent(e, deps());
  }
}

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  await seedNmxCatalog(prisma, () => {});
  await seedBaseTrainings(prisma);
  const o = await prisma.user.create({ data: { email: 'owner@noti.test', name: 'Olga' } });
  const { organization, membership } = await createOrganization(prisma, o.id, {
    name: 'Noti',
    timezone: 'UTC',
  });
  owner = {
    user: { id: o.id, email: o.email, name: o.name, isPlatformAdmin: false },
    organization,
    membership: { id: membership.id, role: 'owner' },
    db: forTenant({ organizationId: organization.id, userId: o.id }, prisma),
  };
  const e = await prisma.user.create({ data: { email: 'editor@noti.test', name: 'Eva' } });
  const em = await prisma.membership.create({
    data: { organizationId: organization.id, userId: e.id, role: 'editor' },
  });
  editor = {
    user: { id: e.id, email: e.email, name: e.name, isPlatformAdmin: false },
    organization,
    membership: { id: em.id, role: 'editor' },
    db: forTenant({ organizationId: organization.id, userId: e.id }, prisma),
  };
  await drain();
  mail.sent = [];
}, 120_000);

describe('notificaciones', () => {
  it('tarea asignada a otra persona: campana + correo; a uno mismo, nada', async () => {
    await createTask(owner, {
      title: 'Revisar firewall',
      assigneeMembershipId: editor.membership.id,
    });
    await createTask(owner, { title: 'Mía', assigneeMembershipId: owner.membership.id });
    await drain();
    const list = await listNotifications(editor);
    expect(list.unread).toBe(1);
    expect(list.items[0]).toEqual(
      expect.objectContaining({
        title: 'Te asignaron una tarea: Revisar firewall',
        link: '/tasks?mine=1',
      }),
    );
    expect(mail.sent.map((m) => m.to)).toEqual(['editor@noti.test']);
    expect((await listNotifications(owner)).items).toHaveLength(0);
    // Cada uno solo ve y marca las suyas.
    expect(await markNotificationsRead(owner, { all: true })).toEqual({ updated: 0 });
    expect(await markNotificationsRead(editor, { all: true })).toEqual({ updated: 1 });
  });

  it('respeta la preferencia de correo (in-app siempre llega)', async () => {
    await setEmailPreferences(owner, {
      'task.assigned': true,
      'incident.created': false,
      'document.expired': true,
      'integration.failed': true,
    });
    expect((await getEmailPreferences(owner))['incident.created']).toBe(false);
    mail.sent = [];
    await createIncident(editor, { title: 'Ransomware', severity: 'critical' });
    await createIncident(editor, { title: 'Spam', severity: 'low' });
    await drain();
    const titles = (await listNotifications(owner)).items.map((i) => i.title);
    expect(titles.some((t) => /Incidente crítico INC1-\d{4}: Ransomware/.test(t))).toBe(true);
    expect(titles.some((t) => t.includes('Spam'))).toBe(false); // severidad baja: sin aviso
    expect(mail.sent.filter((m) => m.subject.includes('Ransomware'))).toHaveLength(0);
  });

  it('documento vencido: notifica y además recalcula cumplimiento', async () => {
    const doc = await prisma.document.create({
      data: {
        organizationId: owner.organization.id,
        kind: 'policy',
        name: 'Política',
        approvedAt: new Date(),
        ownerMembershipId: editor.membership.id,
      },
    });
    await prisma.domainEvent.create({
      data: {
        organizationId: owner.organization.id,
        type: 'document.status_changed',
        payload: { documentId: doc.id, from: 'approved', to: 'expired' },
      },
    });
    await drain();
    expect((await listNotifications(editor)).items[0]?.title).toBe('Documento vencido: Política');
  });

  it('recordatorios de capacitación: rota el enlace y respeta el máximo', async () => {
    await createPerson(owner, { firstName: 'Ana', lastName: 'Pérez', email: 'ana@noti.test' });
    const base = await prisma.training.findFirstOrThrow({ where: { organizationId: null } });
    await launchTrainingCampaign(owner, { trainingId: base.id, name: 'Anual' });
    mail.sent = [];
    await drain();
    const first = mail.sent.find((m) => m.to === 'ana@noti.test')!;
    const link1 = /\/t\/([\w-]+)/.exec(first.text)![1]!;
    const later = new Date(Date.now() + 4 * 86_400_000);
    expect(await queueTrainingReminders(prisma, later)).toEqual({ reminded: 1 });
    mail.sent = [];
    await drain();
    const reminder = mail.sent.find((m) => m.to === 'ana@noti.test')!;
    expect(reminder.subject).toMatch(/^Recordatorio:/);
    expect(/\/t\/([\w-]+)/.exec(reminder.text)![1]).not.toBe(link1);
    // Recién recordado: no se repite el mismo día.
    expect(await queueTrainingReminders(prisma, new Date())).toEqual({ reminded: 0 });
    // Tras el máximo (3), no se envían más.
    await prisma.trainingAssignment.updateMany({ data: { remindersSent: 3 } });
    expect(await queueTrainingReminders(prisma, new Date(Date.now() + 30 * 86_400_000))).toEqual({
      reminded: 0,
    });
  });
});
