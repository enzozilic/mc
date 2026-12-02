/**
 * Fase 5: Monitoreo (dominios, dispositivos, apps y cloud) e Integraciones.
 */
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { CHECKS, PROVIDERS, type CheckProvider } from '@atalaya/catalog';
import type { TenantDb, TenantTx } from '@atalaya/db';
import type { RequestContext } from '../context';
import { requirePermission } from '../context';
import { audit, emitEvent } from '../audit';
import { DomainError } from '../lib/errors';
import { inSequence } from '../lib/sequence';
import {
  evaluateDomain,
  nodeScanDeps,
  normalizeHostname,
  observeDomain,
  type CheckOutcomeResult,
  type ScanDeps,
} from '../monitoring/domains';
import {
  decryptJson,
  encryptJson,
  evaluateDevice,
  runGithubChecks,
  type GithubCredentials,
} from '../monitoring/checks';
import {
  freshAccessToken,
  isOAuthProvider,
  type FetchLike,
  type OAuthTokens,
} from '../integrations/oauth';
import { OAUTH_RUNNERS, type DirectoryPerson } from '../integrations/connectors';
import { syncDirectoryPeople } from './registers';
import { oauthConfigured as oauthConfiguredFor } from '../integrations/oauth';
import { platformAwsAccount } from '../integrations/aws';

const awsPlatformConfigured = () => platformAwsAccount() !== null;
import {
  nodeAwsReader,
  parseRoleArn,
  runAwsChecks,
  type AwsReader,
  type AwsRoleCredentials,
} from '../integrations/aws';
import {
  fetchGravityZoneDevices,
  gravityZoneHost,
  nodeGravityZoneRpc,
  type GravityZoneCredentials,
  type GravityZoneDevice,
} from '../monitoring/gravityzone';

export const MONITORING_EVENT = 'monitoring.checked';

/**
 * Guarda los resultados de un objetivo (dominio, equipo, integración): marca la
 * primera falla y la resolución, y borra los resultados de chequeos que ya no
 * aplican a ese objetivo.
 */
export async function recordCheckResults(
  tx: TenantTx,
  organizationId: string,
  targetRef: string,
  results: readonly CheckOutcomeResult[],
  link: { domainId?: string; integrationId?: string },
  now = new Date(),
) {
  for (const r of results) {
    const prev = await tx.checkResult.findUnique({
      where: { organizationId_checkKey_targetRef: { organizationId, checkKey: r.key, targetRef } },
    });
    const failing = r.status === 'fail';
    const data = {
      status: r.status,
      details: r.details as object,
      lastRunAt: now,
      firstFailedAt: failing ? (prev?.status === 'fail' ? prev.firstFailedAt : now) : null,
      resolvedAt: failing ? null : prev?.status === 'fail' ? now : (prev?.resolvedAt ?? null),
      domainId: link.domainId ?? null,
      integrationId: link.integrationId ?? null,
    };
    await tx.checkResult.upsert({
      where: { organizationId_checkKey_targetRef: { organizationId, checkKey: r.key, targetRef } },
      update: data,
      create: { organizationId, checkKey: r.key, targetRef, ...data },
    });
  }
}

async function checked(tx: TenantTx, organizationId: string, source: string) {
  await tx.domainEvent.create({
    data: { organizationId, type: MONITORING_EVENT, payload: { source } },
  });
}

export async function listCheckResults(
  ctx: RequestContext,
  provider: CheckProvider | CheckProvider[],
) {
  requirePermission(ctx, 'monitoring:read');
  const providers = Array.isArray(provider) ? provider : [provider];
  return ctx.db.run((tx) =>
    tx.checkResult.findMany({
      where: { check: { provider: { in: providers } } },
      include: {
        check: { select: { title: true, severity: true, remediation: true, provider: true } },
      },
      orderBy: [{ status: 'asc' }, { targetRef: 'asc' }],
    }),
  );
}

// ── Dominios ─────────────────────────────────────────────────────────────

async function domainLimit(tx: TenantTx) {
  const [settings, org] = await inSequence([
    tx.organizationSettings.findFirst(),
    tx.organization.findFirst({ include: { plan: true } }),
  ]);
  return settings?.maxDomainsOverride ?? org?.plan?.maxDomains ?? 1;
}

