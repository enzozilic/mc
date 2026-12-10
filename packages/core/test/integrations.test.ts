import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { forTenant } from '@atalaya/db';
import { createOrgWithOwner, createTestPrisma, resetDatabase } from '@atalaya/db/testing';
import { seedNmxCatalog, seedPlatform } from '@atalaya/db/seed';
import {
  authorizeUrl,
  awsCloudFormationTemplate,
  awsQuickCreateUrl,
  awsTemplateUrl,
  normalizeRoleInput,
  completeOAuth,
  connectAws,
  createPkce,
  exchangeCode,
  freshAccessToken,
  listIntegrations,
  parseRoleArn,
  prepareAws,
  runAwsChecks,
  runAzure,
  runGcp,
  runGoogleWorkspace,
  runJira,
  runMicrosoft365,
  runSlack,
  signState,
  startOAuth,
  syncIntegration,
  setIntegrationTarget,
  verifyState,
  type FetchLike,
  type RequestContext,
} from '../src';

process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
process.env.AUTH_SECRET ??= 'test-secret-0123456789';
process.env.OAUTH_GOOGLE_CLIENT_ID = 'gid';
process.env.OAUTH_GOOGLE_CLIENT_SECRET = 'gsecret';
process.env.OAUTH_SLACK_CLIENT_ID = 'sid';
process.env.OAUTH_SLACK_CLIENT_SECRET = 'ssecret';

/** fetch falso: primera ruta que coincida por prefijo (sin red). */
function fake(
  routes: Record<string, unknown | ((body?: string) => unknown)>,
  calls: string[] = [],
): FetchLike {
  return async (url, init) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    const hit = Object.entries(routes).find(([p]) => url.startsWith(p));
    if (!hit) return { ok: false, status: 404, json: async () => ({}) };
    const v =
      typeof hit[1] === 'function' ? (hit[1] as (b?: string) => unknown)(init?.body) : hit[1];
    const status = (v as { __status?: number })?.__status ?? 200;
    return { ok: status < 300, status, json: async () => v };
  };
}

const NOW = new Date('2026-06-15T12:00:00Z');

describe('OAuth: state, PKCE, URL, canje y renovación', () => {
  it('state firmado: válido, manipulado o vencido', () => {
    const s = signState({
      provider: 'google_workspace',
      organizationId: 'o',
      userId: 'u',
      verifier: 'v',
    });
    expect(verifyState(s)?.organizationId).toBe('o');
    const [payload, sig] = s.split('.');
    const forged = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(payload!, 'base64url').toString()),
        organizationId: 'otra',
      }),
    ).toString('base64url');
    expect(verifyState(`${forged}.${sig}`)).toBeNull();
    expect(verifyState(s, Date.now() + 11 * 60_000)).toBeNull();
  });

  it('URL de autorización con PKCE (Google) y user_scope (Slack)', () => {
    const { challenge } = createPkce();
    const g = new URL(
      authorizeUrl('google_workspace', { state: 'st', challenge, redirectUri: 'https://app/cb' }),
    );
    expect(g.searchParams.get('code_challenge_method')).toBe('S256');
    expect(g.searchParams.get('access_type')).toBe('offline');
    expect(g.searchParams.get('scope')).toContain('admin.directory.user.readonly');
    const s = new URL(
      authorizeUrl('slack', { state: 'st', challenge, redirectUri: 'https://app/cb' }),
    );
    expect(s.searchParams.get('user_scope')).toBe('users:read,team:read');
    expect(s.searchParams.get('code_challenge')).toBeNull();
  });

  it('canje de código y renovación con refresh token', async () => {
    const t = await exchangeCode(
      'google_workspace',
      'c',
      { verifier: 'v', redirectUri: 'r' },
      fake({
        'https://oauth2.googleapis.com/token': {
          access_token: 'a1',
          refresh_token: 'r1',
          expires_in: 3600,
        },
      }),
      NOW.getTime(),
    );
    expect(t).toEqual({
      accessToken: 'a1',
      refreshToken: 'r1',
      expiresAt: NOW.getTime() + 3_600_000,
      scope: null,
    });
    // Slack: el token de usuario viene en authed_user.
    const sl = await exchangeCode(
      'slack',
      'c',
      { verifier: 'v', redirectUri: 'r' },
      fake({
        'https://slack.com/api/oauth.v2.access': {
          ok: true,
          authed_user: { access_token: 'xoxp-1', scope: 'users:read' },
        },
      }),
    );
    expect(sl.accessToken).toBe('xoxp-1');
    let saved = '';
    const fresh = await freshAccessToken(
      'google_workspace',
      { ...t, expiresAt: NOW.getTime() + 30_000 },
      async (n) => {
        saved = n.accessToken;
      },
      fake({ 'https://oauth2.googleapis.com/token': { access_token: 'a2', expires_in: 3600 } }),
      NOW.getTime(),
    );
    expect([fresh, saved]).toEqual(['a2', 'a2']);
    await expect(
      exchangeCode(
        'google_workspace',
        'c',
        { verifier: 'v', redirectUri: 'r' },
        fake({ 'https://oauth2.googleapis.com/token': { __status: 400, error: 'invalid_grant' } }),
      ),
    ).rejects.toThrow('invalid_grant');
  });
});

