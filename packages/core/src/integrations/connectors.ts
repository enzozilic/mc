/**
 * Conectores con inicio de sesión (D-39): chequeos de solo lectura contra las
 * APIs públicas de cada proveedor. Reciben un token ya vigente y una función
 * fetch inyectable (los tests no usan red).
 */
import type { CheckOutcomeResult } from '../monitoring/domains';
import { runGithubChecks } from '../monitoring/checks';
import type { FetchLike, OAuthProvider } from './oauth';

/** Persona del directorio (Google Workspace / Entra ID) para sincronizar el personal. */
export interface DirectoryPerson {
  externalId: string;
  email: string;
  firstName: string;
  lastName: string;
  department: string | null;
  position: string | null;
  active: boolean;
}

export interface ConnectorRun {
  results: CheckOutcomeResult[];
  /** Nombre de la cuenta conectada (dominio, organización, tenant…). */
  account: string;
  /** Directorio de personas (solo si la organización activó la sincronización). */
  people?: DirectoryPerson[];
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 160) : null);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Json = Record<string, unknown>;

/** GET con token Bearer; lanza un error legible ante 401/403. */
function client(token: string, fetchImpl: FetchLike, extraHeaders: Record<string, string> = {}) {
  let calls = 0;
  return async function get(
    url: string,
    init: { method?: string; body?: string } = {},
  ): Promise<Json> {
    if (++calls > 400) throw new Error('connector_too_many_requests');
    const res = await fetchImpl(url, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...extraHeaders,
      },
      body: init.body,
    });
    if (res.status === 401)
      throw new Error('connector_unauthorized: vuelve a conectar la integración');
    if (res.status === 403)
      throw new Error(`connector_forbidden: faltan permisos (${new URL(url).pathname})`);
    if (!res.ok) throw new Error(`connector_http_${res.status} (${new URL(url).pathname})`);
    return (await res.json()) as Json;
  };
}

const pass = (key: string, details: Json = {}): CheckOutcomeResult => ({
  key,
  status: 'pass',
  details,
});
const fail = (key: string, details: Json = {}): CheckOutcomeResult => ({
  key,
  status: 'fail',
  details,
});
const error = (key: string, e: unknown): CheckOutcomeResult => ({
  key,
  status: 'error',
  details: { error: String((e as Error)?.message ?? e).slice(0, 200) },
});

/** Ejecuta un chequeo aislando sus errores (uno sin permisos no tumba a los demás). */
async function safe(key: string, fn: () => Promise<CheckOutcomeResult>) {
  try {
    return await fn();
  } catch (e) {
    if (String((e as Error).message).startsWith('connector_unauthorized')) throw e;
    return error(key, e);
  }
}

const DAY = 86_400_000;

// ── Google Workspace (Admin SDK Directory API) ──────────────────────────

