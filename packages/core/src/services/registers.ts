/**
 * Registros de la Fase 3: Personal, Activos, Riesgos y Accesos (matrices del SGSI).
 * Todos los cambios quedan en el audit log y emiten un evento que recalcula el
 * cumplimiento (evidencias de tipo `matrix`).
 */
import { z } from 'zod';
import { RISK_CATALOG } from '@atalaya/catalog';
import { createXlsx, isZip, readXlsxRows } from '../lib/xlsx';
import type { Prisma, TenantTx } from '@atalaya/db';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent, type AuditActor } from '../audit';
import { DomainError } from '../lib/errors';
import { optionalDateInput, requiredDateInput } from '../lib/input';
import { inSequence } from '../lib/sequence';
import {
  accessIssues,
  assetGaps,
  diffSnapshots,
  parseRiskMatrixConfig,
  previewPeopleImport,
  riskGaps,
  riskLevel,
  riskScore,
  toCsv,
  type SnapshotRow,
} from '../registers/rules';

export const REGISTER_EVENTS = ['register.changed'] as const;

type Matrix = 'assets' | 'risks' | 'access';

async function changed(
  tx: TenantTx,
  ctx: RequestContext,
  matrix: Matrix | 'staff',
  e: {
    action: string;
    entityType: string;
    entityId: string;
    before?: unknown;
    after?: unknown;
  },
) {
  await audit(tx, ctx, e);
  await emitEvent(tx, ctx, 'register.changed', { matrix, action: e.action, entityId: e.entityId });
}

/** Siguiente código legible por organización y año (D-10): A12-2026, R3-2026. */
export async function nextCode(
  tx: TenantTx,
  organizationId: string,
  prefix: 'A' | 'R',
  now = new Date(),
) {
  const year = now.getUTCFullYear();
  const seq = await tx.orgSequence.upsert({
    where: { organizationId_name_year: { organizationId, name: prefix, year } },
    update: { value: { increment: 1 } },
    create: { organizationId, name: prefix, year, value: 1 },
  });
  return `${prefix}${seq.value}-${year}`;
}

const optionalDate = optionalDateInput;

const optionalId = z
  .union([z.string().min(1), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' ? null : v));

// ── Personal ─────────────────────────────────────────────────────────────

export const personSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.email('Correo inválido').trim().toLowerCase(),
  departmentId: optionalId,
  position: z.string().trim().max(120).optional().nullable(),
  hireDate: optionalDate,
});

export async function listStaff(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run((tx) =>
    inSequence([
      tx.person.findMany({
        orderBy: [{ status: 'asc' }, { lastName: 'asc' }],
        include: {
          department: { select: { name: true } },
          accessGrants: { where: { revokedAt: null }, select: { id: true } },
        },
      }),
      tx.department.findMany({ orderBy: { name: 'asc' } }),
    ]),
  );
}

export async function createPerson(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = personSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    if (await tx.person.findFirst({ where: { email: input.email } })) {
      throw new DomainError('conflict', 'person_email_taken');
    }
    const p = await tx.person.create({ data: { organizationId: ctx.organization.id, ...input } });
    await changed(tx, ctx, 'staff', {
      action: 'person.created',
      entityType: 'Person',
      entityId: p.id,
      after: p,
    });
    return p;
  });
}

export async function updatePerson(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = personSchema.partial().parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await tx.person.findUnique({ where: { id } });
    if (!before) throw new DomainError('not_found');
    const p = await tx.person.update({ where: { id }, data: input });
    await changed(tx, ctx, 'staff', {
      action: 'person.updated',
      entityType: 'Person',
      entityId: id,
      before,
      after: p,
    });
    return p;
  });
}

/**
 * Baja: la persona queda inactiva. Sus accesos activos pasan a ser "bajas
 * incompletas" hasta revocarlos con evidencia (evento `person.terminated`).
 */
export async function terminatePerson(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const { terminationDate } = z.object({ terminationDate: requiredDateInput }).parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await tx.person.findUnique({ where: { id } });
    if (!before) throw new DomainError('not_found');
    if (before.status === 'inactive') throw new DomainError('conflict', 'already_terminated');
    const p = await tx.person.update({
      where: { id },
      data: { status: 'inactive', terminationDate },
    });
    const pending = await tx.accessGrant.count({ where: { personId: id, revokedAt: null } });
    await audit(tx, ctx, {
      action: 'person.terminated',
      entityType: 'Person',
      entityId: id,
      before,
      after: p,
    });
    await emitEvent(tx, ctx, 'person.terminated', { personId: id, pendingAccessGrants: pending });
    await emitEvent(tx, ctx, 'register.changed', {
      matrix: 'access',
      action: 'person.terminated',
      entityId: id,
    });
    return { person: p, pendingAccessGrants: pending };
  });
}

export async function createDepartment(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const { name } = z.object({ name: z.string().trim().min(2).max(80) }).parse(raw);
  return ctx.db.run(async (tx) => {
    const d = await tx.department.upsert({
      where: { organizationId_name: { organizationId: ctx.organization.id, name } },
      update: {},
      create: { organizationId: ctx.organization.id, name },
    });
    await audit(tx, ctx, {
      action: 'department.created',
      entityType: 'Department',
      entityId: d.id,
      after: d,
    });
    return d;
  });
}

