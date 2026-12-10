/** Chequeos de dispositivos, agregación para cumplimiento y cifrado de credenciales. */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { CheckOutcomeResult, Outcome } from './domains';

// ── Dispositivos ─────────────────────────────────────────────────────────

export interface DeviceState {
  diskEncrypted: boolean | null;
  antivirus: boolean | null;
  upToDate: boolean | null;
  screenLock: boolean | null;
  lastSeenAt: Date | null;
}

/** Un equipo sin reportar en 30 días deja sus chequeos en error (dato vencido). */
export const DEVICE_STALE_DAYS = 30;

export function evaluateDevice(d: DeviceState, now = new Date()): CheckOutcomeResult[] {
  const stale =
    !d.lastSeenAt || now.getTime() - d.lastSeenAt.getTime() > DEVICE_STALE_DAYS * 86_400_000;
  const one = (key: string, v: boolean | null): CheckOutcomeResult =>
    stale
      ? { key, status: 'error', details: { error: 'stale_report' } }
      : v === null
        ? { key, status: 'error', details: { error: 'not_reported' } }
        : { key, status: v ? 'pass' : 'fail', details: {} };
  return [
    one('device.disk_encryption', d.diskEncrypted),
    one('device.antivirus', d.antivirus),
    one('device.up_to_date', d.upToDate),
    one('device.screen_lock', d.screenLock),
  ];
}

// ── Agregación ───────────────────────────────────────────────────────────

/**
 * Estado de un chequeo para toda la organización: falla si falla algún objetivo
 * (dominio, equipo, repositorio); pasa si todos pasan; error si solo hay errores.
 */
export function aggregateCheck(statuses: readonly Outcome[]): Outcome | undefined {
  if (statuses.length === 0) return undefined;
  if (statuses.includes('fail')) return 'fail';
  if (statuses.every((s) => s === 'pass')) return 'pass';
  return statuses.includes('pass') ? 'fail' : 'error';
}

// ── Credenciales cifradas (AES-256-GCM) ─────────────────────────────────

function key(): Buffer {
  const raw = process.env.ENCRYPTION_KEY ?? '';
  const k = Buffer.from(raw, 'base64');
  if (k.length !== 32) {
    throw new Error('ENCRYPTION_KEY debe ser 32 bytes en base64 (openssl rand -base64 32)');
  }
  return k;
}

/** Formato: versión(1) | iv(12) | tag(16) | datos. */
export function encryptJson(value: unknown): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), data]);
}

export function decryptJson<T>(blob: Uint8Array): T {
  const b = Buffer.from(blob);
  if (b[0] !== 1) throw new Error('Formato de credenciales desconocido');
  const decipher = createDecipheriv('aes-256-gcm', key(), b.subarray(1, 13));
  decipher.setAuthTag(b.subarray(13, 29));
  return JSON.parse(
    Buffer.concat([decipher.update(b.subarray(29)), decipher.final()]).toString('utf8'),
  ) as T;
}

// ── GitHub ───────────────────────────────────────────────────────────────

export interface GithubCredentials {
  org: string;
  token: string;
}

type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export const GITHUB_MAX_OWNERS = 3;

/**
 * Chequeos de GitHub con un token de solo lectura (read:org y repo:status o un
 * fine-grained token con Administration: read). Lanza si las credenciales no sirven.
 */
export async function runGithubChecks(
  creds: GithubCredentials,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<CheckOutcomeResult[]> {
  if (!/^[A-Za-z0-9-]{1,39}$/.test(creds.org)) throw new Error('invalid_org');
  const api = async (path: string) => {
    const res = await fetchImpl(`https://api.github.com${path}`, {
      headers: {
        Authorization: `Bearer ${creds.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'Panoptes',
      },
    });
    if (res.status === 401) throw new Error('github_unauthorized');
    return { status: res.status, ok: res.ok, body: res.ok ? await res.json() : null };
  };
  const out: CheckOutcomeResult[] = [];
  const org = await api(`/orgs/${creds.org}`);
  // 404 aquí = organización inexistente o sin acceso; en /protection significa "sin protección".
  if (org.status === 404) throw new Error('github_org_not_found');
  if (!org.ok) throw new Error(`github_${org.status}`);
  const orgBody = org.body as { two_factor_requirement_enabled?: boolean | null };
  out.push(
    orgBody.two_factor_requirement_enabled == null
      ? { key: 'github.org_2fa_required', status: 'error', details: { error: 'needs_admin_scope' } }
      : {
          key: 'github.org_2fa_required',
          status: orgBody.two_factor_requirement_enabled ? 'pass' : 'fail',
          details: {},
        },
  );
  const admins = await api(`/orgs/${creds.org}/members?role=admin&per_page=100`);
  if (admins.ok) {
    const n = (admins.body as unknown[]).length;
    out.push({
      key: 'github.admin_count',
      status: n <= GITHUB_MAX_OWNERS ? 'pass' : 'fail',
      details: { owners: n, max: GITHUB_MAX_OWNERS },
    });
  } else
    out.push({
      key: 'github.admin_count',
      status: 'error',
      details: { error: `http_${admins.status}` },
    });

  const repos = await api(`/orgs/${creds.org}/repos?type=all&per_page=100&sort=pushed`);
  if (!repos.ok) {
    out.push({
      key: 'github.branch_protection',
      status: 'error',
      details: { error: `http_${repos.status}` },
    });
    return out;
  }
  const active = (repos.body as { name: string; archived: boolean; default_branch: string }[])
    .filter((r) => !r.archived)
    .slice(0, 30);
  const unprotected: string[] = [];
  let errors = 0;
  for (const r of active) {
    const p = await api(
      `/repos/${creds.org}/${encodeURIComponent(r.name)}/branches/${encodeURIComponent(r.default_branch)}/protection`,
    );
    if (p.status === 404) unprotected.push(r.name);
    else if (!p.ok) errors += 1;
  }
  out.push({
    key: 'github.branch_protection',
    status:
      active.length === 0
        ? 'pass'
        : unprotected.length > 0
          ? 'fail'
          : errors > 0
            ? 'error'
            : 'pass',
    details: { checked: active.length, unprotected: unprotected.slice(0, 20) },
  });
  return out;
}