describe('conectores (respuestas con la forma de cada API)', () => {
  it('Google Workspace', async () => {
    const r = await runGoogleWorkspace(
      't',
      fake({
        'https://admin.googleapis.com/admin/directory/v1/users': {
          users: [
            {
              primaryEmail: 'ana@acme.cl',
              isAdmin: true,
              isEnrolledIn2Sv: true,
              lastLoginTime: '2026-06-10T00:00:00Z',
            },
            {
              primaryEmail: 'beto@acme.cl',
              isAdmin: false,
              isEnrolledIn2Sv: false,
              lastLoginTime: '1970-01-01T00:00:00.000Z',
              creationTime: '2025-01-01T00:00:00Z',
            },
            { primaryEmail: 'ex@acme.cl', suspended: true, isEnrolledIn2Sv: false },
          ],
        },
      }),
      NOW,
    );
    expect(r.account).toBe('acme.cl');
    expect(Object.fromEntries(r.results.map((x) => [x.key, x.status]))).toEqual({
      'gws.users_2sv': 'fail',
      'gws.super_admins': 'pass',
      'gws.inactive_users': 'fail',
    });
  });

  it('Microsoft 365: MFA, administradores y política; sin licencia P1 queda en error', async () => {
    const r = await runMicrosoft365(
      't',
      fake({
        'https://graph.microsoft.com/v1.0/organization': { value: [{ displayName: 'Acme SpA' }] },
        'https://graph.microsoft.com/v1.0/reports/authenticationMethods': { __status: 403 },
        "https://graph.microsoft.com/v1.0/directoryRoles(roleTemplateId='62e90394-69f5-4237-9190-012177145e10')/members":
          { value: [{}, {}] },
        'https://graph.microsoft.com/v1.0/policies/identitySecurityDefaultsEnforcementPolicy': {
          isEnabled: false,
        },
        'https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies': {
          value: [{ state: 'enabled', grantControls: { builtInControls: ['mfa'] } }],
        },
      }),
    );
    expect(r.account).toBe('Acme SpA');
    expect(Object.fromEntries(r.results.map((x) => [x.key, x.status]))).toEqual({
      'm365.users_mfa': 'error',
      'm365.global_admins': 'pass',
      'm365.mfa_enforced': 'pass',
    });
  });

  it('Azure, Google Cloud, Slack y Jira', async () => {
    const az = await runAzure(
      't',
      fake({
        'https://management.azure.com/subscriptions?': {
          value: [{ subscriptionId: 's1', displayName: 'Prod', state: 'Enabled' }],
        },
        'https://management.azure.com/subscriptions/s1/providers/Microsoft.Security/pricings': {
          value: [{ properties: { pricingTier: 'Free' } }],
        },
        'https://management.azure.com/subscriptions/s1/providers/Microsoft.Storage/storageAccounts':
          {
            value: [
              {
                name: 'logs',
                properties: { allowBlobPublicAccess: true, minimumTlsVersion: 'TLS1_2' },
              },
            ],
          },
      }),
    );
    expect(az.results.map((x) => x.status)).toEqual(['fail', 'fail', 'pass']);

    const calls: string[] = [];
    const gcp = await runGcp(
      't',
      fake(
        {
          'https://cloudresourcemanager.googleapis.com/v1/projects?': {
            projects: [{ projectId: 'web-prod' }],
          },
          'https://cloudresourcemanager.googleapis.com/v1/projects/web-prod:getIamPolicy': {
            bindings: [
              { role: 'roles/viewer', members: ['allUsers'] },
              { role: 'roles/owner', members: ['user:a@x', 'user:b@x'] },
            ],
          },
        },
        calls,
      ),
    );
    expect(gcp.results.map((x) => x.status)).toEqual(['fail', 'pass']);
    expect(calls.some((c) => c.startsWith('POST') && c.includes(':getIamPolicy'))).toBe(true);

    const sl = await runSlack(
      't',
      fake({
        'https://slack.com/api/team.info': { ok: true, team: { name: 'Acme' } },
        'https://slack.com/api/users.list': {
          ok: true,
          members: [
            { id: 'U1', name: 'ana', is_admin: true, has_2fa: true },
            { id: 'U2', name: 'beto', has_2fa: false },
            { id: 'USLACKBOT', name: 'slackbot', is_bot: false },
            { id: 'B1', name: 'bot', is_bot: true },
          ],
        },
      }),
    );
    expect(sl.results.map((x) => [x.key, x.status])).toEqual([
      ['slack.users_2fa', 'fail'],
      ['slack.admins', 'pass'],
    ]);

    const jira = await runJira(
      't',
      fake({
        'https://api.atlassian.com/oauth/token/accessible-resources': [
          { id: 'c1', name: 'acme', url: 'https://acme.atlassian.net' },
        ],
        'https://api.atlassian.com/ex/jira/c1/rest/api/3/permissionscheme': {
          permissionSchemes: [
            {
              name: 'Default',
              permissions: [{ permission: 'BROWSE_PROJECTS', holder: { type: 'anyone' } }],
            },
          ],
        },
        'https://api.atlassian.com/ex/jira/c1/rest/api/3/group/bulk': {
          values: [
            { name: 'site-admins', groupId: 'g1' },
            { name: 'devs', groupId: 'g2' },
          ],
        },
        'https://api.atlassian.com/ex/jira/c1/rest/api/3/group/member': {
          values: [{ accountId: 'a' }, { accountId: 'b' }],
        },
      }),
    );
    expect(jira.account).toBe('acme');
    expect(jira.results.map((x) => x.status)).toEqual(['fail', 'pass']);
  });

  it('AWS en un clic: plantilla, enlace quick-create y número de cuenta', () => {
    const tpl = awsCloudFormationTemplate({
      platformAccountId: '111122223333',
      externalId: 'atl-abc',
    });
    expect(tpl).toContain('RoleName: PanoptesSecurityAudit');
    expect(tpl).toContain("Default: '111122223333'");
    expect(tpl).toContain('sts:ExternalId: !Ref ExternalId');
    expect(tpl).toContain('arn:aws:iam::aws:policy/SecurityAudit');
    expect(tpl).toContain("AWS: !Sub 'arn:aws:iam::${PlatformAccountId}:root'");
    const url = new URL(
      awsQuickCreateUrl(
        'https://bucket.s3.amazonaws.com/atalaya.yaml',
        '111122223333',
        'atl-abc',
        'sa-east-1',
      ),
    );
    expect(url.hostname).toBe('console.aws.amazon.com');
    const q = new URLSearchParams(url.hash.split('?')[1]);
    expect(q.get('param_ExternalId')).toBe('atl-abc');
    expect(q.get('templateURL')).toBe('https://bucket.s3.amazonaws.com/atalaya.yaml');
    // AWS solo acepta plantillas en S3.
    expect(awsTemplateUrl({ AWS_CFN_TEMPLATE_URL: 'https://evil.example.com/x.yaml' })).toBeNull();
    expect(
      awsTemplateUrl({ AWS_CFN_TEMPLATE_URL: 'https://b.s3.us-east-1.amazonaws.com/t.yaml' }),
    ).not.toBeNull();
    expect(normalizeRoleInput('1234-5678-9012')).toBe(
      'arn:aws:iam::123456789012:role/PanoptesSecurityAudit',
    );
    expect(normalizeRoleInput('arn:aws:iam::123456789012:role/Otro')).toBe(
      'arn:aws:iam::123456789012:role/Otro',
    );
    expect(normalizeRoleInput('12345')).toBeNull();
  });

  it('AWS: rol con ExternalId y chequeos', async () => {
    expect(parseRoleArn('arn:aws:iam::123456789012:role/PanoptesAudit')).toEqual({
      accountId: '123456789012',
    });
    expect(parseRoleArn('arn:aws:iam::12:role/x')).toBeNull();
    const r = await runAwsChecks(
      {
        accountSummary: async () => ({ AccountMFAEnabled: 1 }),
        passwordPolicy: async () => ({ MinimumPasswordLength: 8 }),
        trails: async () => [{ arn: 'a', multiRegion: true, logging: true }],
        publicAccessBlock: async () => null,
      },
      '123456789012',
    );
    expect(r.results.map((x) => [x.key, x.status])).toEqual([
      ['aws.root_mfa', 'pass'],
      ['aws.password_policy', 'fail'],
      ['aws.cloudtrail', 'pass'],
      ['aws.s3_public_block', 'fail'],
    ]);
  });
});