/** Primera hoja de un XLSX como CSV (mismo validador que el CSV). */
function xlsxToCsv(bytes: Uint8Array): string {
  if (!isZip(bytes)) return new TextDecoder().decode(bytes);
  try {
    return toCsv(readXlsxRows(bytes, 2100));
  } catch (e) {
    throw new DomainError(
      'validation',
      (e as Error).message === 'xlsx_too_large' ? 'file_too_large' : 'xlsx_invalid',
    );
  }
}

/**
 * Importación de personal desde CSV o XLSX. `dryRun` devuelve la vista previa; al
 * confirmar, crea las personas nuevas, actualiza las existentes (por correo) y
 * crea los departamentos que falten. Todo o nada.
 */
export async function importStaff(
  ctx: RequestContext,
  file: string | Uint8Array,
  opts: { dryRun: boolean },
) {
  requirePermission(ctx, 'sgsi:write');
  const csv = typeof file === 'string' ? file : xlsxToCsv(file);
  const preview = previewPeopleImport(csv);
  if (opts.dryRun || preview.errors.length > 0) {
    return { ...preview, created: 0, updated: 0, applied: false };
  }
  return ctx.db.run(async (tx) => {
    const depIds = new Map<string, string>();
    let created = 0;
    let updated = 0;
    for (const row of preview.valid) {
      let departmentId: string | null = null;
      if (row.department) {
        departmentId = depIds.get(row.department) ?? null;
        if (!departmentId) {
          const d = await tx.department.upsert({
            where: {
              organizationId_name: { organizationId: ctx.organization.id, name: row.department },
            },
            update: {},
            create: { organizationId: ctx.organization.id, name: row.department },
          });
          departmentId = d.id;
          depIds.set(row.department, d.id);
        }
      }
      const data = {
        firstName: row.firstName,
        lastName: row.lastName,
        departmentId,
        position: row.position,
        hireDate: row.hireDate,
      };
      const existing = await tx.person.findFirst({ where: { email: row.email } });
      if (existing) {
        await tx.person.update({ where: { id: existing.id }, data });
        updated += 1;
      } else {
        await tx.person.create({
          data: {
            organizationId: ctx.organization.id,
            email: row.email,
            ...data,
            externalSource: 'csv',
          },
        });
        created += 1;
      }
    }
    await changed(tx, ctx, 'staff', {
      action: 'person.imported',
      entityType: 'Person',
      entityId: ctx.organization.id,
      after: { created, updated },
    });
    return { ...preview, created, updated, applied: true };
  });
}

/**
 * Sincroniza el personal desde un directorio (Google Workspace / Microsoft 365):
 * crea a quienes faltan, vincula por correo a los existentes y actualiza cargo y
 * departamento. No da de baja automáticamente: las cuentas suspendidas en el
 * directorio se informan para que la organización haga el offboarding con sus reglas.
 */
export async function syncDirectoryPeople(
  tx: TenantTx,
  organizationId: string,
  source: string,
  people: readonly {
    externalId: string;
    email: string;
    firstName: string;
    lastName: string;
    department: string | null;
    position: string | null;
    active: boolean;
  }[],
) {
  const existing = await tx.person.findMany();
  const byExt = new Map(
    existing.filter((p) => p.externalSource === source).map((p) => [p.externalId, p]),
  );
  const byEmail = new Map(existing.map((p) => [p.email.toLowerCase(), p]));
  const deps = new Map((await tx.department.findMany()).map((d) => [d.name.toLowerCase(), d.id]));
  const depId = async (name: string | null) => {
    if (!name) return undefined;
    const k = name.toLowerCase();
    if (!deps.has(k)) {
      const d = await tx.department.create({ data: { organizationId, name } });
      deps.set(k, d.id);
    }
    return deps.get(k);
  };
  let created = 0;
  let updated = 0;
  const suspended: string[] = [];
  for (const p of people.slice(0, 20_000)) {
    const match = byExt.get(p.externalId) ?? byEmail.get(p.email);
    if (!p.active) {
      if (match && match.status === 'active') suspended.push(p.email);
      continue;
    }
    const departmentId = await depId(p.department);
    if (match) {
      await tx.person.update({
        where: { id: match.id },
        data: {
          externalSource: source,
          externalId: p.externalId,
          ...(p.position ? { position: p.position } : {}),
          ...(departmentId ? { departmentId } : {}),
        },
      });
      updated += 1;
    } else {
      await tx.person.create({
        data: {
          organizationId,
          email: p.email,
          firstName: p.firstName,
          lastName: p.lastName || '—',
          position: p.position,
          departmentId: departmentId ?? null,
          externalSource: source,
          externalId: p.externalId,
        },
      });
      byEmail.set(p.email, { email: p.email } as never);
      created += 1;
    }
  }
  if (created + updated > 0) {
    const actor = { organization: { id: organizationId } } as AuditActor;
    await audit(tx, actor, {
      action: 'person.directory_synced',
      entityType: 'Person',
      entityId: organizationId,
      after: { source, created, updated, suspended: suspended.length },
    });
    await emitEvent(tx, actor, 'register.changed', {
      matrix: 'staff',
      action: 'person.directory_synced',
      entityId: organizationId,
    });
  }
  return { created, updated, suspended: suspended.length, suspendedEmails: suspended.slice(0, 50) };
}