export async function listDomains(ctx: RequestContext) {
  requirePermission(ctx, 'monitoring:read');
  return ctx.db.run(async (tx) => {
    const [domains, max] = await inSequence([
      tx.monitoredDomain.findMany({
        orderBy: { hostname: 'asc' },
        include: {
          checkResults: {
            include: { check: { select: { title: true, severity: true, remediation: true } } },
          },
        },
      }),
      domainLimit(tx),
    ]);
    return { domains, max };
  });
}

export async function addDomain(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'monitoring:manage');
  const { hostname: input } = z.object({ hostname: z.string().max(260) }).parse(raw);
  const hostname = normalizeHostname(input);
  if (!hostname) throw new DomainError('validation', 'invalid_hostname');
  return ctx.db.run(async (tx) => {
    const [count, max] = [await tx.monitoredDomain.count(), await domainLimit(tx)];
    if (count >= max) throw new DomainError('conflict', 'domain_limit_reached', { max });
    if (await tx.monitoredDomain.findFirst({ where: { hostname } }))
      throw new DomainError('conflict', 'domain_exists');
    const d = await tx.monitoredDomain.create({
      data: { organizationId: ctx.organization.id, hostname },
    });
    await audit(tx, ctx, {
      action: 'domain.added',
      entityType: 'MonitoredDomain',
      entityId: d.id,
      after: d,
    });
    await emitEvent(tx, ctx, 'domain.added', { domainId: d.id });
    return d;
  });
}

export async function removeDomain(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'monitoring:manage');
  return ctx.db.run(async (tx) => {
    const d = await tx.monitoredDomain.findUnique({ where: { id } });
    if (!d) throw new DomainError('not_found');
    await tx.monitoredDomain.delete({ where: { id } }); // en cascada: sus resultados
    await audit(tx, ctx, {
      action: 'domain.removed',
      entityType: 'MonitoredDomain',
      entityId: id,
      before: d,
    });
    await checked(tx, ctx.organization.id, 'domain.removed');
  });
}

/** Escanea un dominio (red fuera de la transacción) y guarda los resultados. */
export async function scanDomain(
  db: TenantDb,
  domainId: string,
  deps?: ScanDeps,
  now = new Date(),
) {
  const d = await db.run((tx) => tx.monitoredDomain.findUnique({ where: { id: domainId } }));
  if (!d) throw new DomainError('not_found');
  const obs = await observeDomain(d.hostname, deps ?? (await nodeScanDeps()));
  const results = evaluateDomain(obs, now);
  const summary = {
    pass: results.filter((r) => r.status === 'pass').length,
    fail: results.filter((r) => r.status === 'fail').length,
    error: results.filter((r) => r.status === 'error').length,
    address: obs.address,
    resolveError: obs.resolveError ?? null,
  };
  await db.run(async (tx) => {
    await recordCheckResults(
      tx,
      d.organizationId,
      `domain:${d.hostname}`,
      results,
      { domainId: d.id },
      now,
    );
    await tx.monitoredDomain.update({
      where: { id: d.id },
      data: { lastScanAt: now, lastSummary: summary },
    });
    await checked(tx, d.organizationId, 'domain.scanned');
  });
  return summary;
}

export async function scanDomainNow(ctx: RequestContext, id: string, deps?: ScanDeps) {
  requirePermission(ctx, 'monitoring:manage');
  const summary = await scanDomain(ctx.db, id, deps);
  await ctx.db.run((tx) =>
    audit(tx, ctx, {
      action: 'domain.scanned',
      entityType: 'MonitoredDomain',
      entityId: id,
      after: summary,
    }),
  );
  return summary;
}

// ── Dispositivos ─────────────────────────────────────────────────────────

export async function listDevices(ctx: RequestContext) {
  requirePermission(ctx, 'monitoring:read');
  return ctx.db.run(async (tx) => {
    const [devices, results, tokens, people] = await inSequence([
      tx.device.findMany({
        orderBy: { hostname: 'asc' },
        include: { person: { select: { firstName: true, lastName: true } } },
      }),
      tx.checkResult.findMany({
        where: { check: { provider: 'mdm' } },
        select: { targetRef: true, checkKey: true, status: true },
      }),
      tx.ingestToken.findMany({ where: { kind: 'devices' }, orderBy: { createdAt: 'desc' } }),
      tx.person.findMany({ where: { status: 'active' }, orderBy: { lastName: 'asc' } }),
    ]);
    return {
      devices: devices.map((d) => ({
        ...d,
        checks: results.filter((r) => r.targetRef === `device:${d.hostname}`),
      })),
      tokens: tokens.map(({ tokenHash: _h, ...t }) => t),
      people,
    };
  });
}

