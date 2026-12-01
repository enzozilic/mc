import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createOrgWithOwner, createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import { seedNmxCatalog, seedPlatform } from '@atalaya/db/seed';
import {
  connectIntegration,
  disconnectIntegration,
  fetchGravityZoneDevices,
  gravityZoneHost,
  listDevices,
  listIntegrations,
  mapGravityZoneEndpoint,
  setDeviceOwner,
  createPerson,
  syncIntegration,
  type GravityZoneDevice,
  type GravityZoneRpc,
  type RequestContext,
} from '../src';

process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');

describe('GravityZone: mapeo y paginación', () => {
  it('mapea antimalware, actualizaciones, cifrado y último contacto', () => {
    expect(
      mapGravityZoneEndpoint({
        id: '1',
        name: 'WIN-ANA',
        operatingSystem: 'Windows 11 Pro',
        lastSeen: '2026-11-30T10:00:00',
        agent: { productOutdated: false, signatureOutdated: true },
        malwareStatus: { detection: true, infected: false },
        modules: { antimalware: true, encryption: true },
      }),
    ).toEqual({
      hostname: 'WIN-ANA',
      os: 'Windows 11 Pro',
      diskEncrypted: true,
      antivirus: true,
      upToDate: false,
      screenLock: null,
      lastSeenAt: new Date('2026-11-30T10:00:00Z'),
    });
    const infected = mapGravityZoneEndpoint({
      id: '2',
      name: 'MAC',
      modules: { antimalware: true },
      malwareStatus: { infected: true },
    });
    expect(infected.antivirus).toBe(false);
    // Módulo de cifrado apagado: GravityZone no lo administra → sin dato, no falla.
    expect(
      mapGravityZoneEndpoint({ id: '4', name: 'MAC2', modules: { encryption: false } })
        .diskEncrypted,
    ).toBeNull();
    const unknown = mapGravityZoneEndpoint({ id: '3', name: 'X' });
    expect([unknown.antivirus, unknown.upToDate, unknown.diskEncrypted]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('host de la consola: solo nombres públicos', () => {
    expect(gravityZoneHost('https://cloud.gravityzone.bitdefender.com/')).toBe(
      'cloud.gravityzone.bitdefender.com',
    );
    expect(gravityZoneHost('10.0.0.5')).toBeNull();
    expect(gravityZoneHost('gz.local')).toBeNull();
  });

  it('recorre todas las páginas y pide el detalle de cada equipo', async () => {
    const calls: string[] = [];
    const rpc: GravityZoneRpc = async (method, params) => {
      calls.push(`${method}:${JSON.stringify(params)}`);
      if (method === 'getEndpointsList') {
        const page = params.page as number;
        return {
          pagesCount: 2,
          items: page === 1 ? [{ id: 'a', name: 'A' }] : [{ id: 'b', name: 'B' }],
        };
      }
      return {
        id: params.endpointId,
        name: `HOST-${params.endpointId}`,
        modules: { antimalware: true },
      };
    };
    const devices = await fetchGravityZoneDevices(rpc, { delayMs: 0 });
    expect(devices.map((d) => d.hostname)).toEqual(['HOST-a', 'HOST-b']);
    expect(calls[0]).toBe('getEndpointsList:{"isManaged":true,"page":1,"perPage":100}');
  });
});

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());
let owner: RequestContext;

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  await seedNmxCatalog(prisma, () => {});
  const { user, org, membership } = await createOrgWithOwner(prisma, 'GZ');
  owner = {
    user: { ...user, isPlatformAdmin: false },
    organization: { id: org.id, name: org.name, slug: org.slug, timezone: 'UTC' },
    membership: { id: membership.id, role: 'owner' },
    db: forTenant({ organizationId: org.id, userId: user.id }, prisma),
  };
}, 120_000);

const dev = (hostname: string, over: Partial<GravityZoneDevice> = {}): GravityZoneDevice => ({
  hostname,
  os: 'Windows 11',
  diskEncrypted: true,
  antivirus: true,
  upToDate: true,
  screenLock: null,
  lastSeenAt: new Date(),
  ...over,
});