export async function runGoogleWorkspace(
  token: string,
  fetchImpl: FetchLike,
  now = new Date(),
): Promise<ConnectorRun> {
  const get = client(token, fetchImpl);
  const users: Json[] = [];
  let pageToken = '';
  do {
    const r = await get(
      `https://admin.googleapis.com/admin/directory/v1/users?customer=my_customer&maxResults=500${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
    );
    users.push(...((r.users as Json[]) ?? []));
    pageToken = typeof r.nextPageToken === 'string' ? r.nextPageToken : '';
  } while (pageToken && users.length < 20_000);
  const active = users.filter((u) => u.suspended !== true && u.archived !== true);
  const without2sv = active
    .filter((u) => u.isEnrolledIn2Sv !== true)
    .map((u) => String(u.primaryEmail));
  const admins = active.filter((u) => u.isAdmin === true).map((u) => String(u.primaryEmail));
  const inactive = active
    .filter((u) => {
      const last = typeof u.lastLoginTime === 'string' ? new Date(u.lastLoginTime).getTime() : 0;
      const created = typeof u.creationTime === 'string' ? new Date(u.creationTime).getTime() : 0;
      // Nunca inició sesión (1970) cuenta desde su creación.
      const ref = last > 0 ? last : created;
      return ref > 0 && now.getTime() - ref > 90 * DAY;
    })
    .map((u) => String(u.primaryEmail));
  const domain =
    String(active[0]?.primaryEmail ?? users[0]?.primaryEmail ?? '').split('@')[1] ??
    'Google Workspace';
  const people: DirectoryPerson[] = users
    .map((u) => {
      const name = (u.name ?? {}) as Json;
      const org = (((u.organizations as Json[]) ?? []).find((o) => o.primary) ??
        ((u.organizations as Json[]) ?? [])[0] ??
        {}) as Json;
      return {
        externalId: String(u.id ?? ''),
        email: String(u.primaryEmail ?? '').toLowerCase(),
        firstName: str(name.givenName) ?? String(u.primaryEmail ?? '').split('@')[0]!,
        lastName: str(name.familyName) ?? '',
        department: str(org.department),
        position: str(org.title),
        active: u.suspended !== true && u.archived !== true,
      };
    })
    .filter((p) => p.externalId && EMAIL_RE.test(p.email));
  return {
    account: domain,
    people,
    results: [
      without2sv.length === 0
        ? pass('gws.users_2sv', { users: active.length })
        : fail('gws.users_2sv', { without2sv: without2sv.slice(0, 50), count: without2sv.length }),
      admins.length <= 3
        ? pass('gws.super_admins', { count: admins.length })
        : fail('gws.super_admins', { count: admins.length, admins: admins.slice(0, 20) }),
      inactive.length === 0
        ? pass('gws.inactive_users')
        : fail('gws.inactive_users', { count: inactive.length, users: inactive.slice(0, 50) }),
    ],
  };
}

// ── Microsoft 365 (Microsoft Graph) ─────────────────────────────────────

const GLOBAL_ADMIN_TEMPLATE = '62e90394-69f5-4237-9190-012177145e10';

export async function runMicrosoft365(token: string, fetchImpl: FetchLike): Promise<ConnectorRun> {
  const get = client(token, fetchImpl);
  const org = await get(
    'https://graph.microsoft.com/v1.0/organization?$select=displayName,verifiedDomains',
  );
  const orgRow = ((org.value as Json[]) ?? [])[0] ?? {};
  const account = String(orgRow.displayName ?? 'Microsoft 365');
  const results = await Promise.all([
    safe('m365.users_mfa', async () => {
      const rows: Json[] = [];
      let url: string | null =
        'https://graph.microsoft.com/v1.0/reports/authenticationMethods/userRegistrationDetails?$top=999';
      while (url && rows.length < 50_000) {
        const r: Json = await get(url);
        rows.push(...((r.value as Json[]) ?? []));
        url = typeof r['@odata.nextLink'] === 'string' ? (r['@odata.nextLink'] as string) : null;
      }
      const members = rows.filter((r) => r.userType !== 'guest');
      const missing = members
        .filter((r) => r.isMfaRegistered !== true)
        .map((r) => String(r.userPrincipalName));
      return missing.length === 0
        ? pass('m365.users_mfa', { users: members.length })
        : fail('m365.users_mfa', { count: missing.length, users: missing.slice(0, 50) });
    }),
    safe('m365.global_admins', async () => {
      const r = await get(
        `https://graph.microsoft.com/v1.0/directoryRoles(roleTemplateId='${GLOBAL_ADMIN_TEMPLATE}')/members?$select=userPrincipalName`,
      );
      const n = ((r.value as Json[]) ?? []).length;
      return n >= 2 && n <= 4
        ? pass('m365.global_admins', { count: n })
        : fail('m365.global_admins', { count: n });
    }),
    safe('m365.mfa_enforced', async () => {
      const sd = await get(
        'https://graph.microsoft.com/v1.0/policies/identitySecurityDefaultsEnforcementPolicy',
      );
      if (sd.isEnabled === true) return pass('m365.mfa_enforced', { via: 'security_defaults' });
      const ca = await get('https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies');
      const mfa = ((ca.value as Json[]) ?? []).filter(
        (p) =>
          p.state === 'enabled' &&
          ((p.grantControls as Json)?.builtInControls as string[] | undefined)?.includes('mfa'),
      );
      return mfa.length > 0
        ? pass('m365.mfa_enforced', { via: 'conditional_access', policies: mfa.length })
        : fail('m365.mfa_enforced');
    }),
  ]);
  let people: DirectoryPerson[] | undefined;
  try {
    const rows: Json[] = [];
    let url: string | null =
      'https://graph.microsoft.com/v1.0/users?$select=id,givenName,surname,displayName,mail,userPrincipalName,department,jobTitle,accountEnabled,userType&$top=999';
    while (url && rows.length < 50_000) {
      const r: Json = await get(url);
      rows.push(...((r.value as Json[]) ?? []));
      url = typeof r['@odata.nextLink'] === 'string' ? (r['@odata.nextLink'] as string) : null;
    }
    people = rows
      .filter((u) => u.userType !== 'Guest')
      .map((u) => ({
        externalId: String(u.id ?? ''),
        email: String(u.mail ?? u.userPrincipalName ?? '').toLowerCase(),
        firstName: str(u.givenName) ?? str(u.displayName) ?? '',
        lastName: str(u.surname) ?? '',
        department: str(u.department),
        position: str(u.jobTitle),
        active: u.accountEnabled !== false,
      }))
      .filter((p) => p.externalId && p.firstName && EMAIL_RE.test(p.email));
  } catch {
    people = undefined; // Sin permiso de lectura del directorio: solo chequeos.
  }
  return { account, results, people };
}