// ── Activos ──────────────────────────────────────────────────────────────

const ASSET_TYPES = [
  'hardware',
  'physical_location',
  'human_resource',
  'service',
  'software',
  'application',
  'other',
] as const;
const CLASSIFICATIONS = ['public', 'internal', 'restricted', 'confidential'] as const;
const CRITICALITIES = ['very_high', 'high', 'medium', 'low'] as const;

export const assetSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(240).optional().nullable(),
  type: z.enum(ASSET_TYPES),
  classification: z.enum(CLASSIFICATIONS).nullable().optional(),
  criticality: z.enum(CRITICALITIES).nullable().optional(),
  ownerPersonId: optionalId,
  inAccessMatrix: z.boolean().optional(),
});

export async function listAssets(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  const assets = await ctx.db.run((tx) =>
    tx.asset.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: { owner: { select: { firstName: true, lastName: true } } },
    }),
  );
  return assets.map((a) => ({ ...a, gaps: assetGaps(a) }));
}

/** Tipos de activo con cuentas de usuario: pueden entrar a la matriz de accesos (A.5.18). */
export const ACCESS_SYSTEM_TYPES = ['service', 'software', 'application'] as const;
const isAccessSystem = (type: string) => (ACCESS_SYSTEM_TYPES as readonly string[]).includes(type);

export async function createAsset(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = assetSchema.parse(raw);
  if (input.inAccessMatrix && !isAccessSystem(input.type)) {
    throw new DomainError('validation', 'only_systems_in_access_matrix');
  }
  return ctx.db.run(async (tx) => {
    await assertPerson(tx, input.ownerPersonId);
    const code = await nextCode(tx, ctx.organization.id, 'A');
    const a = await tx.asset.create({
      data: {
        organizationId: ctx.organization.id,
        code,
        ...input,
        inAccessMatrix: input.inAccessMatrix ?? false,
      },
    });
    await changed(tx, ctx, 'assets', {
      action: 'asset.created',
      entityType: 'Asset',
      entityId: a.id,
      after: a,
    });
    return a;
  });
}

export async function updateAsset(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = assetSchema.partial().parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await tx.asset.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new DomainError('not_found');
    await assertPerson(tx, input.ownerPersonId);
    const type = input.type ?? before.type;
    if ((input.inAccessMatrix ?? before.inAccessMatrix) && !isAccessSystem(type)) {
      throw new DomainError('validation', 'only_systems_in_access_matrix');
    }
    const a = await tx.asset.update({ where: { id }, data: input });
    await changed(tx, ctx, 'assets', {
      action: 'asset.updated',
      entityType: 'Asset',
      entityId: id,
      before,
      after: a,
    });
    return a;
  });
}

export async function deleteAsset(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:write');
  return ctx.db.run(async (tx) => {
    const before = await tx.asset.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new DomainError('not_found');
    const activeGrants = await tx.accessGrant.count({
      where: { systemAssetId: id, revokedAt: null },
    });
    if (activeGrants > 0) throw new DomainError('conflict', 'asset_has_active_access');
    await tx.asset.update({
      where: { id },
      data: { deletedAt: new Date(), inAccessMatrix: false },
    });
    await changed(tx, ctx, 'assets', {
      action: 'asset.deleted',
      entityType: 'Asset',
      entityId: id,
      before,
    });
  });
}

async function assertPerson(tx: TenantTx, personId: string | null | undefined) {
  if (!personId) return;
  const p = await tx.person.findUnique({ where: { id: personId } });
  if (!p) throw new DomainError('validation', 'person_not_found');
}

// ── Riesgos ──────────────────────────────────────────────────────────────

const level = z.coerce.number().int().min(1).max(10);

export const riskSchema = z.object({
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  assetTypes: z.array(z.enum(ASSET_TYPES)).max(7).optional(),
  ownerPersonId: optionalId,
  inherentImpact: level.nullable().optional(),
  inherentProbability: level.nullable().optional(),
  treatment: z.enum(['mitigate', 'accept', 'transfer', 'avoid']).nullable().optional(),
  treatmentPlan: z.string().trim().max(4000).optional().nullable(),
  treatmentDueDate: optionalDate,
  treatmentResponsibleId: optionalId,
  residualImpact: level.nullable().optional(),
  residualProbability: level.nullable().optional(),
  assetIds: z.array(z.string().min(1)).max(500).optional(),
  /** Códigos de control del Anexo A ("A.8.24" u "8.24"). */
  controlCodes: z
    .array(z.string().regex(/^(A\.)?[5-8]\.\d{1,2}$/))
    .max(93)
    .optional(),
});

