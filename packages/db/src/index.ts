// API pública de @atalaya/db. El cliente sin alcance está en '@atalaya/db/unsafe'.
export { forTenant, TenantViolationError, APP_DB_ROLE } from './tenant';
export type { TenantDb, TenantTx, TenantScope } from './tenant';
export { TENANT_MODELS, GLOBAL_READABLE_MODELS } from './tenant-models';
export { Prisma } from './generated/prisma/client';
export * from './generated/prisma/enums';
export type * from './generated/prisma/models';