/** Booleano opcional: acepta true/false y los strings "true"/"false" de un formulario; vacío = sin dato. */
const triState = z.preprocess(
  (v) => (v === 'true' ? true : v === 'false' ? false : v === '' ? null : v),
  z.boolean().nullable().optional(),
);

export const devicePayloadSchema = z.object({
  hostname: z.string().trim().min(1).max(253),
  os: z.string().trim().max(120).optional().nullable(),
  serial: z.string().trim().max(120).optional().nullable(),
  ownerEmail: z.preprocess(
    (v) => (v === '' ? null : v),
    z.email().toLowerCase().optional().nullable(),
  ),
  diskEncrypted: triState,
  antivirus: triState,
  upToDate: triState,
  screenLock: triState,
});

export const deviceBatchSchema = z.object({
  devices: z.array(devicePayloadSchema).min(1).max(500),
});

/** Alta/actualización de equipos (agente, MDM o manual) y sus chequeos. */
export async function upsertDevices(
  db: TenantDb,
  organizationId: string,
  raw: unknown,
  source: string,
  now = new Date(),
) {
  const { devices } = deviceBatchSchema.parse(raw);
  return saveDevices(db, organizationId, devices, source, now);
}

type DeviceInput = z.infer<typeof devicePayloadSchema> & { lastSeenAt?: Date | null };

/**
 * Guarda equipos y sus chequeos. `prune` borra los equipos de esa misma fuente que
 * ya no vienen (p. ej. dados de baja en la consola de GravityZone).
 */
async function saveDevices(
  db: TenantDb,
  organizationId: string,
  devices: readonly DeviceInput[],
  source: string,
  now: Date,
  opts: { prune?: boolean } = {},
) {
  return db.run(async (tx) => {
    if (opts.prune) {
      const keep = new Set(devices.map((d) => d.hostname));
      const gone = (await tx.device.findMany({ where: { source } })).filter(
        (d) => !keep.has(d.hostname),
      );
      for (const d of gone) {
        await tx.checkResult.deleteMany({ where: { targetRef: `device:${d.hostname}` } });
        await tx.device.delete({ where: { id: d.id } });
      }
    }
    let upserted = 0;
    for (const d of devices) {
      const person = d.ownerEmail
        ? await tx.person.findFirst({ where: { email: d.ownerEmail } })
        : null;
      const data = {
        os: d.os ?? null,
        serial: d.serial ?? null,
        diskEncrypted: d.diskEncrypted ?? null,
        antivirus: d.antivirus ?? null,
        upToDate: d.upToDate ?? null,
        screenLock: d.screenLock ?? null,
        lastSeenAt: d.lastSeenAt === undefined ? now : d.lastSeenAt,
        source,
        ...(person ? { personId: person.id } : {}),
      };
      const dev = await tx.device.upsert({
        where: { organizationId_hostname: { organizationId, hostname: d.hostname } },
        update: data,
        create: { organizationId, hostname: d.hostname, ...data },
      });
      await recordCheckResults(
        tx,
        organizationId,
        `device:${dev.hostname}`,
        evaluateDevice(dev, now),
        {},
        now,
      );
      upserted += 1;
    }
    await checked(tx, organizationId, `devices.${source}`);
    return { upserted };
  });
}

export async function upsertDeviceManually(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'monitoring:manage');
  const device = devicePayloadSchema.parse(raw);
  const r = await upsertDevices(ctx.db, ctx.organization.id, { devices: [device] }, 'manual');
  await ctx.db.run((tx) =>
    audit(tx, ctx, {
      action: 'device.saved',
      entityType: 'Device',
      entityId: device.hostname,
      after: device,
    }),
  );
  return r;
}

/**
 * Asigna (o quita) la persona usuaria de un equipo. Se respeta en las
 * sincronizaciones: GravityZone no informa el usuario y el agente solo lo cambia
 * si envía `ownerEmail`.
 */