// ── Azure (Resource Manager) ────────────────────────────────────────────

export async function runAzure(token: string, fetchImpl: FetchLike): Promise<ConnectorRun> {
  const get = client(token, fetchImpl);
  const subs = (
    ((await get('https://management.azure.com/subscriptions?api-version=2022-12-01'))
      .value as Json[]) ?? []
  )
    .filter((s) => s.state === 'Enabled' || s.state === undefined)
    .slice(0, 20);
  if (subs.length === 0) throw new Error('azure_no_subscriptions');
  const noDefender: string[] = [];
  const publicStorage: string[] = [];
  const oldTls: string[] = [];
  for (const s of subs) {
    const id = String(s.subscriptionId);
    const pricings =
      ((
        await get(
          `https://management.azure.com/subscriptions/${id}/providers/Microsoft.Security/pricings?api-version=2024-01-01`,
        )
      ).value as Json[]) ?? [];
    if (!pricings.some((p) => (p.properties as Json)?.pricingTier === 'Standard'))
      noDefender.push(String(s.displayName ?? id));
    const accounts =
      ((
        await get(
          `https://management.azure.com/subscriptions/${id}/providers/Microsoft.Storage/storageAccounts?api-version=2023-05-01`,
        )
      ).value as Json[]) ?? [];
    for (const a of accounts) {
      const props = (a.properties as Json) ?? {};
      if (props.allowBlobPublicAccess === true) publicStorage.push(String(a.name));
      if (props.minimumTlsVersion !== 'TLS1_2' && props.minimumTlsVersion !== 'TLS1_3')
        oldTls.push(String(a.name));
    }
  }
  return {
    account: subs.length === 1 ? String(subs[0]!.displayName) : `${subs.length} suscripciones`,
    results: [
      noDefender.length === 0
        ? pass('azure.defender', { subscriptions: subs.length })
        : fail('azure.defender', { subscriptions: noDefender }),
      publicStorage.length === 0
        ? pass('azure.storage_public')
        : fail('azure.storage_public', { accounts: publicStorage }),
      oldTls.length === 0
        ? pass('azure.storage_tls')
        : fail('azure.storage_tls', { accounts: oldTls }),
    ],
  };
}

// ── Google Cloud (Resource Manager) ─────────────────────────────────────

export async function runGcp(token: string, fetchImpl: FetchLike): Promise<ConnectorRun> {
  const get = client(token, fetchImpl);
  const projects = (
    ((
      await get(
        'https://cloudresourcemanager.googleapis.com/v1/projects?filter=lifecycleState:ACTIVE',
      )
    ).projects as Json[]) ?? []
  ).slice(0, 30);
  if (projects.length === 0) throw new Error('gcp_no_projects');
  const publicIam: string[] = [];
  const manyOwners: string[] = [];
  for (const p of projects) {
    const id = String(p.projectId);
    const policy = await get(
      `https://cloudresourcemanager.googleapis.com/v1/projects/${encodeURIComponent(id)}:getIamPolicy`,
      {
        method: 'POST',
        body: '{}',
      },
    );
    const bindings = (policy.bindings as { role: string; members?: string[] }[]) ?? [];
    if (
      bindings.some((b) =>
        (b.members ?? []).some((m) => m === 'allUsers' || m === 'allAuthenticatedUsers'),
      )
    )
      publicIam.push(id);
    const owners = bindings.filter((b) => b.role === 'roles/owner').flatMap((b) => b.members ?? []);
    if (owners.length > 3) manyOwners.push(`${id} (${owners.length})`);
  }
  return {
    account:
      projects.length === 1 ? String(projects[0]!.projectId) : `${projects.length} proyectos`,
    results: [
      publicIam.length === 0
        ? pass('gcp.no_public_iam', { projects: projects.length })
        : fail('gcp.no_public_iam', { projects: publicIam }),
      manyOwners.length === 0 ? pass('gcp.owners') : fail('gcp.owners', { projects: manyOwners }),
    ],
  };
}

// ── Slack ───────────────────────────────────────────────────────────────

