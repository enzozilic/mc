/**
 * Genera el SQL de roles, permisos y políticas RLS a partir de TENANT_MODELS.
 * Uso: pnpm --filter @atalaya/db rls:sql > prisma/migrations/<ts>_rls/migration.sql
 * Para tablas nuevas, genera una migración nueva y conserva solo lo que falte.
 */
import { pathToFileURL } from 'node:url';
import {
  AUTH_MODELS,
  GLOBAL_READABLE_MODELS,
  READ_ONLY_GLOBAL_MODELS,
  TENANT_MODELS,
} from './tenant-models';
import { APP_DB_ROLE } from './tenant';

const ORG = `current_setting('app.org_id', true)`;
const USER = `current_setting('app.user_id', true)`;

export function tenantPolicySql(model: string): string {
  const t = `"${model}"`;
  const lines = [`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;`];
  if (model === 'Membership') {
    lines.push(
      `CREATE POLICY tenant_isolation ON ${t} TO ${APP_DB_ROLE} USING ("organizationId" = ${ORG} OR "userId" = ${USER}) WITH CHECK ("organizationId" = ${ORG});`,
    );
  } else if ((GLOBAL_READABLE_MODELS as readonly string[]).includes(model)) {
    lines.push(
      `CREATE POLICY tenant_isolation ON ${t} TO ${APP_DB_ROLE} USING ("organizationId" IS NULL OR "organizationId" = ${ORG}) WITH CHECK ("organizationId" = ${ORG});`,
    );
  } else {
    lines.push(
      `CREATE POLICY tenant_isolation ON ${t} TO ${APP_DB_ROLE} USING ("organizationId" = ${ORG}) WITH CHECK ("organizationId" = ${ORG});`,
    );
  }
  return lines.join('\n');
}

export function fullRlsSql(): string {
  const out: string[] = [];
  out.push(`-- Generado por packages/db/src/rls-sql.ts. Ver docs/ARCHITECTURE.md §4.`);
  out.push(`DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${APP_DB_ROLE}') THEN
    CREATE ROLE ${APP_DB_ROLE} NOLOGIN NOBYPASSRLS;
  END IF;
END $$;`);
  out.push(`GRANT ${APP_DB_ROLE} TO CURRENT_USER;`);
  out.push(`GRANT USAGE ON SCHEMA public TO ${APP_DB_ROLE};`);
  out.push(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_DB_ROLE};`,
  );
  out.push(
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP_DB_ROLE};`,
  );
  out.push(`REVOKE ALL ON "_prisma_migrations" FROM ${APP_DB_ROLE};`);
  for (const m of AUTH_MODELS) out.push(`REVOKE ALL ON "${m}" FROM ${APP_DB_ROLE};`);
  for (const m of READ_ONLY_GLOBAL_MODELS)
    out.push(`REVOKE INSERT, UPDATE, DELETE ON "${m}" FROM ${APP_DB_ROLE};`);
  out.push(`REVOKE DELETE ON "User" FROM ${APP_DB_ROLE};`);
  out.push(`-- Audit log append-only`);
  out.push(`REVOKE UPDATE, DELETE ON "AuditLog" FROM ${APP_DB_ROLE};`);
  out.push(`-- Organization: visible si es la activa o si el usuario es miembro`);
  out.push(`ALTER TABLE "Organization" ENABLE ROW LEVEL SECURITY;`);
  out.push(
    `CREATE POLICY tenant_isolation ON "Organization" TO ${APP_DB_ROLE} USING ("id" = ${ORG} OR EXISTS (SELECT 1 FROM "Membership" m WHERE m."organizationId" = "Organization"."id" AND m."userId" = ${USER})) WITH CHECK ("id" = ${ORG});`,
  );
  out.push(`REVOKE INSERT, DELETE ON "Organization" FROM ${APP_DB_ROLE};`);
  for (const m of TENANT_MODELS) out.push(tenantPolicySql(m));
  return out.join('\n\n') + '\n';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.stdout.write(fullRlsSql());
}