export async function setDeviceOwner(ctx: RequestContext, id: string, raw: unknown) {
  requirePermission(ctx, 'monitoring:manage');
  const { personId } = z
    .object({ personId: z.preprocess((v) => (v === '' ? null : v), z.string().min(1).nullable()) })
    .parse(raw);
  return ctx.db.run(async (tx) => {
    const d = await tx.device.findUnique({ where: { id } });
    if (!d) throw new DomainError('not_found');
    if (personId) {
      const p = await tx.person.findUnique({ where: { id: personId } });
      if (!p) throw new DomainError('validation', 'person_not_found');
    }
    const updated = await tx.device.update({ where: { id }, data: { personId } });
    await audit(tx, ctx, {
      action: 'device.owner_set',
      entityType: 'Device',
      entityId: id,
      before: { personId: d.personId },
      after: { personId },
    });
    return updated;
  });
}

export async function removeDevice(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'monitoring:manage');
  return ctx.db.run(async (tx) => {
    const d = await tx.device.findUnique({ where: { id } });
    if (!d) throw new DomainError('not_found');
    await tx.checkResult.deleteMany({ where: { targetRef: `device:${d.hostname}` } });
    await tx.device.delete({ where: { id } });
    await audit(tx, ctx, {
      action: 'device.removed',
      entityType: 'Device',
      entityId: id,
      before: d,
    });
    await checked(tx, ctx.organization.id, 'device.removed');
  });
}

export const hashIngestToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Crea un token de ingesta; el valor en claro se muestra una sola vez. */
export async function createIngestToken(ctx: RequestContext, raw: unknown) {
  requirePermission(ctx, 'monitoring:manage');
  const { name, kind } = z
    .object({
      name: z.string().trim().min(2).max(80),
      kind: z.enum(['devices', 'incidents']).default('devices'),
    })
    .parse(raw);
  const token = `atl_${kind === 'devices' ? 'dev' : 'inc'}_${randomBytes(24).toString('base64url')}`;
  return ctx.db.run(async (tx) => {
    const t = await tx.ingestToken.create({
      data: { organizationId: ctx.organization.id, kind, name, tokenHash: hashIngestToken(token) },
    });
    await audit(tx, ctx, {
      action: 'ingest_token.created',
      entityType: 'IngestToken',
      entityId: t.id,
      after: { name, kind },
    });
    return { id: t.id, name, kind, token };
  });
}

export async function listIngestTokens(ctx: RequestContext, kind: 'devices' | 'incidents') {
  requirePermission(ctx, 'monitoring:read');
  const rows = await ctx.db.run((tx) =>
    tx.ingestToken.findMany({ where: { kind }, orderBy: { createdAt: 'desc' } }),
  );
  return rows.map(({ tokenHash: _h, ...t }) => t);
}

export async function revokeIngestToken(ctx: RequestContext, id: string) {
  requirePermission(ctx, 'monitoring:manage');
  return ctx.db.run(async (tx) => {
    const t = await tx.ingestToken.findUnique({ where: { id } });
    if (!t) throw new DomainError('not_found');
    await tx.ingestToken.update({ where: { id }, data: { revokedAt: new Date() } });
    await audit(tx, ctx, {
      action: 'ingest_token.revoked',
      entityType: 'IngestToken',
      entityId: id,
    });
  });
}

// ── Integraciones ────────────────────────────────────────────────────────

const credentialSchemas = {
  github: z.object({
    org: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-]{1,39}$/, 'Organización inválida'),
    token: z.string().trim().min(20).max(255),
  }),
  /** Bitdefender GravityZone (proveedor `mdm`): alimenta el inventario de Dispositivos. */
  mdm: z.object({
    host: z
      .string()
      .trim()
      .transform((h) => gravityZoneHost(h) ?? '')
      .refine((h) => h !== '', 'URL de consola inválida'),
    apiKey: z.string().trim().min(16).max(512),
  }),
} as const;

type ConnectableProvider = keyof typeof credentialSchemas;
type CheckRunner = (creds: never) => Promise<CheckOutcomeResult[]>;
type DeviceFetcher = (creds: GravityZoneCredentials) => Promise<GravityZoneDevice[]>;

const CHECK_RUNNERS: Partial<Record<ConnectableProvider, CheckRunner>> = {
  github: (c: GithubCredentials) => runGithubChecks(c),
};

/** Conector por defecto de GravityZone (red real). Los tests inyectan uno falso. */
const defaultDeviceFetcher: DeviceFetcher = async (c) =>
  fetchGravityZoneDevices(await nodeGravityZoneRpc(c));

export const GRAVITYZONE_SOURCE = 'gravityzone';
export const INTEGRATION_SYNC_EVENT = 'integration.sync_requested';

