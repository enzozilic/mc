/**
 * Conexión de integraciones por inicio de sesión (OAuth 2.0, D-39).
 *
 * - Cada proveedor necesita una app registrada por el dueño del producto; sus
 *   credenciales van en variables de entorno (OAUTH_<APP>_CLIENT_ID / _SECRET).
 * - Flujo authorization code con PKCE (S256) donde el proveedor lo admite.
 * - El `state` va firmado con HMAC (AUTH_SECRET), con vencimiento, y se valida
 *   además contra una cookie httpOnly (doble verificación, anti-CSRF).
 * - Los tokens se guardan cifrados (AES-256-GCM) y se renuevan con el refresh token.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export type OAuthProvider =
  'github' | 'google_workspace' | 'gcp' | 'microsoft_365' | 'azure' | 'slack' | 'jira';

interface ProviderConfig {
  /** Prefijo de variables de entorno de la app (varios proveedores comparten app). */
  app: 'GITHUB' | 'GOOGLE' | 'MICROSOFT' | 'SLACK' | 'ATLASSIAN';
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  /** Slack pide permisos de usuario con `user_scope` en vez de `scope`. */
  scopeParam?: 'scope' | 'user_scope';
  pkce: boolean;
  /** El endpoint de token espera JSON (Atlassian) en vez de formulario. */
  jsonTokenRequest?: boolean;
  extraAuthorizeParams?: Record<string, string>;
  /** Consola donde se registra la app (para la guía de configuración). */
  console: string;
}

const MS = 'https://login.microsoftonline.com/organizations/oauth2/v2.0';

export const OAUTH_PROVIDERS: Record<OAuthProvider, ProviderConfig> = {
  github: {
    app: 'GITHUB',
    authorizeUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    scopes: ['read:org', 'repo'],
    pkce: true,
    console: 'https://github.com/settings/developers',
  },
  google_workspace: {
    app: 'GOOGLE',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: ['https://www.googleapis.com/auth/admin.directory.user.readonly'],
    pkce: true,
    extraAuthorizeParams: { access_type: 'offline', prompt: 'consent' },
    console: 'https://console.cloud.google.com/apis/credentials',
  },
  gcp: {
    app: 'GOOGLE',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scopes: ['https://www.googleapis.com/auth/cloud-platform.read-only'],
    pkce: true,
    extraAuthorizeParams: { access_type: 'offline', prompt: 'consent' },
    console: 'https://console.cloud.google.com/apis/credentials',
  },
  microsoft_365: {
    app: 'MICROSOFT',
    authorizeUrl: `${MS}/authorize`,
    tokenUrl: `${MS}/token`,
    scopes: [
      'offline_access',
      'https://graph.microsoft.com/User.Read.All',
      'https://graph.microsoft.com/AuditLog.Read.All',
      'https://graph.microsoft.com/RoleManagement.Read.Directory',
      'https://graph.microsoft.com/Policy.Read.All',
    ],
    pkce: true,
    console: 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade',
  },
  azure: {
    app: 'MICROSOFT',
    authorizeUrl: `${MS}/authorize`,
    tokenUrl: `${MS}/token`,
    scopes: ['offline_access', 'https://management.azure.com/user_impersonation'],
    pkce: true,
    console: 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade',
  },
  slack: {
    app: 'SLACK',
    authorizeUrl: 'https://slack.com/oauth/v2/authorize',
    tokenUrl: 'https://slack.com/api/oauth.v2.access',
    scopes: ['users:read', 'team:read'],
    scopeParam: 'user_scope',
    pkce: false,
    console: 'https://api.slack.com/apps',
  },
  jira: {
    app: 'ATLASSIAN',
    authorizeUrl: 'https://auth.atlassian.com/authorize',
    tokenUrl: 'https://auth.atlassian.com/oauth/token',
    scopes: ['read:jira-user', 'manage:jira-configuration', 'offline_access'],
    pkce: false,
    jsonTokenRequest: true,
    extraAuthorizeParams: { audience: 'api.atlassian.com', prompt: 'consent' },
    console: 'https://developer.atlassian.com/console/myapps/',
  },
};

export function isOAuthProvider(p: string): p is OAuthProvider {
  return p in OAUTH_PROVIDERS;
}

export function oauthClient(provider: OAuthProvider, env: NodeJS.ProcessEnv = process.env) {
  const app = OAUTH_PROVIDERS[provider].app;
  const clientId = env[`OAUTH_${app}_CLIENT_ID`];
  const clientSecret = env[`OAUTH_${app}_CLIENT_SECRET`];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function oauthConfigured(provider: OAuthProvider, env: NodeJS.ProcessEnv = process.env) {
  return oauthClient(provider, env) !== null;
}

export function redirectUri(appUrl: string, provider: OAuthProvider) {
  return `${appUrl.replace(/\/$/, '')}/api/v1/integrations/${provider}/oauth/callback`;
}

// ── PKCE y state ─────────────────────────────────────────────────────────

const b64url = (b: Buffer) => b.toString('base64url');

export function createPkce() {
  const verifier = b64url(randomBytes(32));
  return { verifier, challenge: b64url(createHash('sha256').update(verifier).digest()) };
}

export interface OAuthState {
  provider: OAuthProvider;
  organizationId: string;
  userId: string;
  verifier: string;
  nonce: string;
  exp: number;
}

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error('AUTH_SECRET requerido');
  return s;
}

