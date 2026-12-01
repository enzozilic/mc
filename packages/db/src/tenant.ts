import type { ITXClientDenyList } from '@prisma/client/runtime/client';
import { Prisma } from './generated/prisma/client';
import { getSystemPrisma, type SystemPrisma } from './client';
import { GLOBAL_READABLE_MODELS, TENANT_MODELS } from './tenant-models';

export const APP_DB_ROLE = 'atalaya_app';

export class TenantViolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TenantViolationError';
  }
}

const TENANT_SET = new Set<string>(TENANT_MODELS);
const GLOBAL_READABLE = new Set<string>(GLOBAL_READABLE_MODELS);

const READ_OPS = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'count',
  'aggregate',
  'groupBy',
]);
const UNIQUE_OPS = new Set(['findUnique', 'findUniqueOrThrow', 'update', 'delete']);
const BULK_WRITE_OPS = new Set(['updateMany', 'updateManyAndReturn', 'deleteMany']);

type Data = Record<string, unknown>;

function isRelationWrite(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.some((k) =>
    ['connect', 'create', 'connectOrCreate', 'createMany', 'set', 'disconnect'].includes(k),
  );
}

/** Asigna la organización a un `data` de creación, respetando entradas checked/unchecked. */
export function withOrganization(data: unknown, organizationId: string): Data {
  if (!data || typeof data !== 'object') throw new TenantViolationError('data inválido');
  const d = { ...(data as Data) };
  if ('organizationId' in d && d.organizationId !== organizationId) {
    throw new TenantViolationError('Intento de escribir en otra organización');
  }
  if ('organization' in d) {
    const rel = d.organization as { connect?: { id?: string } } | undefined;
    if (rel?.connect?.id !== organizationId) {
      throw new TenantViolationError('Intento de conectar otra organización');
    }
    return d;
  }
  const checked = Object.values(d).some(isRelationWrite);
  if (checked) {
    delete d.organizationId;
    d.organization = { connect: { id: organizationId } };
  } else {
    d.organizationId = organizationId;
  }
  return d;
}

/** Añade el filtro de organización a un `where` (único o no). */
export function scopeWhere(where: unknown, organizationId: string, allowGlobal = false): Data {
  const w = { ...((where as Data | undefined) ?? {}) };
  if ('organizationId' in w && w.organizationId !== organizationId) {
    throw new TenantViolationError('Filtro de organización distinto al del contexto');
  }
  if (allowGlobal) {
    delete w.organizationId;
    const existingAnd = w.AND ? (Array.isArray(w.AND) ? w.AND : [w.AND]) : [];
    w.AND = [...existingAnd, { OR: [{ organizationId }, { organizationId: null }] }];
    return w;
  }
  w.organizationId = organizationId;
  return w;
}

export function tenantScopeExtension(organizationId: string) {
  return Prisma.defineExtension({
    name: 'tenant-scope',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_SET.has(model)) return query(args);
          const a = { ...(args as Data) };
          const allowGlobal = GLOBAL_READABLE.has(model);
          if (operation === 'create') {
            a.data = withOrganization(a.data, organizationId);
          } else if (operation === 'createMany' || operation === 'createManyAndReturn') {
            a.data = Array.isArray(a.data)
              ? a.data.map((d) => withOrganization(d, organizationId))
              : withOrganization(a.data, organizationId);
          } else if (operation === 'upsert') {
            a.where = scopeWhere(a.where, organizationId);
            a.create = withOrganization(a.create, organizationId);
          } else if (READ_OPS.has(operation)) {
            a.where = scopeWhere(a.where, organizationId, allowGlobal);
          } else if (UNIQUE_OPS.has(operation)) {
            const readOnly = operation.startsWith('find');
            a.where = scopeWhere(a.where, organizationId, readOnly && allowGlobal);
          } else if (BULK_WRITE_OPS.has(operation)) {
            a.where = scopeWhere(a.where, organizationId);
          } else {
            throw new TenantViolationError(`Operación no soportada en modelo tenant: ${operation}`);
          }
          return query(a);
        },
      },
    },
  });
}

function makeScoped(base: SystemPrisma, organizationId: string) {
  return base.$extends(tenantScopeExtension(organizationId));
}
type ScopedClient = ReturnType<typeof makeScoped>;
/** Cliente transaccional con alcance de tenant y RLS activo. */
export type TenantTx = Omit<ScopedClient, ITXClientDenyList>;

export interface TenantScope {
  organizationId: string;
  userId?: string | null;
}

export interface TenantDb {
  readonly organizationId: string;
  /** Ejecuta `fn` en una transacción con RLS (`SET LOCAL ROLE atalaya_app`). */
  run<T>(fn: (tx: TenantTx) => Promise<T>, opts?: { timeout?: number }): Promise<T>;
}

/** Devuelve el acceso a datos de una organización. Única puerta para el código de aplicación. */
export function forTenant(scope: TenantScope, base: SystemPrisma = getSystemPrisma()): TenantDb {
  if (!scope.organizationId) throw new TenantViolationError('organizationId requerido');
  const scoped = makeScoped(base, scope.organizationId);
  return {
    organizationId: scope.organizationId,
    run(fn, opts) {
      return scoped.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.org_id', ${scope.organizationId}, true), set_config('app.user_id', ${scope.userId ?? ''}, true)`;
          await tx.$executeRawUnsafe(`SET LOCAL ROLE ${APP_DB_ROLE}`);
          return fn(tx as TenantTx);
        },
        { timeout: opts?.timeout ?? 15_000 },
      );
    },
  };
}