type CredentialValidator = (creds: GravityZoneCredentials) => Promise<void>;

/** Validación rápida: una sola llamada (1 equipo) para comprobar URL y API key. */
const defaultValidator: CredentialValidator = async (c) => {
  const rpc = await nodeGravityZoneRpc(c);
  await rpc('getEndpointsList', { isManaged: true, page: 1, perPage: 1 });
};

function accountOf(p: ConnectableProvider, creds: Record<string, unknown>): string {
  return p === 'mdm' ? String(creds.host) : String(creds.org ?? '');
}

export async function listIntegrations(ctx: RequestContext) {
  requirePermission(ctx, 'monitoring:read');
  const rows = await ctx.db.run((tx) => tx.integration.findMany());
  return PROVIDERS.filter((p) => p.provider !== 'domains').map((p) => {
    const row = rows.find((r) => r.provider === p.provider);
    const config = (row?.config ?? {}) as Record<string, unknown>;
    return {
      ...p,
      id: row?.id ?? null,
      status: row?.status ?? 'disconnected',
      lastSyncAt: row?.lastSyncAt ?? null,
      lastError: row?.lastError ?? null,
      account: typeof config.account === 'string' ? config.account : null,
      devices: typeof config.devices === 'number' ? config.devices : null,
      syncing: config.syncing === true,
      syncPeople: config.syncPeople === true,
      people: (config.people ?? null) as {
        created: number;
        updated: number;
        suspended: number;
        suspendedEmails?: string[];
      } | null,
      configured:
        p.auth === 'oauth'
          ? isOAuthProvider(p.provider) && oauthConfiguredFor(p.provider)
          : p.auth === 'iam_role'
            ? awsPlatformConfigured()
            : true,
      checks: CHECKS.filter((c) => c.provider === p.provider).map((c) => c.title),
    };
  });
}

/** Ejecuta el conector: chequeos (GitHub) o inventario de equipos (GravityZone). */
interface ConnectorResult {
  results: CheckOutcomeResult[];
  devices: GravityZoneDevice[] | null;
  /** Cuenta detectada por el conector (OAuth/AWS). */
  account?: string;
  /** Credenciales actualizadas (p. ej. tokens renovados) para volver a cifrar. */
  updatedCreds?: Record<string, unknown>;
  people?: DirectoryPerson[];
}

export interface ConnectorInject {
  runner?: CheckRunner;
  fetchDevices?: DeviceFetcher;
  /** Tests: fetch falso para conectores OAuth (sin red). */
  fetch?: FetchLike;
  /** Tests: lector AWS falso. */
  awsReader?: AwsReader;
}

async function runConnector(
  p: string,
  creds: Record<string, unknown>,
  inject: ConnectorInject,
): Promise<ConnectorResult> {
  if (creds.kind === 'oauth' && isOAuthProvider(p)) {
    let tokens = creds.tokens as OAuthTokens;
    let updated: Record<string, unknown> | undefined;
    const fetchImpl = inject.fetch ?? (fetch as unknown as FetchLike);
    const token = await freshAccessToken(
      p,
      tokens,
      async (t) => {
        tokens = t;
        updated = { ...creds, tokens: t };
      },
      fetchImpl,
    );
    const run = await OAUTH_RUNNERS[p](
      token,
      fetchImpl,
      (creds.config ?? {}) as Record<string, unknown>,
    );
    const syncPeople = ((creds.config ?? {}) as { syncPeople?: boolean }).syncPeople === true;
    return {
      results: run.results,
      devices: null,
      account: run.account,
      updatedCreds: updated,
      ...(syncPeople && run.people ? { people: run.people } : {}),
    };
  }
  if (creds.kind === 'aws') {
    const c = creds as unknown as AwsRoleCredentials;
    const { reader, accountId } = inject.awsReader
      ? { reader: inject.awsReader, accountId: parseRoleArn(c.roleArn)?.accountId ?? '' }
      : await nodeAwsReader(c);
    const run = await runAwsChecks(reader, accountId);
    return { results: run.results, devices: null, account: run.account };
  }
  if (p === 'mdm') {
    const devices = await (inject.fetchDevices ?? defaultDeviceFetcher)(
      creds as unknown as GravityZoneCredentials,
    );
    return { results: [], devices };
  }
  const runner = inject.runner ?? CHECK_RUNNERS[p as ConnectableProvider];
  if (!runner) throw new Error('provider_not_available');
  return { results: await runner(creds as never), devices: null };
}

