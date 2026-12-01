import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createOrgWithOwner, createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import { seedNmxCatalog, seedPlatform } from '@atalaya/db/seed';
import {
  addDomain,
  aggregateCheck,
  authenticateIngestToken,
  connectIntegration,
  createIngestToken,
  decryptJson,
  disconnectIntegration,
  encryptJson,
  evaluateDevice,
  evaluateDomain,
  getComplianceOverview,
  isPublicIp,
  listDomains,
  listIntegrations,
  listTasks,
  normalizeHostname,
  observeDomain,
  recomputeCompliance,
  revokeIngestToken,
  runGithubChecks,
  scanDomain,
  syncAutomatedTasks,
  upsertDevices,
  type DomainObservation,
  type RequestContext,
  type ScanDeps,
} from '../src';

const NOW = new Date('2026-06-15T12:00:00Z');
process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');

describe('validación de dominios y SSRF', () => {
  it('normaliza y rechaza IPs, puertos y TLD internos', () => {
    expect(normalizeHostname(' https://WWW.Acme.cl/login ')).toBe('www.acme.cl');
    for (const bad of [
      '10.0.0.1',
      'localhost',
      'intranet.local',
      'acme.cl:8443',
      '[::1]',
      'a..cl',
      '-x.cl',
      'acme',
    ]) {
      expect(normalizeHostname(bad), bad).toBeNull();
    }
  });

  it('solo IPs públicas', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])
      expect(isPublicIp(ip), ip).toBe(true);
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:10.0.0.1',
      '2001:db8::1',
    ]) {
      expect(isPublicIp(ip), ip).toBe(false);
    }
  });

  it('si el DNS resuelve a una IP privada no se conecta (DNS rebinding)', async () => {
    let connected = false;
    const deps: ScanDeps = {
      resolveIps: async () => ['93.184.216.34', '169.254.169.254'],
      resolveTxt: async () => [],
      tlsProbe: async () => {
        connected = true;
        return { authorized: true };
      },
      httpHead: async () => {
        connected = true;
        return { status: 200, headers: {} };
      },
    };
    const obs = await observeDomain('evil.example.com', deps);
    expect(obs.address).toBeNull();
    expect(obs.resolveError).toBe('non_public_address');
    expect(connected).toBe(false);
  });
});

describe('evaluación de dominios', () => {
  const good: DomainObservation = {
    hostname: 'acme.cl',
    address: '93.184.216.34',
    tls: { authorized: true, validTo: '2026-12-01T00:00:00Z', issuer: "Let's Encrypt" },
    http: {
      status: 200,
      headers: {
        'strict-transport-security': 'max-age=31536000; includeSubDomains',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
      },
    },
    txt: {
      root: ['v=spf1 include:_spf.google.com -all'],
      dmarc: ['v=DMARC1; p=reject'],
      dkimSelector: 'google',
    },
  };

  it('todo en orden', () => {
    const r = evaluateDomain(good, NOW);
    expect(r).toHaveLength(9);
    expect(r.filter((x) => x.status !== 'pass').map((x) => x.key)).toEqual([]);
  });

  it('detecta cada falla', () => {
    const r = Object.fromEntries(
      evaluateDomain(
        {
          ...good,
          tls: {
            authorized: false,
            authorizationError: 'CERT_HAS_EXPIRED',
            validTo: '2026-06-20T00:00:00Z',
          },
          http: {
            status: 200,
            headers: { 'strict-transport-security': 'max-age=300', 'x-frame-options': 'ALLOWALL' },
          },
          txt: { root: ['v=spf1 +all'], dmarc: ['v=DMARC1; p=none'], dkimSelector: null },
        },
        NOW,
      ).map((x) => [x.key, x.status]),
    );
    expect(r).toEqual({
      'domain.tls_valid': 'fail',
      'domain.tls_expiry': 'fail',
      'domain.hsts': 'fail',
      'domain.x_content_type_options': 'fail',
      'domain.csp': 'fail',
      'domain.x_frame_options': 'fail',
      'domain.spf': 'fail',
      'domain.dmarc': 'fail',
      'domain.dkim': 'fail',
    });
  });

  it('sitio caído: web en error, correo se evalúa igual', () => {
    const r = Object.fromEntries(
      evaluateDomain(
        { ...good, address: null, resolveError: 'no_address', tls: undefined, http: undefined },
        NOW,
      ).map((x) => [x.key, x.status]),
    );
    expect(r['domain.tls_valid']).toBe('error');
    expect(r['domain.hsts']).toBe('error');
    expect(r['domain.spf']).toBe('pass');
  });
});

