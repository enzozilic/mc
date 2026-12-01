import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import {
  acceptInvitation,
  changeMemberRole,
  createOrganization,
  DomainError,
  getInvitationPreview,
  inviteMember,
  listMembers,
  listUserOrganizations,
  setMemberStatus,
  type RequestContext,
} from '../src';

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());

async function makeUser(email: string) {
  return prisma.user.create({ data: { email, name: email.split('@')[0] } });
}

function ctxFor(
  user: { id: string; email: string; name: string | null },
  org: { id: string; name: string; slug: string; timezone: string },
  membership: { id: string; role: RequestContext['membership']['role'] },
): RequestContext {
  return {
    user: { ...user, isPlatformAdmin: false },
    organization: org,
    membership,
    db: forTenant({ organizationId: org.id, userId: user.id }, prisma),
  };
}

describe('organizaciones, miembros e invitaciones', () => {
  beforeEach(() => resetDatabase(prisma));

  it('crear organización deja al usuario como owner y registra auditoría', async () => {
    const u = await makeUser('ana@acme.cl');
    const { organization, membership } = await createOrganization(prisma, u.id, {
      name: 'Acme Ltda',
      timezone: 'America/Santiago',
    });
    expect(organization.slug).toBe('acme-ltda');
    expect(membership.role).toBe('owner');
    const orgs = await listUserOrganizations(prisma, u.id);
    expect(orgs.map((o) => o.name)).toEqual(['Acme Ltda']);
    const logs = await prisma.auditLog.findMany({ where: { organizationId: organization.id } });
    expect(logs.map((l) => l.action)).toContain('organization.created');
  });

  it('slug único aunque el nombre se repita', async () => {
    const u = await makeUser('x@acme.cl');
    const a = await createOrganization(prisma, u.id, { name: 'Acme', timezone: 'UTC' });
    const b = await createOrganization(prisma, u.id, { name: 'Acme', timezone: 'UTC' });
    expect(a.organization.slug).not.toBe(b.organization.slug);
  });

  it('flujo completo: invitar → evento en outbox → aceptar → miembro con rol', async () => {
    const owner = await makeUser('owner@acme.cl');
    const { organization, membership } = await createOrganization(prisma, owner.id, {
      name: 'Acme',
      timezone: 'UTC',
    });
    const ctx = ctxFor(owner, organization, { id: membership.id, role: 'owner' });

    const inv = await inviteMember(ctx, { email: 'Editor@Acme.cl', role: 'editor' });
    expect(inv.email).toBe('editor@acme.cl');
    const event = await prisma.domainEvent.findFirstOrThrow({ where: { type: 'member.invited' } });
    const token = (event.payload as { token: string }).token;
    expect(inv.tokenHash).not.toBe(token);

    expect(await getInvitationPreview(prisma, token)).toMatchObject({
      state: 'valid',
      organizationName: 'Acme',
      role: 'editor',
    });

    const intruder = await makeUser('otro@acme.cl');
    await expect(acceptInvitation(prisma, token, intruder)).rejects.toMatchObject({
      code: 'invitation_email_mismatch',
    });

    const editor = await makeUser('editor@acme.cl');
    const m = await acceptInvitation(prisma, token, editor);
    expect(m.role).toBe('editor');
    await expect(acceptInvitation(prisma, token, editor)).rejects.toMatchObject({
      code: 'invitation_invalid',
    });

    const { members, invitations } = await listMembers(ctx);
    expect(members).toHaveLength(2);
    expect(invitations).toHaveLength(0);
  });

  it('invitar a un auditor exige vencimiento y la membresía lo hereda', async () => {
    const owner = await makeUser('o@acme.cl');
    const { organization, membership } = await createOrganization(prisma, owner.id, {
      name: 'Acme',
      timezone: 'UTC',
    });
    const ctx = ctxFor(owner, organization, { id: membership.id, role: 'owner' });
    await expect(
      inviteMember(ctx, { email: 'aud@ext.com', role: 'auditor' }),
    ).rejects.toBeInstanceOf(DomainError);
    const expiresAt = new Date(Date.now() + 30 * 86_400_000);
    await inviteMember(ctx, { email: 'aud@ext.com', role: 'auditor', expiresAt });
    const token = ((await prisma.domainEvent.findFirstOrThrow()).payload as { token: string })
      .token;
    const auditor = await makeUser('aud@ext.com');
    const m = await acceptInvitation(prisma, token, auditor);
    expect(m.expiresAt?.toISOString()).toBe(expiresAt.toISOString());
  });

  it('una membresía vencida deja de dar acceso', async () => {
    const owner = await makeUser('o2@acme.cl');
    const { organization } = await createOrganization(prisma, owner.id, {
      name: 'Acme',
      timezone: 'UTC',
    });
    const aud = await makeUser('a2@ext.com');
    await prisma.membership.create({
      data: {
        organizationId: organization.id,
        userId: aud.id,
        role: 'auditor',
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    expect(await listUserOrganizations(prisma, aud.id)).toEqual([]);
  });

  it('un viewer no puede invitar; no se puede desactivar al último owner', async () => {
    const owner = await makeUser('o3@acme.cl');
    const { organization, membership } = await createOrganization(prisma, owner.id, {
      name: 'Acme',
      timezone: 'UTC',
    });
    const viewer = await makeUser('v@acme.cl');
    const vm = await prisma.membership.create({
      data: { organizationId: organization.id, userId: viewer.id, role: 'viewer' },
    });
    const vctx = ctxFor(viewer, organization, { id: vm.id, role: 'viewer' });
    await expect(inviteMember(vctx, { email: 'z@acme.cl', role: 'viewer' })).rejects.toMatchObject({
      code: 'forbidden',
    });

    const admin = await makeUser('ad@acme.cl');
    const am = await prisma.membership.create({
      data: { organizationId: organization.id, userId: admin.id, role: 'admin' },
    });
    const actx = ctxFor(admin, organization, { id: am.id, role: 'admin' });
    await expect(
      setMemberStatus(actx, membership.id, { status: 'disabled' }),
    ).rejects.toMatchObject({ details: { reason: 'only_owner_manages_owners' } });
    await changeMemberRole(actx, vm.id, { role: 'editor' });
    const logs = await prisma.auditLog.findMany({ where: { action: 'member.role_changed' } });
    expect(logs).toHaveLength(1);
    expect(logs[0]?.before).toMatchObject({ role: 'viewer' });
  });

  it('los servicios de un tenant no ven miembros de otro', async () => {
    const u1 = await makeUser('u1@a.cl');
    const u2 = await makeUser('u2@b.cl');
    const a = await createOrganization(prisma, u1.id, { name: 'Org A', timezone: 'UTC' });
    await createOrganization(prisma, u2.id, { name: 'Org B', timezone: 'UTC' });
    const ctx = ctxFor(u1, a.organization, { id: a.membership.id, role: 'owner' });
    const { members } = await listMembers(ctx);
    expect(members.map((m) => m.user.email)).toEqual(['u1@a.cl']);
  });
});