async function persistRun(
  db: TenantDb,
  organizationId: string,
  integrationId: string,
  p: string,
  creds: Record<string, unknown>,
  run: ConnectorResult,
) {
  const now = new Date();
  const account = run.account ?? accountOf(p as ConnectableProvider, creds);
  if (run.devices) {
    await saveDevices(db, organizationId, run.devices, GRAVITYZONE_SOURCE, now, { prune: true });
  }
  await db.run(async (tx) => {
    const prev = await tx.integration.findUniqueOrThrow({ where: { id: integrationId } });
    const prevConfig = (prev.config ?? {}) as Record<string, unknown>;
    if (!run.devices) {
      const target = `${p}:${account}`;
      // Si cambió la cuenta (otra organización, otro tenant), se borran los resultados anteriores.
      await tx.checkResult.deleteMany({ where: { integrationId, targetRef: { not: target } } });
      await recordCheckResults(tx, organizationId, target, run.results, { integrationId });
    }
    const peopleSync = run.people
      ? await syncDirectoryPeople(tx, organizationId, p, run.people)
      : null;
    await tx.integration.update({
      where: { id: integrationId },
      data: {
        status: 'connected',
        lastSyncAt: now,
        lastError: null,
        ...(run.updatedCreds
          ? { encryptedCredentials: new Uint8Array(encryptJson(run.updatedCreds)) }
          : {}),
        config: {
          ...(prevConfig.externalId ? { externalId: prevConfig.externalId } : {}),
          ...(prevConfig.syncPeople ? { syncPeople: true } : {}),
          account,
          ...(run.devices ? { devices: run.devices.length } : {}),
          ...(peopleSync ? { people: peopleSync } : {}),
        },
      },
    });
    await checked(tx, organizationId, `integration.${p}`);
  });
}

/**
 * Conecta un proveedor: valida las credenciales ejecutando el conector, las guarda
 * cifradas (nunca se devuelven) y registra resultados o equipos.
 */
export async function connectIntegration(
  ctx: RequestContext,
  provider: string,
  raw: unknown,
  inject:
    | {
        runner?: CheckRunner;
        fetchDevices?: DeviceFetcher;
        background?: boolean;
        validate?: CredentialValidator;
      }
    | CheckRunner = {},
) {
  requirePermission(ctx, 'integrations:manage');
  const opts = typeof inject === 'function' ? { runner: inject } : inject;
  const info = PROVIDERS.find((p) => p.provider === provider);
  if (!info) throw new DomainError('not_found');
  if (!info.available || !(provider in credentialSchemas))
    throw new DomainError('conflict', 'provider_not_available');
  const p = provider as ConnectableProvider;
  const creds = credentialSchemas[p].parse(raw) as Record<string, unknown>;
  await ctx.db.run(async (tx) => {
    const org = await tx.organization.findFirst({ include: { plan: true } });
    const used = await tx.integration.count({
      where: { status: { not: 'disconnected' }, provider: { not: p } },
    });
    if (used >= (org?.plan?.maxIntegrations ?? 3))
      throw new DomainError('conflict', 'integration_limit_reached');
  });
  // Inventario en segundo plano: se valida la clave con una llamada y el worker importa los equipos.
  const background = p === 'mdm' && opts.background === true;
  let run: Awaited<ReturnType<typeof runConnector>> = { results: [], devices: null };
  try {
    if (background)
      await (opts.validate ?? defaultValidator)(creds as unknown as GravityZoneCredentials);
    else run = await runConnector(p, creds, opts);
  } catch (e) {
    throw new DomainError('validation', 'integration_credentials_invalid', {
      cause: (e as Error).message.slice(0, 120),
    });
  }
  const integ = await ctx.db.run(async (tx) => {
    const data = {
      status: 'connected' as const,
      encryptedCredentials: new Uint8Array(encryptJson(creds)),
      config: { account: accountOf(p, creds), ...(background ? { syncing: true } : {}) },
      lastSyncAt: background ? null : new Date(),
      lastError: null,
    };
    const row = await tx.integration.upsert({
      where: { organizationId_provider: { organizationId: ctx.organization.id, provider: p } },
      update: data,
      create: { organizationId: ctx.organization.id, provider: p, ...data },
    });
    await audit(tx, ctx, {
      action: 'integration.connected',
      entityType: 'Integration',
      entityId: row.id,
      after: { provider: p, account: accountOf(p, creds) },
    });
    if (background) await emitEvent(tx, ctx, INTEGRATION_SYNC_EVENT, { integrationId: row.id });
    return row;
  });
  if (background) return { id: integ.id, results: 0, devices: null, queued: true };
  await persistRun(ctx.db, ctx.organization.id, integ.id, p, creds, run);
  return {
    id: integ.id,
    results: run.results.length,
    devices: run.devices?.length ?? null,
    queued: false,
  };
}