describe('dispositivos, agregación y cifrado', () => {
  it('equipo sin reportar en 30 días queda en error', () => {
    const fresh = evaluateDevice(
      { diskEncrypted: true, antivirus: false, upToDate: null, screenLock: true, lastSeenAt: NOW },
      NOW,
    );
    expect(fresh.map((r) => r.status)).toEqual(['pass', 'fail', 'error', 'pass']);
    const stale = evaluateDevice(
      {
        diskEncrypted: true,
        antivirus: true,
        upToDate: true,
        screenLock: true,
        lastSeenAt: new Date('2026-04-01'),
      },
      NOW,
    );
    expect(stale.every((r) => r.status === 'error')).toBe(true);
  });

  it('agregación: una falla basta', () => {
    expect(aggregateCheck(['pass', 'pass'])).toBe('pass');
    expect(aggregateCheck(['pass', 'fail'])).toBe('fail');
    expect(aggregateCheck(['error'])).toBe('error');
    expect(aggregateCheck(['pass', 'error'])).toBe('fail');
    expect(aggregateCheck([])).toBeUndefined();
  });

  it('cifrado AES-GCM: ida y vuelta, y detecta manipulación', () => {
    const blob = encryptJson({ token: 'secreto' });
    expect(blob.toString('utf8')).not.toContain('secreto');
    expect(decryptJson<{ token: string }>(blob).token).toBe('secreto');
    blob.writeUInt8(blob.readUInt8(blob.length - 1) ^ 1, blob.length - 1);
    expect(() => decryptJson(blob)).toThrow();
  });
});

describe('GitHub', () => {
  const fake =
    (routes: Record<string, { status: number; body?: unknown }>) => async (url: string) => {
      const path = url.replace('https://api.github.com', '');
      const r = Object.entries(routes).find(([p]) => path.startsWith(p))?.[1] ?? { status: 404 };
      return { ok: r.status < 300, status: r.status, json: async () => r.body };
    };

  it('2FA, owners y protección de ramas', async () => {
    const r = await runGithubChecks(
      { org: 'acme', token: 'x'.repeat(40) },
      fake({
        '/orgs/acme/members': { status: 200, body: [{}, {}, {}, {}] },
        '/orgs/acme/repos': {
          status: 200,
          body: [
            { name: 'api', archived: false, default_branch: 'main' },
            { name: 'old', archived: true, default_branch: 'master' },
          ],
        },
        '/repos/acme/api/branches/main/protection': { status: 404 },
        '/orgs/acme': { status: 200, body: { two_factor_requirement_enabled: true } },
      }),
    );
    expect(Object.fromEntries(r.map((x) => [x.key, x.status]))).toEqual({
      'github.org_2fa_required': 'pass',
      'github.admin_count': 'fail',
      'github.branch_protection': 'fail',
    });
    await expect(
      runGithubChecks({ org: 'acme', token: 'x'.repeat(40) }, fake({ '/orgs': { status: 401 } })),
    ).rejects.toThrow('github_unauthorized');
    await expect(runGithubChecks({ org: 'nope', token: 'x'.repeat(40) }, fake({}))).rejects.toThrow(
      'github_org_not_found',
    );
  });
});

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());
let owner: RequestContext;

const fakeDeps = (tlsOk: boolean): ScanDeps => ({
  resolveIps: async () => ['93.184.216.34'],
  resolveTxt: async (name) =>
    name.startsWith('_dmarc')
      ? ['v=DMARC1; p=reject']
      : name.includes('_domainkey')
        ? []
        : ['v=spf1 -all'],
  tlsProbe: async () => ({ authorized: tlsOk, validTo: '2030-01-01T00:00:00Z' }),
  httpHead: async () => ({ status: 200, headers: { 'x-content-type-options': 'nosniff' } }),
});

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  await seedNmxCatalog(prisma, () => {});
  const { user, org, membership } = await createOrgWithOwner(prisma, 'Monitoreo');
  const plan = await prisma.plan.findUniqueOrThrow({ where: { key: 'starter' } });
  await prisma.organization.update({ where: { id: org.id }, data: { planId: plan.id } });
  owner = {
    user: { ...user, isPlatformAdmin: false },
    organization: { id: org.id, name: org.name, slug: org.slug, timezone: 'UTC' },
    membership: { id: membership.id, role: 'owner' },
    db: forTenant({ organizationId: org.id, userId: user.id }, prisma),
  };
}, 120_000);