describe('GravityZone de punta a punta (sin red)', () => {
  it('conecta, importa equipos con sus chequeos, sincroniza podando y desconecta', async () => {
    await expect(
      connectIntegration(owner, 'mdm', { host: '192.168.1.10', apiKey: 'k'.repeat(32) }),
    ).rejects.toThrow();
    await expect(
      connectIntegration(
        owner,
        'mdm',
        { host: 'cloud.gravityzone.bitdefender.com', apiKey: 'k'.repeat(32) },
        {
          fetchDevices: async () => {
            throw new Error('gravityzone_unauthorized');
          },
        },
      ),
    ).rejects.toMatchObject({ message: 'integration_credentials_invalid' });

    // Un equipo cargado por la API de ingesta no se toca al podar GravityZone.
    await prisma.device.create({
      data: { organizationId: owner.organization.id, hostname: 'agente-1', source: 'agent' },
    });

    const r = await connectIntegration(
      owner,
      'mdm',
      { host: 'https://cloud.gravityzone.bitdefender.com', apiKey: 'k'.repeat(32) },
      { fetchDevices: async () => [dev('WIN-ANA', { upToDate: false }), dev('WIN-BETO')] },
    );
    expect(r.devices).toBe(2);
    let list = await listDevices(owner);
    expect(list.devices.map((d) => [d.hostname, d.source])).toEqual([
      ['agente-1', 'agent'],
      ['WIN-ANA', 'gravityzone'],
      ['WIN-BETO', 'gravityzone'],
    ]);
    const ana = list.devices.find((d) => d.hostname === 'WIN-ANA')!;
    expect(ana.checks.find((c) => c.checkKey === 'device.up_to_date')?.status).toBe('fail');
    expect(ana.checks.find((c) => c.checkKey === 'device.screen_lock')?.status).toBe('error');

    const row = await prisma.integration.findFirstOrThrow({ where: { provider: 'mdm' } });
    expect(Buffer.from(row.encryptedCredentials!).toString('utf8')).not.toContain('kkkk');
    const integ = (await listIntegrations(owner)).find((i) => i.provider === 'mdm')!;
    expect(integ).toEqual(
      expect.objectContaining({
        name: 'Bitdefender GravityZone',
        account: 'cloud.gravityzone.bitdefender.com',
        devices: 2,
      }),
    );

    // El usuario se asigna a mano y una nueva sincronización no lo pisa.
    const anaP = await createPerson(owner, {
      firstName: 'Ana',
      lastName: 'Pérez',
      email: 'ana@gz.test',
    });
    await setDeviceOwner(owner, ana.id, { personId: anaP.id });
    await syncIntegration(owner.db, row.id, {
      fetchDevices: async () => [dev('WIN-ANA'), dev('WIN-BETO')],
    });
    expect((await prisma.device.findUniqueOrThrow({ where: { id: ana.id } })).personId).toBe(
      anaP.id,
    );
    await setDeviceOwner(owner, ana.id, { personId: '' });
    expect((await prisma.device.findUniqueOrThrow({ where: { id: ana.id } })).personId).toBeNull();
    await setDeviceOwner(owner, ana.id, { personId: anaP.id });

    // WIN-BETO se dio de baja en la consola: se quita al sincronizar.
    await syncIntegration(owner.db, row.id, { fetchDevices: async () => [dev('WIN-ANA')] });
    list = await listDevices(owner);
    expect(list.devices.map((d) => d.hostname)).toEqual(['agente-1', 'WIN-ANA']);
    expect(await prisma.checkResult.count({ where: { targetRef: 'device:WIN-BETO' } })).toBe(0);

    // Falla de la API: la integración queda en error y los equipos se conservan.
    const failed = await syncIntegration(owner.db, row.id, {
      fetchDevices: async () => {
        throw new Error('gravityzone_http_500');
      },
    });
    expect(failed.error).toBe('gravityzone_http_500');
    expect((await prisma.integration.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
      'error',
    );
    expect((await listDevices(owner)).devices).toHaveLength(2);

    // Desde la web: valida con una llamada, responde al instante y el worker importa.
    let validated = false;
    const bg = await connectIntegration(
      owner,
      'mdm',
      { host: 'cloud.gravityzone.bitdefender.com', apiKey: 'k'.repeat(32) },
      {
        background: true,
        validate: async () => {
          validated = true;
        },
      },
    );
    expect(bg.queued).toBe(true);
    expect(validated).toBe(true);
    expect((await listIntegrations(owner)).find((i) => i.provider === 'mdm')?.syncing).toBe(true);
    const ev = await prisma.domainEvent.findFirstOrThrow({
      where: { type: 'integration.sync_requested' },
    });
    expect((ev.payload as { integrationId: string }).integrationId).toBe(row.id);
    await syncIntegration(owner.db, row.id, { fetchDevices: async () => [dev('WIN-ANA')] });
    expect((await listIntegrations(owner)).find((i) => i.provider === 'mdm')?.syncing).toBe(false);

    await disconnectIntegration(owner, 'mdm');
    expect((await listDevices(owner)).devices.map((d) => d.hostname)).toEqual(['agente-1']);
  });
});