async function riskConfig(tx: TenantTx) {
  const s = await tx.organizationSettings.findFirst();
  return parseRiskMatrixConfig(s?.riskMatrixConfig);
}

export async function listRisks(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const cfg = await riskConfig(tx);
    const risks = await tx.risk.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: {
        owner: { select: { firstName: true, lastName: true } },
        assets: { select: { asset: { select: { id: true, code: true, name: true } } } },
        controls: { select: { requirement: { select: { code: true } } } },
      },
    });
    return {
      config: cfg,
      risks: risks.map((r) => {
        const inherent = riskScore(r.inherentImpact, r.inherentProbability, cfg);
        const residual = riskScore(r.residualImpact, r.residualProbability, cfg);
        return {
          ...r,
          inherentScore: inherent,
          inherentLevel: riskLevel(inherent, cfg),
          residualScore: residual,
          residualLevel: riskLevel(residual, cfg),
          gaps: riskGaps({ ...r, controlCount: r.controls.length }),
        };
      }),
    };
  });
}

async function writeRiskRelations(
  tx: TenantTx,
  organizationId: string,
  riskId: string,
  input: { assetIds?: string[]; controlCodes?: string[] },
) {
  if (input.assetIds) {
    const assets = await tx.asset.findMany({
      where: { id: { in: input.assetIds }, deletedAt: null },
      select: { id: true },
    });
    if (assets.length !== new Set(input.assetIds).size)
      throw new DomainError('validation', 'asset_not_found');
    await tx.riskAsset.deleteMany({ where: { riskId } });
    for (const a of assets)
      await tx.riskAsset.create({ data: { organizationId, riskId, assetId: a.id } });
  }
  if (input.controlCodes) {
    const codes = [...new Set(input.controlCodes.map((c) => (c.startsWith('A.') ? c : `A.${c}`)))];
    const reqs = await tx.requirement.findMany({
      where: { code: { in: codes }, kind: 'control' },
      select: { id: true },
    });
    if (reqs.length !== codes.length) throw new DomainError('validation', 'control_not_found');
    await tx.riskTreatmentControl.deleteMany({ where: { riskId } });
    for (const r of reqs) {
      await tx.riskTreatmentControl.create({
        data: { organizationId, riskId, requirementId: r.id },
      });
    }
  }
}

function checkLevels(cfg: { size: number }, input: Record<string, unknown>) {
  for (const k of [
    'inherentImpact',
    'inherentProbability',
    'residualImpact',
    'residualProbability',
  ]) {
    const v = input[k];
    if (typeof v === 'number' && v > cfg.size)
      throw new DomainError('validation', 'value_out_of_scale', { field: k });
  }
}

export async function createRisk(
  ctx: RequestContext,
  raw: unknown,
  internal: { catalogItemId?: string } = {},
) {
  requirePermission(ctx, 'sgsi:write');
  const { assetIds, controlCodes, ...input } = riskSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    if (internal.catalogItemId) {
      const dup = await tx.risk.findFirst({
        where: { catalogItemId: internal.catalogItemId, deletedAt: null },
      });
      if (dup) throw new DomainError('conflict', 'risk_already_adopted');
    }
    checkLevels(await riskConfig(tx), input);
    await assertPerson(tx, input.ownerPersonId);
    await assertPerson(tx, input.treatmentResponsibleId);
    const code = await nextCode(tx, ctx.organization.id, 'R');
    const r = await tx.risk.create({
      data: {
        organizationId: ctx.organization.id,
        code,
        ...input,
        catalogItemId: internal.catalogItemId ?? null,
      },
    });
    await writeRiskRelations(tx, ctx.organization.id, r.id, { assetIds, controlCodes });
    await changed(tx, ctx, 'risks', {
      action: 'risk.created',
      entityType: 'Risk',
      entityId: r.id,
      after: { ...r, assetIds, controlCodes },
    });
    return r;
  });
}

// ── Catálogo de riesgos sugeridos ─────────────────────────────────────────

const catalogKey = (e: { assetType: string; name: string }) => `${e.assetType}:${e.name}`;

/**
 * Riesgos sugeridos para los tipos de activo que la organización tiene
 * registrados (o todos si aún no hay activos), marcando los ya adoptados.
 */
export async function listRiskSuggestions(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const [assets, adopted] = await inSequence([
      tx.asset.findMany({ where: { deletedAt: null }, select: { type: true } }),
      tx.risk.findMany({
        where: { deletedAt: null, catalogItemId: { not: null } },
        select: { catalogItem: { select: { assetType: true, name: true } } },
      }),
    ]);
    const types = new Set(assets.map((a) => a.type as string));
    const taken = new Set(adopted.map((r) => r.catalogItem && catalogKey(r.catalogItem)));
    return RISK_CATALOG.filter((e) => types.size === 0 || types.has(e.assetType)).map((e) => ({
      key: catalogKey(e),
      ...e,
      adopted: taken.has(catalogKey(e)),
    }));
  });
}