export async function disconnectIntegration(ctx: RequestContext, provider: string) {
  requirePermission(ctx, 'integrations:manage');
  return ctx.db.run(async (tx) => {
    const integ = await tx.integration.findFirst({ where: { provider: provider as never } });
    if (!integ) throw new DomainError('not_found');
    await tx.checkResult.deleteMany({ where: { integrationId: integ.id } });
    if (provider === 'mdm') {
      // Los equipos importados desde GravityZone dejan de recibir datos: se quitan.
      const devs = await tx.device.findMany({ where: { source: GRAVITYZONE_SOURCE } });
      for (const d of devs)
        await tx.checkResult.deleteMany({ where: { targetRef: `device:${d.hostname}` } });
      await tx.device.deleteMany({ where: { source: GRAVITYZONE_SOURCE } });
    }
    await tx.integration.update({
      where: { id: integ.id },
      data: { status: 'disconnected', encryptedCredentials: null, lastError: null },
    });
    await audit(tx, ctx, {
      action: 'integration.disconnected',
      entityType: 'Integration',
      entityId: integ.id,
      after: { provider },
    });
    await checked(tx, ctx.organization.id, `integration.${provider}`);
  });
}

/** Vuelve a ejecutar una integración conectada (job diario o botón). */
export async function syncIntegration(
  db: TenantDb,
  integrationId: string,
  inject: ConnectorInject | CheckRunner = {},
) {
  const opts = typeof inject === 'function' ? { runner: inject } : inject;
  const integ = await db.run((tx) => tx.integration.findUnique({ where: { id: integrationId } }));
  if (!integ || integ.status === 'disconnected' || !integ.encryptedCredentials)
    return { skipped: true };
  const p = integ.provider as string;
  const creds = decryptJson<Record<string, unknown>>(integ.encryptedCredentials);
  if (!(p in credentialSchemas) && creds.kind !== 'oauth' && creds.kind !== 'aws')
    return { skipped: true };
  try {
    const run = await runConnector(p, creds, opts);
    await persistRun(db, integ.organizationId, integ.id, p, creds, run);
    return { skipped: false, results: run.results.length, devices: run.devices?.length ?? null };
  } catch (e) {
    await db.run((tx) =>
      tx.integration.update({
        where: { id: integ.id },
        data: {
          status: 'error',
          lastError: (e as Error).message.slice(0, 500),
          config: { ...((integ.config ?? {}) as Record<string, unknown>), syncing: false },
        },
      }),
    );
    // Solo se avisa al pasar a error (no en cada reintento diario).
    if (integ.status !== 'error') {
      await db.run((tx) =>
        tx.domainEvent.create({
          data: {
            organizationId: integ.organizationId,
            type: 'integration.failed',
            payload: { provider: integ.provider, error: (e as Error).message.slice(0, 200) },
          },
        }),
      );
    }
    return { skipped: false, error: (e as Error).message };
  }
}

/** Botón «Sincronizar»: encola la sincronización en el worker. */
export async function syncIntegrationNow(ctx: RequestContext, provider: string) {
  requirePermission(ctx, 'integrations:manage');
  const integ = await ctx.db.run((tx) =>
    tx.integration.findFirst({ where: { provider: provider as never } }),
  );
  if (!integ) throw new DomainError('not_found');
  // Todas las sincronizaciones van al worker: las APIs externas pueden tardar.
  {
    await ctx.db.run(async (tx) => {
      const config = (integ.config ?? {}) as Record<string, unknown>;
      await tx.integration.update({
        where: { id: integ.id },
        data: { config: { ...config, syncing: true } },
      });
      await emitEvent(tx, ctx, INTEGRATION_SYNC_EVENT, { integrationId: integ.id });
    });
    return { skipped: false, queued: true };
  }
}