export async function runSlack(token: string, fetchImpl: FetchLike): Promise<ConnectorRun> {
  const get = client(token, fetchImpl);
  const slackGet = async (url: string) => {
    const r = await get(url);
    if (r.ok === false) throw new Error(`slack_${String(r.error)}`);
    return r;
  };
  const team = await slackGet('https://slack.com/api/team.info');
  const members: Json[] = [];
  let cursor = '';
  do {
    const r = await slackGet(
      `https://slack.com/api/users.list?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
    );
    members.push(...((r.members as Json[]) ?? []));
    cursor = String((r.response_metadata as Json | undefined)?.next_cursor ?? '');
  } while (cursor && members.length < 20_000);
  const humans = members.filter(
    (m) =>
      m.deleted !== true && m.is_bot !== true && m.id !== 'USLACKBOT' && m.is_app_user !== true,
  );
  const visible2fa = humans.some((m) => typeof m.has_2fa === 'boolean');
  const without = humans.filter((m) => m.has_2fa !== true).map((m) => String(m.name));
  const admins = humans.filter((m) => m.is_admin === true || m.is_owner === true).length;
  return {
    account: String((team.team as Json | undefined)?.name ?? 'Slack'),
    results: [
      // Slack solo informa has_2fa a administradores: sin el dato, el chequeo queda en error.
      !visible2fa
        ? {
            key: 'slack.users_2fa',
            status: 'error',
            details: { error: 'Conecta con una cuenta administradora para ver 2FA' },
          }
        : without.length === 0
          ? pass('slack.users_2fa', { members: humans.length })
          : fail('slack.users_2fa', { count: without.length, users: without.slice(0, 50) }),
      admins <= 5
        ? pass('slack.admins', { count: admins })
        : fail('slack.admins', { count: admins }),
    ],
  };
}

// ── Jira (Atlassian Cloud) ───────────────────────────────────────────────

export async function runJira(
  token: string,
  fetchImpl: FetchLike,
  site?: string | null,
): Promise<ConnectorRun> {
  const get = client(token, fetchImpl);
  const resources = (await get(
    'https://api.atlassian.com/oauth/token/accessible-resources',
  )) as unknown as Json[];
  const list = Array.isArray(resources) ? resources : [];
  const res = list.find((r) => r.id === site) ?? list[0];
  if (!res) throw new Error('jira_no_sites');
  const base = `https://api.atlassian.com/ex/jira/${String(res.id)}/rest/api/3`;
  const results = await Promise.all([
    safe('jira.no_anonymous_browse', async () => {
      const r = await get(`${base}/permissionscheme?expand=permissions`);
      const open = ((r.permissionSchemes as Json[]) ?? [])
        .filter((s) =>
          ((s.permissions as Json[]) ?? []).some(
            (p) =>
              p.permission === 'BROWSE_PROJECTS' &&
              (p.holder as Json | undefined)?.type === 'anyone',
          ),
        )
        .map((s) => String(s.name));
      return open.length === 0
        ? pass('jira.no_anonymous_browse')
        : fail('jira.no_anonymous_browse', { schemes: open });
    }),
    safe('jira.admins', async () => {
      // Grupos de administración por convención de Atlassian (site-admins, jira-admins…).
      const groups = ((await get(`${base}/group/bulk?maxResults=200`)).values as Json[]) ?? [];
      const adminGroups = groups.filter((g) =>
        /(^|-)(site-)?admins?(-|$)|administrators/i.test(String(g.name)),
      );
      const users = new Set<string>();
      for (const g of adminGroups.slice(0, 10)) {
        const m = await get(
          `${base}/group/member?groupId=${encodeURIComponent(String(g.groupId))}&includeInactiveUsers=false&maxResults=200`,
        );
        for (const u of (m.values as Json[]) ?? []) users.add(String(u.accountId));
      }
      return users.size <= 5
        ? pass('jira.admins', { count: users.size })
        : fail('jira.admins', { count: users.size, groups: adminGroups.map((g) => g.name) });
    }),
  ]);
  return { account: String(res.name ?? res.url ?? 'Jira'), results };
}

// ── GitHub (token OAuth del usuario) ─────────────────────────────────────

export async function runGithubOAuth(
  token: string,
  fetchImpl: FetchLike,
  org?: string | null,
): Promise<ConnectorRun> {
  const get = client(token, fetchImpl, {
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'Panoptes',
  });
  let login = org ?? null;
  if (!login) {
    const orgs = (await get('https://api.github.com/user/orgs?per_page=100')) as unknown as Json[];
    if (!Array.isArray(orgs) || orgs.length === 0)
      throw new Error('github_no_orgs: el usuario no pertenece a ninguna organización');
    login = String(orgs[0]!.login);
  }
  const results = await runGithubChecks({ org: login, token }, fetchImpl as never);
  return { account: login, results };
}

export type OAuthRunner = (
  token: string,
  fetchImpl: FetchLike,
  config: Json,
) => Promise<ConnectorRun>;

export const OAUTH_RUNNERS: Record<OAuthProvider, OAuthRunner> = {
  github: (t, f, c) => runGithubOAuth(t, f, (c.org as string) ?? null),
  google_workspace: (t, f) => runGoogleWorkspace(t, f),
  gcp: (t, f) => runGcp(t, f),
  microsoft_365: (t, f) => runMicrosoft365(t, f),
  azure: (t, f) => runAzure(t, f),
  slack: (t, f) => runSlack(t, f),
  jira: (t, f, c) => runJira(t, f, (c.site as string) ?? null),
};