/** Adopta un riesgo del catálogo: lo crea con sus controles y los activos de ese tipo. */
export async function adoptRiskSuggestion(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const { key } = z.object({ key: z.string().max(300) }).parse(raw);
  const entry = RISK_CATALOG.find((e) => catalogKey(e) === key);
  if (!entry) throw new DomainError('not_found');
  const { itemId, assetIds } = await ctx.db.run(async (tx) => {
    // Catálogo global de solo lectura (lo carga el seed de plataforma).
    const item = await tx.riskCatalogItem.findUnique({
      where: { assetType_name: { assetType: entry.assetType, name: entry.name } },
    });
    if (!item) throw new DomainError('not_found');
    const assets = await tx.asset.findMany({
      where: { deletedAt: null, type: entry.assetType },
      select: { id: true },
      take: 500,
    });
    return { itemId: item.id, assetIds: assets.map((a) => a.id) };
  });
  return createRisk(
    ctx,
    {
      name: entry.name,
      description: entry.description,
      assetTypes: [entry.assetType],
      assetIds,
      controlCodes: entry.controls,
    },
    { catalogItemId: itemId },
  );
}

export async function updateRisk(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const { assetIds, controlCodes, ...input } = riskSchema.partial().parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await tx.risk.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new DomainError('not_found');
    checkLevels(await riskConfig(tx), input);
    await assertPerson(tx, input.ownerPersonId);
    await assertPerson(tx, input.treatmentResponsibleId);
    const r = await tx.risk.update({ where: { id }, data: input });
    await writeRiskRelations(tx, ctx.organization.id, id, { assetIds, controlCodes });
    await changed(tx, ctx, 'risks', {
      action: 'risk.updated',
      entityType: 'Risk',
      entityId: id,
      before,
      after: { ...r, assetIds, controlCodes },
    });
    return r;
  });
}

export async function deleteRisk(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:write');
  return ctx.db.run(async (tx) => {
    const before = await tx.risk.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new DomainError('not_found');
    await tx.risk.update({ where: { id }, data: { deletedAt: new Date() } });
    await changed(tx, ctx, 'risks', {
      action: 'risk.deleted',
      entityType: 'Risk',
      entityId: id,
      before,
    });
  });
}

// ── Accesos ──────────────────────────────────────────────────────────────

const evidenceUrl = z
  .union([
    z.url().refine((u) => /^https?:\/\//i.test(u), 'Solo enlaces http(s)'),
    z.literal(''),
    z.null(),
  ])
  .optional()
  .transform((v) => (v ? v : null));

export const grantSchema = z.object({
  personId: z.string().min(1),
  systemAssetId: z.string().min(1),
  role: z.string().trim().min(1).max(120),
  grantedAt: optionalDate,
  evidenceUrl,
});

export async function listAccess(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const [grants, systems, people, campaigns] = await inSequence([
      tx.accessGrant.findMany({
        orderBy: [{ revokedAt: 'desc' }, { createdAt: 'asc' }],
        include: {
          person: { select: { id: true, firstName: true, lastName: true, status: true } },
          system: { select: { id: true, code: true, name: true } },
        },
      }),
      tx.asset.findMany({
        where: { inAccessMatrix: true, deletedAt: null },
        orderBy: { name: 'asc' },
      }),
      tx.person.findMany({ orderBy: { lastName: 'asc' } }),
      tx.accessReviewCampaign.findMany({
        orderBy: { createdAt: 'desc' },
        include: { items: { select: { decision: true } } },
      }),
    ]);
    return {
      grants: grants.map((g) => ({
        ...g,
        issues: accessIssues({
          id: g.id,
          personStatus: g.person.status,
          revokedAt: g.revokedAt,
          hasGrantEvidence: Boolean(g.evidenceUrl || g.evidenceFileId),
          hasRevocationEvidence: Boolean(g.revocationEvidenceUrl || g.revocationEvidenceFileId),
        }),
      })),
      systems,
      people,
      campaigns,
    };
  });
}

export async function grantAccess(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = grantSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const system = await tx.asset.findFirst({
      where: { id: input.systemAssetId, inAccessMatrix: true, deletedAt: null },
    });
    if (!system) throw new DomainError('validation', 'system_not_in_access_matrix');
    const person = await tx.person.findUnique({ where: { id: input.personId } });
    if (!person) throw new DomainError('validation', 'person_not_found');
    if (person.status === 'inactive') throw new DomainError('validation', 'person_inactive');
    const g = await tx.accessGrant.create({
      data: {
        organizationId: ctx.organization.id,
        ...input,
        grantedAt: input.grantedAt ?? new Date(),
      },
    });
    await changed(tx, ctx, 'access', {
      action: 'access.granted',
      entityType: 'AccessGrant',
      entityId: g.id,
      after: g,
    });
    return g;
  });
}

/**
 * Da acceso a un sistema a varias personas con el mismo rol (alta por sistema).
 * Omite a quien ya tiene un acceso vigente al sistema y a las personas inactivas.
 */
