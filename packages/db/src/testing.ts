/** Utilidades para tests de integración con Postgres real. */
import { createPrismaClient, type SystemPrisma } from './client';

export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL no está definida');
  return url;
}

export function createTestPrisma(): SystemPrisma {
  return createPrismaClient(testDatabaseUrl());
}

/** Vacía todas las tablas (excepto migraciones). */
export async function resetDatabase(prisma: SystemPrisma): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const list = rows.map((r) => `"${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

let seq = 0;
export async function createOrgWithOwner(prisma: SystemPrisma, label: string) {
  seq += 1;
  const slug = `${label.toLowerCase()}-${Date.now()}-${seq}`;
  const user = await prisma.user.create({ data: { email: `${slug}@test.local`, name: label } });
  const org = await prisma.organization.create({ data: { name: label, slug } });
  const membership = await prisma.membership.create({
    data: { organizationId: org.id, userId: user.id, role: 'owner' },
  });
  return { user, org, membership };
}
