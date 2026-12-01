import { afterAll, describe, expect, it } from 'vitest';
import { TENANT_MODELS } from '../src/tenant-models';
import { createTestPrisma } from '../src/testing';

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());

describe('RLS en la base de datos', () => {
  it('toda tabla tenant (y Organization) tiene RLS activo y política tenant_isolation', async () => {
    const rows = await prisma.$queryRaw<{ relname: string; rls: boolean; policies: bigint }[]>`
      SELECT c.relname, c.relrowsecurity AS rls,
             (SELECT count(*) FROM pg_policies p WHERE p.tablename = c.relname AND p.policyname = 'tenant_isolation') AS policies
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'`;
    const byName = new Map(rows.map((r) => [r.relname, r]));
    const missing = [...TENANT_MODELS, 'Organization'].filter((m) => {
      const r = byName.get(m);
      return !r || !r.rls || Number(r.policies) !== 1;
    });
    expect(missing, `Tablas tenant sin RLS: genera una migración con pnpm rls:sql`).toEqual([]);
  });

  it('el rol de aplicación no puede modificar ni borrar el audit log', async () => {
    const grants = await prisma.$queryRaw<{ privilege_type: string }[]>`
      SELECT privilege_type FROM information_schema.role_table_grants
      WHERE grantee = 'atalaya_app' AND table_name = 'AuditLog'`;
    const privs = grants.map((g) => g.privilege_type).sort();
    expect(privs).toEqual(['INSERT', 'SELECT']);
  });
});