export async function grantAccessToPeople(
  ctx: RequestContext,
  systemAssetId: string,
  raw: unknown,
) {
  requirePermission(ctx, 'sgsi:write');
  const input = z
    .object({
      personIds: z.array(z.string().min(1)).min(1).max(500),
      role: z.string().trim().min(1).max(120),
      grantedAt: optionalDate,
      evidenceUrl,
    })
    .parse(raw);
  return ctx.db.run(async (tx) => {
    const system = await tx.asset.findFirst({
      where: { id: systemAssetId, inAccessMatrix: true, deletedAt: null },
    });
    if (!system) throw new DomainError('validation', 'system_not_in_access_matrix');
    const ids = [...new Set(input.personIds)];
    const people = await tx.person.findMany({ where: { id: { in: ids } } });
    if (people.length !== ids.length) throw new DomainError('validation', 'person_not_found');
    const active = await tx.accessGrant.findMany({
      where: { systemAssetId, personId: { in: ids }, revokedAt: null },
      select: { personId: true },
    });
    const already = new Set(active.map((g) => g.personId));
    const created = [];
    const skipped: string[] = [];
    for (const person of people) {
      if (person.status === 'inactive' || already.has(person.id)) {
        skipped.push(person.id);
        continue;
      }
      const g = await tx.accessGrant.create({
        data: {
          organizationId: ctx.organization.id,
          personId: person.id,
          systemAssetId,
          role: input.role,
          grantedAt: input.grantedAt ?? new Date(),
          evidenceUrl: input.evidenceUrl,
        },
      });
      await changed(tx, ctx, 'access', {
        action: 'access.granted',
        entityType: 'AccessGrant',
        entityId: g.id,
        after: g,
      });
      created.push(g);
    }
    return { created, skipped };
  });
}

export async function revokeAccess(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = z
    .object({ revokedAt: optionalDate, revocationEvidenceUrl: evidenceUrl })
    .parse(raw ?? {});
  return ctx.db.run(async (tx) => {
    const before = await tx.accessGrant.findUnique({ where: { id } });
    if (!before) throw new DomainError('not_found');
    if (before.revokedAt) throw new DomainError('conflict', 'already_revoked');
    const g = await tx.accessGrant.update({
      where: { id },
      data: {
        revokedAt: input.revokedAt ?? new Date(),
        revocationEvidenceUrl: input.revocationEvidenceUrl,
      },
    });
    await changed(tx, ctx, 'access', {
      action: 'access.revoked',
      entityType: 'AccessGrant',
      entityId: id,
      before,
      after: g,
    });
    return g;
  });
}

/** Agrega o corrige la evidencia de alta o de revocación de un acceso. */
export async function setAccessEvidence(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = z.object({ evidenceUrl, revocationEvidenceUrl: evidenceUrl }).partial().parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await tx.accessGrant.findUnique({ where: { id } });
    if (!before) throw new DomainError('not_found');
    const data: Prisma.AccessGrantUpdateInput = {};
    if (input.evidenceUrl !== undefined) data.evidenceUrl = input.evidenceUrl;
    if (input.revocationEvidenceUrl !== undefined)
      data.revocationEvidenceUrl = input.revocationEvidenceUrl;
    const g = await tx.accessGrant.update({ where: { id }, data });
    await changed(tx, ctx, 'access', {
      action: 'access.evidence_updated',
      entityType: 'AccessGrant',
      entityId: id,
      before,
      after: g,
    });
    return g;
  });
}

export const campaignSchema = z
  .object({
    name: z.string().trim().min(3).max(120),
    startsAt: requiredDateInput,
    dueAt: requiredDateInput,
  })
  .refine((v) => v.dueAt > v.startsAt, {
    message: 'La fecha límite debe ser posterior al inicio',
    path: ['dueAt'],
  });

/** Campaña de revisión: un ítem por acceso activo; revisa el dueño del sistema. */
export async function createAccessReview(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const input = campaignSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const grants = await tx.accessGrant.findMany({
      where: { revokedAt: null },
      include: { system: { select: { ownerPersonId: true } } },
    });
    if (grants.length === 0) throw new DomainError('validation', 'no_active_access');
    const c = await tx.accessReviewCampaign.create({
      data: { organizationId: ctx.organization.id, ...input },
    });
    for (const g of grants) {
      await tx.accessReviewItem.create({
        data: {
          organizationId: ctx.organization.id,
          campaignId: c.id,
          accessGrantId: g.id,
          reviewerPersonId: g.system.ownerPersonId,
        },
      });
    }
    await changed(tx, ctx, 'access', {
      action: 'access_review.created',
      entityType: 'AccessReviewCampaign',
      entityId: c.id,
      after: { ...c, items: grants.length },
    });
    return c;
  });
}

export async function getAccessReview(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const c = await tx.accessReviewCampaign.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { id: 'asc' },
          include: {
            reviewer: { select: { firstName: true, lastName: true } },
            accessGrant: {
              include: {
                person: { select: { firstName: true, lastName: true, status: true } },
                system: { select: { code: true, name: true } },
              },
            },
          },
        },
      },
    });
    if (!c) throw new DomainError('not_found');
    return c;
  });
}