/** `payload.firma`, válido 10 minutos. */
export function signState(state: Omit<OAuthState, 'exp' | 'nonce'>, now = Date.now()): string {
  const full: OAuthState = { ...state, nonce: b64url(randomBytes(12)), exp: now + 10 * 60_000 };
  const payload = b64url(Buffer.from(JSON.stringify(full)));
  return `${payload}.${b64url(createHmac('sha256', secret()).update(payload).digest())}`;
}

export function verifyState(token: string, now = Date.now()): OAuthState | null {
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = createHmac('sha256', secret()).update(payload).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as OAuthState;
    if (typeof s.exp !== 'number' || s.exp < now || !isOAuthProvider(s.provider)) return null;
    return s;
  } catch {
    return null;
  }
}

export function authorizeUrl(
  provider: OAuthProvider,
  opts: { state: string; challenge: string; redirectUri: string },
) {
  const cfg = OAUTH_PROVIDERS[provider];
  const client = oauthClient(provider);
  if (!client) throw new Error('oauth_not_configured');
  const q = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: opts.redirectUri,
    response_type: 'code',
    state: opts.state,
    [cfg.scopeParam ?? 'scope']: cfg.scopes.join(cfg.scopeParam === 'user_scope' ? ',' : ' '),
    ...(cfg.pkce ? { code_challenge: opts.challenge, code_challenge_method: 'S256' } : {}),
    ...cfg.extraAuthorizeParams,
  });
  return `${cfg.authorizeUrl}?${q.toString()}`;
}

// ── Tokens ───────────────────────────────────────────────────────────────

export interface OAuthTokens {
  accessToken: string;
  refreshToken: string | null;
  /** epoch ms; null = no vence (GitHub OAuth App). */
  expiresAt: number | null;
  scope: string | null;
}

export type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

function normalize(
  provider: OAuthProvider,
  raw: Record<string, unknown>,
  now: number,
): OAuthTokens {
  // Slack con user_scope devuelve el token de usuario en `authed_user`.
  const src =
    provider === 'slack' && raw.authed_user ? (raw.authed_user as Record<string, unknown>) : raw;
  const accessToken = src.access_token;
  if (typeof accessToken !== 'string' || !accessToken) {
    throw new Error(
      `oauth_token_error: ${String(raw.error_description ?? raw.error ?? 'sin access_token')}`.slice(
        0,
        200,
      ),
    );
  }
  const expiresIn = Number(src.expires_in);
  return {
    accessToken,
    refreshToken: typeof src.refresh_token === 'string' ? src.refresh_token : null,
    expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? now + expiresIn * 1000 : null,
    scope: typeof src.scope === 'string' ? src.scope : null,
  };
}

async function tokenRequest(
  provider: OAuthProvider,
  params: Record<string, string>,
  fetchImpl: FetchLike,
  now: number,
) {
  const cfg = OAUTH_PROVIDERS[provider];
  const client = oauthClient(provider);
  if (!client) throw new Error('oauth_not_configured');
  const body = { client_id: client.clientId, client_secret: client.clientSecret, ...params };
  const res = await fetchImpl(cfg.tokenUrl, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': cfg.jsonTokenRequest
        ? 'application/json'
        : 'application/x-www-form-urlencoded',
    },
    body: cfg.jsonTokenRequest ? JSON.stringify(body) : new URLSearchParams(body).toString(),
  });
  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || raw.ok === false) {
    throw new Error(
      `oauth_token_error: ${String(raw.error_description ?? raw.error ?? res.status)}`.slice(
        0,
        200,
      ),
    );
  }
  return normalize(provider, raw, now);
}

export function exchangeCode(
  provider: OAuthProvider,
  code: string,
  opts: { verifier: string; redirectUri: string },
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  now = Date.now(),
) {
  return tokenRequest(
    provider,
    {
      grant_type: 'authorization_code',
      code,
      redirect_uri: opts.redirectUri,
      ...(OAUTH_PROVIDERS[provider].pkce ? { code_verifier: opts.verifier } : {}),
    },
    fetchImpl,
    now,
  );
}

/**
 * Token vigente: si vence en menos de 2 minutos y hay refresh token, lo renueva.
 * `onRefresh` permite guardar los tokens nuevos (los refresh tokens pueden rotar).
 */
export async function freshAccessToken(
  provider: OAuthProvider,
  tokens: OAuthTokens,
  onRefresh: (t: OAuthTokens) => Promise<void>,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  now = Date.now(),
): Promise<string> {
  if (!tokens.expiresAt || tokens.expiresAt - now > 120_000) return tokens.accessToken;
  if (!tokens.refreshToken)
    throw new Error('oauth_token_expired: vuelve a conectar la integración');
  const next = await tokenRequest(
    provider,
    { grant_type: 'refresh_token', refresh_token: tokens.refreshToken },
    fetchImpl,
    now,
  );
  const merged = { ...next, refreshToken: next.refreshToken ?? tokens.refreshToken };
  await onRefresh(merged);
  return merged.accessToken;
}