describe('Monitoreo de punta a punta (sin red)', () => {
  it('dominios: límite del plan, escaneo, primera falla, resolución, cumplimiento y tareas', async () => {
    await expect(addDomain(owner, { hostname: 'localhost' })).rejects.toMatchObject({
      message: 'invalid_hostname',
    });
    const d = await addDomain(owner, { hostname: 'https://acme.cl/' });
    expect(d.hostname).toBe('acme.cl');
    await expect(addDomain(owner, { hostname: 'otra.cl' })).rejects.toMatchObject({
      message: 'domain_limit_reached',
    });

    await scanDomain(owner.db, d.id, fakeDeps(false), NOW);
    let tls = await prisma.checkResult.findFirstOrThrow({
      where: { checkKey: 'domain.tls_valid' },
    });
    expect(tls.status).toBe('fail');
    expect(tls.firstFailedAt).toEqual(NOW);

    await recomputeCompliance(owner.db, owner.organization.id);
    await syncAutomatedTasks(owner.db, owner.organization.id);
    const ov = await getComplianceOverview(owner);
    const a824 = ov.themes.flatMap((t) => t.items).find((i) => i.code === 'A.8.24')!;
    expect(a824.evidencesTotal).toBeGreaterThan(1);
    const tasks = await listTasks(owner, { category: 'domains' });
    expect(tasks.map((t) => t.title)).toContain('Certificado TLS válido (acme.cl)');
    expect(tasks.find((t) => t.title.startsWith('Certificado TLS válido'))?.priority).toBe(
      'very_high',
    );

    const later = new Date(NOW.getTime() + 3600_000);
    await scanDomain(owner.db, d.id, fakeDeps(true), later);
    tls = await prisma.checkResult.findFirstOrThrow({ where: { checkKey: 'domain.tls_valid' } });
    expect(tls).toEqual(
      expect.objectContaining({ status: 'pass', firstFailedAt: null, resolvedAt: later }),
    );
    await syncAutomatedTasks(owner.db, owner.organization.id);
    expect((await listTasks(owner, { category: 'domains' })).map((t) => t.title)).not.toContain(
      'Certificado TLS válido (acme.cl)',
    );

    const { domains, max } = await listDomains(owner);
    expect(max).toBe(1);
    expect(domains[0]!.checkResults).toHaveLength(9);
  });

  it('dispositivos: token de ingesta (hash, revocable) y chequeos por equipo', async () => {
    const t = await createIngestToken(owner, { name: 'Agente', kind: 'devices' });
    expect(t.token).toMatch(/^atl_dev_/);
    const stored = await prisma.ingestToken.findUniqueOrThrow({ where: { id: t.id } });
    expect(stored.tokenHash).not.toContain(t.token);
    const auth = await authenticateIngestToken(prisma, t.token, 'devices');
    expect(auth?.organizationId).toBe(owner.organization.id);
    expect(await authenticateIngestToken(prisma, t.token, 'incidents')).toBeNull();

    const res = await upsertDevices(
      forTenant({ organizationId: auth!.organizationId }, prisma),
      auth!.organizationId,
      {
        devices: [
          {
            hostname: 'mac-ana',
            os: 'macOS 15',
            diskEncrypted: true,
            antivirus: true,
            upToDate: false,
            screenLock: true,
          },
        ],
      },
      'agent',
    );
    expect(res.upserted).toBe(1);
    const fails = await prisma.checkResult.findMany({
      where: { targetRef: 'device:mac-ana', status: 'fail' },
    });
    expect(fails.map((f) => f.checkKey)).toEqual(['device.up_to_date']);

    await revokeIngestToken(owner, t.id);
    expect(await authenticateIngestToken(prisma, t.token, 'devices')).toBeNull();
  });

  it('integraciones: credenciales cifradas, no disponibles y desconexión', async () => {
    await expect(connectIntegration(owner, 'aws', {})).rejects.toMatchObject({
      message: 'provider_not_available',
    });
    await expect(
      connectIntegration(owner, 'github', { org: 'acme', token: 'x'.repeat(40) }, async () => {
        throw new Error('github_unauthorized');
      }),
    ).rejects.toMatchObject({ message: 'integration_credentials_invalid' });
    await connectIntegration(
      owner,
      'github',
      { org: 'acme', token: 'ghp_' + 'x'.repeat(36) },
      async () => [{ key: 'github.org_2fa_required', status: 'fail', details: {} }],
    );
    const row = await prisma.integration.findFirstOrThrow({ where: { provider: 'github' } });
    expect(Buffer.from(row.encryptedCredentials!).toString('utf8')).not.toContain('ghp_');
    const list = await listIntegrations(owner);
    const gh = list.find((i) => i.provider === 'github')!;
    expect(gh).toEqual(expect.objectContaining({ status: 'connected', account: 'acme' }));
    expect(JSON.stringify(list)).not.toContain('ghp_');
    expect(list.find((i) => i.provider === 'aws')).toEqual(
      expect.objectContaining({ available: true, auth: 'iam_role' }),
    );

    await disconnectIntegration(owner, 'github');
    expect(await prisma.checkResult.count({ where: { checkKey: { startsWith: 'github.' } } })).toBe(
      0,
    );
  });
});