/** Confirmar o revocar un acceso dentro de la campaña. Revocar lo da de baja en la matriz. */
export async function decideAccessReviewItem(ctx: RequestContext, itemId: string, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const { decision, revocationEvidenceUrl } = z
    .object({ decision: z.enum(['confirm', 'revoke']), revocationEvidenceUrl: evidenceUrl })
    .parse(raw);
  return ctx.db.run(async (tx) => {
    const item = await tx.accessReviewItem.findUnique({
      where: { id: itemId },
      include: { campaign: true, accessGrant: true },
    });
    if (!item) throw new DomainError('not_found');
    if (item.campaign.status === 'closed') throw new DomainError('conflict', 'campaign_closed');
    const updated = await tx.accessReviewItem.update({
      where: { id: itemId },
      data: { decision, decidedAt: new Date() },
    });
    if (decision === 'revoke' && !item.accessGrant.revokedAt) {
      await tx.accessGrant.update({
        where: { id: item.accessGrantId },
        data: { revokedAt: new Date(), revocationEvidenceUrl },
      });
    }
    await changed(tx, ctx, 'access', {
      action: `access_review.${decision}`,
      entityType: 'AccessReviewItem',
      entityId: itemId,
      before: { decision: item.decision },
      after: { decision },
    });
    return updated;
  });
}

export async function closeAccessReview(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'sgsi:write');
  return ctx.db.run(async (tx) => {
    const c = await tx.accessReviewCampaign.findUnique({ where: { id }, include: { items: true } });
    if (!c) throw new DomainError('not_found');
    if (c.status === 'closed') throw new DomainError('conflict', 'campaign_closed');
    const pending = c.items.filter((i) => i.decision === 'pending').length;
    if (pending > 0) throw new DomainError('conflict', 'campaign_has_pending_items', { pending });
    const closed = await tx.accessReviewCampaign.update({
      where: { id },
      data: { status: 'closed' },
    });
    await changed(tx, ctx, 'access', {
      action: 'access_review.closed',
      entityType: 'AccessReviewCampaign',
      entityId: id,
    });
    return closed;
  });
}

// ── Versiones y exportación de matrices ─────────────────────────────────

async function matrixRows(tx: TenantTx, matrix: Matrix): Promise<SnapshotRow[]> {
  const name = (p: { firstName: string; lastName: string } | null) =>
    p ? `${p.firstName} ${p.lastName}` : null;
  if (matrix === 'assets') {
    const rows = await tx.asset.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: { owner: { select: { firstName: true, lastName: true } } },
    });
    return rows.map((a) => ({
      code: a.code,
      name: a.name,
      type: a.type,
      classification: a.classification,
      criticality: a.criticality,
      owner: name(a.owner),
      description: a.description,
    }));
  }
  if (matrix === 'risks') {
    const rows = await tx.risk.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: {
        owner: { select: { firstName: true, lastName: true } },
        assets: { select: { asset: { select: { code: true } } } },
        controls: { select: { requirement: { select: { code: true } } } },
      },
    });
    return rows.map((r) => ({
      code: r.code,
      name: r.name,
      owner: name(r.owner),
      inherentImpact: r.inherentImpact,
      inherentProbability: r.inherentProbability,
      treatment: r.treatment,
      controls: r.controls
        .map((c) => c.requirement.code)
        .sort()
        .join(' '),
      assets: r.assets
        .map((a) => a.asset.code)
        .sort()
        .join(' '),
      residualImpact: r.residualImpact,
      residualProbability: r.residualProbability,
      treatmentDueDate: r.treatmentDueDate?.toISOString().slice(0, 10) ?? null,
    }));
  }
  const rows = await tx.accessGrant.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      person: { select: { firstName: true, lastName: true, email: true } },
      system: { select: { code: true, name: true } },
    },
  });
  return rows.map((g) => ({
    code: `${g.system.code}:${g.person.email}:${g.role}:${g.id.slice(-6)}`,
    person: name(g.person),
    email: g.person.email,
    system: g.system.name,
    role: g.role,
    grantedAt: g.grantedAt?.toISOString().slice(0, 10) ?? null,
    revokedAt: g.revokedAt?.toISOString().slice(0, 10) ?? null,
    evidence: g.evidenceUrl,
    revocationEvidence: g.revocationEvidenceUrl,
  }));
}

export const matrixSchema = z.enum(['assets', 'risks', 'access']);

/** Guarda una versión de la matriz (para comparar y para auditoría). */
export async function saveMatrixSnapshot(ctx: RequestContext, rawMatrix: unknown, raw: unknown) {
  requirePermission(ctx, 'sgsi:write');
  const matrix = matrixSchema.parse(rawMatrix);
  const { note } = z
    .object({ note: z.string().trim().max(500).optional().nullable() })
    .parse(raw ?? {});
  return ctx.db.run(async (tx) => {
    const rows = await matrixRows(tx, matrix);
    const last = await tx.matrixSnapshot.findFirst({
      where: { matrix },
      orderBy: { version: 'desc' },
    });
    const snap = await tx.matrixSnapshot.create({
      data: {
        organizationId: ctx.organization.id,
        matrix,
        version: (last?.version ?? 0) + 1,
        data: rows as unknown as Prisma.InputJsonValue,
        note: note ?? null,
        createdById: ctx.user.id,
      },
    });
    await audit(tx, ctx, {
      action: 'matrix.snapshot_saved',
      entityType: 'MatrixSnapshot',
      entityId: snap.id,
      after: { matrix, version: snap.version },
    });
    return snap;
  });
}

