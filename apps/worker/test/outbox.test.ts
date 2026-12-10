import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createOrganization, inviteMember, type RequestContext } from '@atalaya/core';
import { forTenant } from '@atalaya/db';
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

describe('outbox → correo de invitación', () => {
  beforeEach(() => resetDatabase(prisma));

  it('reclama el evento una sola vez, envía el correo y borra el token del payload', async () => {
    const owner = await prisma.user.create({ data: { email: 'o@acme.cl', name: 'Olga' } });
    const { organization, membership } = await createOrganization(prisma, owner.id, {
      name: 'Acme',
      timezone: 'UTC',
    });
    const ctx: RequestContext = {
      user: { id: owner.id, email: owner.email, name: owner.name, isPlatformAdmin: false },
      organization,
      membership: { id: membership.id, role: 'owner' },
      db: forTenant({ organizationId: organization.id, userId: owner.id }, prisma),
    };
    await inviteMember(ctx, { email: 'nuevo@acme.cl', role: 'viewer' });

    const claimed = await claimPendingEvents(prisma);
    expect(claimed).toHaveLength(1);
    expect(await claimPendingEvents(prisma)).toHaveLength(0);

    const mail = new MemoryMail();
    await handleDomainEvent(claimed[0]!, {
      prisma,
      mail,
      appUrl: 'http://app.test',
      appName: 'Panoptes',
    });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toBe('nuevo@acme.cl');
    expect(mail.sent[0]!.text).toMatch(/http:\/\/app\.test\/invite\/[\w-]+/);

    const stored = await prisma.domainEvent.findUniqueOrThrow({ where: { id: claimed[0]!.id } });
    expect(stored.payload).not.toHaveProperty('token');
  });
});
