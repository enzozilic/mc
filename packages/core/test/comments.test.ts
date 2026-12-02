import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createOrgWithOwner, createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import { seedPlatform } from '@atalaya/db/seed';
import {
  addComment,
  createDocument,
  deleteComment,
  listComments,
  setDocumentOwner,
  type RequestContext,
} from '../src';

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());
let owner: RequestContext;
let editor: RequestContext;
let viewer: RequestContext;
let outsider: RequestContext;

async function ctxFor(name: string): Promise<RequestContext> {
  const { user, org, membership } = await createOrgWithOwner(prisma, name);
  return {
    user: { ...user, isPlatformAdmin: false },
    organization: { id: org.id, name: org.name, slug: org.slug, timezone: 'UTC' },
    membership: { id: membership.id, role: 'owner' },
    db: forTenant({ organizationId: org.id, userId: user.id }, prisma),
  };
}
async function member(base: RequestContext, email: string, role: 'editor' | 'viewer') {
  const u = await prisma.user.create({ data: { email, name: email } });
  const m = await prisma.membership.create({
    data: { organizationId: base.organization.id, userId: u.id, role },
  });
  return { ...base, user: { ...u, isPlatformAdmin: false }, membership: { id: m.id, role } };
}

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  owner = await ctxFor('Coment');
  outsider = await ctxFor('Ajena');
  editor = await member(owner, 'ed@coment.test', 'editor');
  viewer = await member(owner, 'vi@coment.test', 'viewer');
}, 120_000);

describe('comentarios y responsables', () => {
  it('comenta, notifica al responsable y respeta autoría y organización', async () => {
    const doc = await createDocument(owner, { name: 'Política' });
    await setDocumentOwner(owner, doc.id, { ownerMembershipId: owner.membership.id });
    const c = await addComment(editor, {
      entityType: 'Document',
      entityId: doc.id,
      body: ' Hola ',
    });
    expect(c.body).toBe('Hola');
    const ev = await prisma.domainEvent.findFirst({ where: { type: 'comment.created' } });
    expect(ev?.payload).toMatchObject({ membershipId: owner.membership.id });

    const list = await listComments(viewer, 'Document', doc.id);
    expect(list).toHaveLength(1);
    expect(list[0]!.mine).toBe(false);

    await expect(
      addComment(viewer, { entityType: 'Document', entityId: doc.id, body: 'x' }),
    ).rejects.toThrow();
    // Otra organización: no ve ni comenta el documento.
    await expect(listComments(outsider, 'Document', doc.id)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(
      addComment(outsider, { entityType: 'Document', entityId: doc.id, body: 'x' }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(deleteComment(outsider, c.id)).rejects.toMatchObject({ code: 'not_found' });
    // Responsable de otra organización: inválido.
    await expect(
      setDocumentOwner(owner, doc.id, { ownerMembershipId: outsider.membership.id }),
    ).rejects.toMatchObject({ code: 'validation' });

    const mine = await addComment(owner, { entityType: 'Document', entityId: doc.id, body: 'mío' });
    await expect(deleteComment(editor, mine.id)).rejects.toMatchObject({ code: 'forbidden' });
    await deleteComment(owner, c.id); // moderación
    await deleteComment(owner, mine.id);
    expect(await listComments(owner, 'Document', doc.id)).toHaveLength(0);
  });
});
