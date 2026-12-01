import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { forTenant, TenantViolationError } from '../src/tenant';
import { createOrgWithOwner, createTestPrisma, resetDatabase } from '../src/testing';

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());

async function twoOrgs() {
  const a = await createOrgWithOwner(prisma, 'OrgA');
  const b = await createOrgWithOwner(prisma, 'OrgB');
  const dbA = forTenant({ organizationId: a.org.id, userId: a.user.id }, prisma);
  const dbB = forTenant({ organizationId: b.org.id, userId: b.user.id }, prisma);
  return { a, b, dbA, dbB };
}

describe('aislamiento por organización', () => {
  beforeEach(() => resetDatabase(prisma));

  it('create asigna la organización del contexto y las lecturas no cruzan tenants', async () => {
    const { a, b, dbA, dbB } = await twoOrgs();
    const dep = await dbA.run((tx) =>
      tx.department.create({ data: { organizationId: a.org.id, name: 'Tecnología' } }),
    );
    expect(dep.organizationId).toBe(a.org.id);
    await dbB.run((tx) =>
      tx.department.create({ data: { organizationId: b.org.id, name: 'Comercial' } }),
    );

    const seenByA = await dbA.run((tx) => tx.department.findMany());
    expect(seenByA.map((d) => d.name)).toEqual(['Tecnología']);
    expect(await dbB.run((tx) => tx.department.findUnique({ where: { id: dep.id } }))).toBeNull();
    expect(await dbB.run((tx) => tx.department.count())).toBe(1);
  });

  it('create con relación (entrada checked) usa connect de la organización', async () => {
    const { a, dbA } = await twoOrgs();
    const person = await dbA.run(async (tx) => {
      const dep = await tx.department.create({
        data: { organizationId: a.org.id, name: 'Operaciones' },
      });
      return tx.person.create({
        data: {
          organization: { connect: { id: a.org.id } },
          firstName: 'Ana',
          lastName: 'Pérez',
          email: 'ana@demo.cl',
          department: { connect: { id: dep.id } },
        },
      });
    });
    expect(person.organizationId).toBe(a.org.id);
  });

  it('no se puede actualizar ni borrar datos de otra organización', async () => {
    const { a, dbA, dbB } = await twoOrgs();
    const dep = await dbA.run((tx) =>
      tx.department.create({ data: { organizationId: a.org.id, name: 'Marketing' } }),
    );
    await expect(
      dbB.run((tx) => tx.department.update({ where: { id: dep.id }, data: { name: 'X' } })),
    ).rejects.toThrow();
    const res = await dbB.run((tx) => tx.department.deleteMany({ where: { id: dep.id } }));
    expect(res.count).toBe(0);
    expect(await dbA.run((tx) => tx.department.count())).toBe(1);
  });

  it('rechaza escribir con organizationId ajeno', async () => {
    const { b, dbA } = await twoOrgs();
    await expect(
      dbA.run((tx) => tx.department.create({ data: { name: 'X', organizationId: b.org.id } })),
    ).rejects.toBeInstanceOf(TenantViolationError);
  });

  it('RLS bloquea aunque se salte la extensión (SQL crudo)', async () => {
    const { a, dbA, dbB } = await twoOrgs();
    await dbA.run((tx) =>
      tx.department.create({ data: { organizationId: a.org.id, name: 'Innovación' } }),
    );
    const raw = await dbB.run(
      (tx) =>
        tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM "Department" WHERE "organizationId" = ${a.org.id}`,
    );
    expect(raw).toEqual([]);
    await expect(
      dbB.run(
        (tx) =>
          tx.$executeRaw`INSERT INTO "Department" (id, "organizationId", name, "updatedAt") VALUES ('x1', ${a.org.id}, 'Hack', now())`,
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('Organization solo es visible si es la activa o el usuario es miembro', async () => {
    const { a, b, dbA } = await twoOrgs();
    const orgs = await dbA.run((tx) => tx.organization.findMany({ select: { id: true } }));
    expect(orgs.map((o) => o.id)).toEqual([a.org.id]);
    expect(orgs.map((o) => o.id)).not.toContain(b.org.id);
  });

  it('las membresías propias en otras organizaciones son visibles (selector de organización)', async () => {
    const { a, b, dbA } = await twoOrgs();
    await prisma.membership.create({
      data: { organizationId: b.org.id, userId: a.user.id, role: 'viewer' },
    });
    // Dentro del tenant A la extensión filtra por A...
    const scoped = await dbA.run((tx) => tx.membership.findMany());
    expect(scoped.every((m) => m.organizationId === a.org.id)).toBe(true);
    // ...pero RLS permite listar las propias para el selector (consulta cruda).
    const own = await dbA.run(
      (tx) =>
        tx.$queryRaw<
          { organizationId: string }[]
        >`SELECT "organizationId" FROM "Membership" WHERE "userId" = ${a.user.id}`,
    );
    expect(own.map((m) => m.organizationId).sort()).toEqual([a.org.id, b.org.id].sort());
  });

  it('audit log es append-only para el rol de aplicación', async () => {
    const { a, dbA } = await twoOrgs();
    const log = await dbA.run((tx) =>
      tx.auditLog.create({
        data: { organizationId: a.org.id, action: 'test.created', entityType: 'Test' },
      }),
    );
    await expect(
      dbA.run((tx) => tx.auditLog.update({ where: { id: log.id }, data: { action: 'tampered' } })),
    ).rejects.toThrow(/permission denied/);
  });

  it('capacitaciones globales (organizationId nulo) son legibles por todos, no modificables', async () => {
    const { a, dbA, dbB } = await twoOrgs();
    await prisma.training.create({ data: { title: 'Global', contentType: 'text' } });
    await dbA.run((tx) =>
      tx.training.create({
        data: { organizationId: a.org.id, title: 'Propia A', contentType: 'text' },
      }),
    );
    const seenByB = await dbB.run((tx) => tx.training.findMany({ orderBy: { title: 'asc' } }));
    expect(seenByB.map((t) => t.title)).toEqual(['Global']);
    const res = await dbB.run((tx) => tx.training.updateMany({ data: { title: 'X' } }));
    expect(res.count).toBe(0);
  });
});