const prisma = createTestPrisma();
afterAll(() => prisma.$disconnect());
let owner: RequestContext;
let editor: RequestContext;

beforeAll(async () => {
  await resetDatabase(prisma);
  await seedPlatform(prisma);
  await seedNmxCatalog(prisma, () => {});
  const plan = await prisma.plan.findUniqueOrThrow({ where: { key: 'enterprise' } });
  const { user, org, membership } = await createOrgWithOwner(prisma, 'Integra');
  await prisma.organization.update({ where: { id: org.id }, data: { planId: plan.id } });
  owner = {
    user: { ...user, isPlatformAdmin: false },
    organization: { id: org.id, name: org.name, slug: org.slug, timezone: 'UTC' },
    membership: { id: membership.id, role: 'owner' },
    db: forTenant({ organizationId: org.id, userId: user.id }, prisma),
  };
  const eu = await prisma.user.create({ data: { email: 'e@int.test', name: 'E' } });
  const em = await prisma.membership.create({
    data: { organizationId: org.id, userId: eu.id, role: 'editor' },
  });
  editor = {
    ...owner,
    user: { ...eu, isPlatformAdmin: false },
    membership: { id: em.id, role: 'editor' },
  };
}, 120_000);

describe('flujo completo de conexión', () => {
  it('OAuth: solo administradores, state ligado a la sesión, tokens cifrados y sincronización con renovación', async () => {
    await expect(startOAuth(editor, 'google_workspace', 'https://app.test')).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(startOAuth(owner, 'microsoft_365', 'https://app.test')).rejects.toMatchObject({
      message: 'oauth_not_configured',
    });
    const { state, url } = await startOAuth(owner, 'google_workspace', 'https://app.test');
    expect(url).toContain(
      'redirect_uri=https%3A%2F%2Fapp.test%2Fapi%2Fv1%2Fintegrations%2Fgoogle_workspace%2Foauth%2Fcallback',
    );

    // La cookie no coincide (CSRF) o el state es de otra organización: rechazado.
    await expect(
      completeOAuth(
        owner,
        'google_workspace',
        { code: 'c', state, cookieState: 'otra' },
        'https://app.test',
      ),
    ).rejects.toMatchObject({ message: 'oauth_state_mismatch' });
    const other = await createOrgWithOwner(prisma, 'Otra');
    const otherCtx = {
      ...owner,
      organization: { ...owner.organization, id: other.org.id },
      user: { ...owner.user },
    };
    await expect(
      completeOAuth(
        otherCtx,
        'google_workspace',
        { code: 'c', state, cookieState: state },
        'https://app.test',
      ),
    ).rejects.toMatchObject({ message: 'oauth_state_mismatch' });

    const tokenFetch = fake({
      'https://oauth2.googleapis.com/token': {
        access_token: 'ya29-secret',
        refresh_token: 'rt',
        expires_in: 1,
      },
    });
    const row = await completeOAuth(
      owner,
      'google_workspace',
      { code: 'c', state, cookieState: state },
      'https://app.test',
      tokenFetch,
    );
    const stored = await prisma.integration.findUniqueOrThrow({ where: { id: row.id } });
    expect(Buffer.from(stored.encryptedCredentials!).toString('utf8')).not.toContain('ya29-secret');
    expect(await prisma.domainEvent.count({ where: { type: 'integration.sync_requested' } })).toBe(
      1,
    );

    // El token vence: se renueva y se ejecutan los chequeos.
    const calls: string[] = [];
    const r = await syncIntegration(owner.db, row.id, {
      fetch: fake(
        {
          'https://oauth2.googleapis.com/token': { access_token: 'ya29-new', expires_in: 3600 },
          'https://admin.googleapis.com/admin/directory/v1/users': {
            users: [
              {
                primaryEmail: 'ana@acme.cl',
                isAdmin: true,
                isEnrolledIn2Sv: true,
                lastLoginTime: new Date().toISOString(),
              },
            ],
          },
        },
        calls,
      ),
    });
    expect(r).toEqual(expect.objectContaining({ skipped: false, results: 3 }));
    expect(calls[0]).toBe('POST https://oauth2.googleapis.com/token');
    const g = (await listIntegrations(owner)).find((i) => i.provider === 'google_workspace')!;
    expect(g).toEqual(
      expect.objectContaining({
        status: 'connected',
        account: 'acme.cl',
        configured: true,
        auth: 'oauth',
        syncing: false,
      }),
    );
    expect(
      await prisma.checkResult.count({ where: { integrationId: row.id, status: 'pass' } }),
    ).toBe(3);
    // Sin activar la sincronización del directorio no se toca el personal.
    expect(await prisma.person.count({ where: { organizationId: owner.organization.id } })).toBe(0);
    await expect(
      setIntegrationTarget(editor, 'google_workspace', { syncPeople: true }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await setIntegrationTarget(owner, 'google_workspace', { syncPeople: true });
    await owner.db.run((tx) =>
      tx.person.create({
        data: {
          organizationId: owner.organization.id,
          email: 'ana@acme.cl',
          firstName: 'Ana',
          lastName: 'Previa',
        },
      }),
    );
    const dir = {
      'https://admin.googleapis.com/admin/directory/v1/users': {
        users: [
          {
            id: 'g1',
            primaryEmail: 'ANA@acme.cl',
            name: { givenName: 'Ana', familyName: 'P' },
            isEnrolledIn2Sv: true,
            lastLoginTime: new Date().toISOString(),
          },
          {
            id: 'g2',
            primaryEmail: 'beto@acme.cl',
            name: { givenName: 'Beto', familyName: 'Soto' },
            organizations: [{ primary: true, department: 'Ventas', title: 'Ejecutivo' }],
            isEnrolledIn2Sv: true,
            lastLoginTime: new Date().toISOString(),
          },
          { id: 'g3', primaryEmail: 'ex@acme.cl', suspended: true, name: { givenName: 'Ex' } },
          { id: 'g4', primaryEmail: 'no-es-correo', name: { givenName: 'X' } },
        ],
      },
    };
    await syncIntegration(owner.db, row.id, { fetch: fake(dir) });
    const people = await prisma.person.findMany({
      where: { organizationId: owner.organization.id },
      include: { department: true },
      orderBy: { email: 'asc' },
    });
    expect(people.map((p) => [p.email, p.externalId, p.lastName])).toEqual([
      ['ana@acme.cl', 'g1', 'Previa'], // existente: se vincula sin pisar su nombre
      ['beto@acme.cl', 'g2', 'Soto'],
    ]);
    expect(people[1]!.department?.name).toBe('Ventas');
    expect(people[1]!.position).toBe('Ejecutivo');
    // Idempotente.
    await syncIntegration(owner.db, row.id, { fetch: fake(dir) });
    expect(await prisma.person.count({ where: { organizationId: owner.organization.id } })).toBe(2);
  });

  it('AWS: ExternalId estable por organización y conexión validada', async () => {
    const a = await prepareAws(owner);
    const b = await prepareAws(owner);
    expect(a.externalId).toMatch(/^atl-[0-9a-f]{32}$/);
    expect(b.externalId).toBe(a.externalId);
    await expect(connectAws(owner, { roleArn: 'no-es-un-arn' })).rejects.toMatchObject({
      message: 'aws_invalid_role_arn',
    });
    await connectAws(
      owner,
      { roleArn: 'arn:aws:iam::123456789012:role/PanoptesAudit' },
      {
        awsReader: {
          accountSummary: async () => ({ AccountMFAEnabled: 1 }),
          passwordPolicy: async () => ({ MinimumPasswordLength: 16 }),
          trails: async () => [{ arn: 'a', multiRegion: true, logging: true }],
          publicAccessBlock: async () => ({
            BlockPublicAcls: true,
            IgnorePublicAcls: true,
            BlockPublicPolicy: true,
            RestrictPublicBuckets: true,
          }),
        },
      },
    );
    const aws = (await listIntegrations(owner)).find((i) => i.provider === 'aws')!;
    expect(aws).toEqual(expect.objectContaining({ status: 'connected', account: '123456789012' }));
    const integ = await prisma.integration.findFirstOrThrow({ where: { provider: 'aws' } });
    expect((integ.config as { externalId: string }).externalId).toBe(a.externalId);
  });
});