export async function listMatrixSnapshots(ctx: RequestContext, rawMatrix: unknown) {
  requirePermission(ctx, 'sgsi:read');
  const matrix = matrixSchema.parse(rawMatrix);
  return ctx.db.run((tx) =>
    tx.matrixSnapshot.findMany({
      where: { matrix },
      orderBy: { version: 'desc' },
      select: { id: true, version: true, note: true, createdAt: true },
    }),
  );
}

/** Compara una versión guardada con otra, o con el estado actual si `toVersion` falta. */
export async function compareMatrix(
  ctx: RequestContext,
  rawMatrix: unknown,
  fromVersion: number,
  toVersion?: number,
) {
  requirePermission(ctx, 'sgsi:read');
  const matrix = matrixSchema.parse(rawMatrix);
  return ctx.db.run(async (tx) => {
    const load = async (v: number) => {
      const s = await tx.matrixSnapshot.findFirst({ where: { matrix, version: v } });
      if (!s) throw new DomainError('not_found', `Versión ${v} no existe`);
      return s.data as unknown as SnapshotRow[];
    };
    const before = await load(fromVersion);
    const after = toVersion ? await load(toVersion) : await matrixRows(tx, matrix);
    return diffSnapshots(before, after);
  });
}

/** CSV de la matriz actual (o de una versión guardada). */
export async function exportMatrixCsv(ctx: RequestContext, rawMatrix: unknown, version?: number) {
  return toCsv(await matrixTable(ctx, rawMatrix, version));
}

export async function exportMatrixXlsx(ctx: RequestContext, rawMatrix: unknown, version?: number) {
  const table = await matrixTable(ctx, rawMatrix, version);
  return createXlsx([{ name: matrixSchema.parse(rawMatrix), rows: table }]);
}

async function matrixTable(ctx: RequestContext, rawMatrix: unknown, version?: number) {
  requirePermission(ctx, 'sgsi:read');
  const matrix = matrixSchema.parse(rawMatrix);
  const rows = await ctx.db.run(async (tx) => {
    if (!version) return matrixRows(tx, matrix);
    const s = await tx.matrixSnapshot.findFirst({ where: { matrix, version } });
    if (!s) throw new DomainError('not_found');
    return s.data as unknown as SnapshotRow[];
  });
  const headers = rows.length > 0 ? Object.keys(rows[0]!) : ['code'];
  return [headers, ...rows.map((r) => headers.map((h) => r[h]))];
}

// ── Configuración ────────────────────────────────────────────────────────

export const riskMatrixSettingsSchema = z
  .object({
    size: z.number().int().min(3).max(10),
    thresholds: z.object({
      low: z.number().int().min(1),
      medium: z.number().int(),
      high: z.number().int(),
    }),
  })
  .refine(
    (v) =>
      v.thresholds.low < v.thresholds.medium &&
      v.thresholds.medium < v.thresholds.high &&
      v.thresholds.high < v.size * v.size,
    {
      message: 'Umbrales crecientes y menores que el puntaje máximo',
    },
  );

export const registerSettingsSchema = z.object({
  assetTypes: z.array(z.enum(ASSET_TYPES)).min(1).optional(),
  riskMatrixConfig: riskMatrixSettingsSchema.optional(),
});

export async function getRegisterSettings(ctx: RequestContext) {
  requirePermission(ctx, 'sgsi:read');
  return ctx.db.run(async (tx) => {
    const s = await tx.organizationSettings.findFirst();
    return {
      assetTypes: (s?.assetTypes as string[] | undefined)?.length
        ? (s!.assetTypes as string[])
        : [...ASSET_TYPES],
      riskMatrixConfig: parseRiskMatrixConfig(s?.riskMatrixConfig),
    };
  });
}

export async function updateRegisterSettings(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'settings:manage');
  const input = registerSettingsSchema.parse(raw);
  return ctx.db.run(async (tx) => {
    const before = await tx.organizationSettings.findFirst();
    const data = {
      ...(input.assetTypes ? { assetTypes: input.assetTypes } : {}),
      ...(input.riskMatrixConfig ? { riskMatrixConfig: input.riskMatrixConfig } : {}),
    };
    const s = await tx.organizationSettings.upsert({
      where: { organizationId: ctx.organization.id },
      update: data,
      create: { organizationId: ctx.organization.id, ...data },
    });
    await audit(tx, ctx, {
      action: 'settings.registers_updated',
      entityType: 'OrganizationSettings',
      entityId: ctx.organization.id,
      before,
      after: s,
    });
    return s;
  });
}

export { ASSET_TYPES, CLASSIFICATIONS, CRITICALITIES };
