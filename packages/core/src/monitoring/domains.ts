/**
 * Escaneo de dominios: recolección (DNS, TLS, HTTP) con dependencias inyectables
 * y evaluación pura de las observaciones.
 *
 * Seguridad (SSRF): el dominio lo escribe el cliente y el servidor se conecta a él.
 * Solo se aceptan nombres DNS públicos; se resuelven y se rechaza cualquier IP
 * privada, local, de enlace local o reservada. Las conexiones TLS/HTTP se fijan a
 * la IP ya validada (sin segunda resolución: evita DNS rebinding).
 */
import { isIP } from 'node:net';

export type Outcome = 'pass' | 'fail' | 'error';

export interface CheckOutcomeResult {
  key: string;
  status: Outcome;
  details: Record<string, unknown>;
}

// ── Validación del nombre ────────────────────────────────────────────────

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** Normaliza y valida un hostname público (sin esquema, puerto ni IP literal). */
export function normalizeHostname(input: string): string | null {
  let h = input.trim().toLowerCase();
  h = h
    .replace(/^https?:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '');
  if (!h || h.length > 253 || h.includes(':') || isIP(h)) return null;
  const labels = h.split('.');
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return null;
  const tld = labels[labels.length - 1]!;
  if (/^\d+$/.test(tld)) return null;
  if (
    [
      'localhost',
      'local',
      'internal',
      'lan',
      'home',
      'corp',
      'test',
      'invalid',
      'example',
    ].includes(tld)
  ) {
    return null;
  }
  return h;
}

// ── IPs públicas ─────────────────────────────────────────────────────────

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((n, o) => (n << 8) + Number(o), 0) >>> 0;
}

const V4_BLOCKED: [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

/** true si la IP es enrutable en Internet (no privada, local ni reservada). */
export function isPublicIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const n = ipv4ToInt(ip);
    return !V4_BLOCKED.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (ipv4ToInt(base) & mask);
    });
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
    if (mapped) return isPublicIp(mapped[1]!);
    if (x === '::' || x === '::1') return false;
    if (/^f[cd]/.test(x)) return false; // fc00::/7 ULA
    if (/^fe[89ab]/.test(x)) return false; // fe80::/10 enlace local
    if (/^ff/.test(x)) return false; // multicast
    if (x.startsWith('2001:db8') || x.startsWith('64:ff9b')) return false; // documentación / NAT64
    return true;
  }
  return false;
}

// ── Observaciones y evaluación pura ─────────────────────────────────────

export interface DomainObservation {
  hostname: string;
  /** IP pública usada; null si no resolvió o no era pública. */
  address: string | null;
  resolveError?: string;
  tls?: {
    authorized: boolean;
    authorizationError?: string;
    validTo?: string;
    issuer?: string;
    error?: string;
  };
  http?: { status: number; headers: Record<string, string>; error?: string };
  txt: { root?: string[]; dmarc?: string[]; dkimSelector?: string | null; error?: string };
}

const DAY = 86_400_000;

function header(h: Record<string, string> | undefined, name: string) {
  return h?.[name.toLowerCase()];
}

/** Evalúa todos los chequeos de dominio a partir de una observación. */
export function evaluateDomain(o: DomainObservation, now = new Date()): CheckOutcomeResult[] {
  const out: CheckOutcomeResult[] = [];
  const add = (key: string, status: Outcome, details: Record<string, unknown> = {}) =>
    out.push({ key, status, details });
  const unreachable = o.address === null;
  const why = o.resolveError ?? 'unreachable';

  // TLS
  if (unreachable || !o.tls || o.tls.error) {
    const d = { error: o.tls?.error ?? why };
    add('domain.tls_valid', 'error', d);
    add('domain.tls_expiry', 'error', d);
  } else {
    add('domain.tls_valid', o.tls.authorized ? 'pass' : 'fail', {
      issuer: o.tls.issuer,
      ...(o.tls.authorized ? {} : { reason: o.tls.authorizationError }),
    });
    const validTo = o.tls.validTo ? new Date(o.tls.validTo) : null;
    if (!validTo || Number.isNaN(validTo.getTime()))
      add('domain.tls_expiry', 'error', { error: 'no_expiry' });
    else {
      const days = Math.floor((validTo.getTime() - now.getTime()) / DAY);
      add('domain.tls_expiry', days > 30 ? 'pass' : 'fail', {
        validTo: validTo.toISOString(),
        daysLeft: days,
      });
    }
  }

  // Cabeceras HTTP
  const httpKeys = [
    'domain.hsts',
    'domain.x_content_type_options',
    'domain.csp',
    'domain.x_frame_options',
  ];
  if (unreachable || !o.http || o.http.error) {
    for (const k of httpKeys) add(k, 'error', { error: o.http?.error ?? why });
  } else {
    const h = o.http.headers;
    const hsts = header(h, 'strict-transport-security');
    const maxAge = Number(/max-age=(\d+)/i.exec(hsts ?? '')?.[1] ?? 0);
    add('domain.hsts', maxAge >= 180 * 24 * 3600 ? 'pass' : 'fail', { value: hsts ?? null });
    const xcto = header(h, 'x-content-type-options');
    add('domain.x_content_type_options', xcto?.toLowerCase() === 'nosniff' ? 'pass' : 'fail', {
      value: xcto ?? null,
    });
    const csp = header(h, 'content-security-policy');
    add('domain.csp', csp ? 'pass' : 'fail', { present: Boolean(csp) });
    const xfo = header(h, 'x-frame-options')?.toUpperCase();
    const frameAncestors = /frame-ancestors\s+[^;]+/i.test(csp ?? '');
    add(
      'domain.x_frame_options',
      xfo === 'DENY' || xfo === 'SAMEORIGIN' || frameAncestors ? 'pass' : 'fail',
      {
        value: xfo ?? null,
        frameAncestors,
      },
    );
  }

  // Correo (DNS TXT): no requiere que el sitio web responda.
  if (o.txt.error && !o.txt.root && !o.txt.dmarc) {
    for (const k of ['domain.spf', 'domain.dmarc', 'domain.dkim'])
      add(k, 'error', { error: o.txt.error });
  } else {
    const spf = (o.txt.root ?? []).filter((r) => /^v=spf1\b/i.test(r));
    const spfOk = spf.length === 1 && /[-~]all\b/i.test(spf[0]!);
    add('domain.spf', spfOk ? 'pass' : 'fail', {
      records: spf,
      ...(spf.length > 1 ? { reason: 'multiple_spf' } : {}),
    });
    const dmarc = (o.txt.dmarc ?? []).find((r) => /^v=DMARC1\b/i.test(r));
    const policy = /\bp=(\w+)/i.exec(dmarc ?? '')?.[1]?.toLowerCase() ?? null;
    add('domain.dmarc', policy === 'quarantine' || policy === 'reject' ? 'pass' : 'fail', {
      policy,
    });
    add('domain.dkim', o.txt.dkimSelector ? 'pass' : 'fail', {
      selector: o.txt.dkimSelector ?? null,
    });
  }
  return out;
}

// ── Recolección (red) con dependencias inyectables ──────────────────────

export interface ScanDeps {
  resolveIps(hostname: string): Promise<string[]>;
  resolveTxt(name: string): Promise<string[]>;
  tlsProbe(address: string, servername: string): Promise<NonNullable<DomainObservation['tls']>>;
  httpHead(address: string, hostname: string): Promise<NonNullable<DomainObservation['http']>>;
}

export const DKIM_SELECTORS = [
  'default',
  'google',
  'selector1',
  'selector2',
  'k1',
  'mail',
  'dkim',
  's1',
  's2',
  'mandrill',
  'smtp',
];

export async function observeDomain(hostname: string, deps: ScanDeps): Promise<DomainObservation> {
  const obs: DomainObservation = { hostname, address: null, txt: {} };
  try {
    const ips = await deps.resolveIps(hostname);
    if (ips.length === 0) obs.resolveError = 'no_address';
    else if (!ips.every(isPublicIp)) obs.resolveError = 'non_public_address';
    else obs.address = ips[0]!;
  } catch (e) {
    obs.resolveError = `dns: ${(e as Error).message}`.slice(0, 200);
  }
  const txt = async (name: string) => deps.resolveTxt(name).catch(() => [] as string[]);
  try {
    const [root, dmarc] = await Promise.all([deps.resolveTxt(hostname), txt(`_dmarc.${hostname}`)]);
    obs.txt.root = root;
    obs.txt.dmarc = dmarc;
  } catch (e) {
    obs.txt.error = `dns: ${(e as Error).message}`.slice(0, 200);
    obs.txt.dmarc = await txt(`_dmarc.${hostname}`);
  }
  for (const sel of DKIM_SELECTORS) {
    const rec = await txt(`${sel}._domainkey.${hostname}`);
    if (rec.some((r) => /\bp=[A-Za-z0-9+/=]{20,}/.test(r))) {
      obs.txt.dkimSelector = sel;
      break;
    }
  }
  obs.txt.dkimSelector ??= null;
  if (obs.address) {
    const [tls, http] = await Promise.allSettled([
      deps.tlsProbe(obs.address, hostname),
      deps.httpHead(obs.address, hostname),
    ]);
    obs.tls =
      tls.status === 'fulfilled'
        ? tls.value
        : { authorized: false, error: String(tls.reason?.message ?? tls.reason).slice(0, 200) };
    obs.http =
      http.status === 'fulfilled'
        ? http.value
        : {
            status: 0,
            headers: {},
            error: String(http.reason?.message ?? http.reason).slice(0, 200),
          };
  }
  return obs;
}

/** Dependencias reales (Node): DNS público, TLS y HTTPS fijados a la IP validada. */
export async function nodeScanDeps(timeoutMs = 8000): Promise<ScanDeps> {
  const dns = await import('node:dns/promises');
  const tls = await import('node:tls');
  const https = await import('node:https');
  return {
    async resolveIps(hostname) {
      const [v4, v6] = await Promise.allSettled([dns.resolve4(hostname), dns.resolve6(hostname)]);
      const ips = [
        ...(v4.status === 'fulfilled' ? v4.value : []),
        ...(v6.status === 'fulfilled' ? v6.value : []),
      ];
      if (ips.length === 0 && v4.status === 'rejected') throw v4.reason as Error;
      return ips;
    },
    async resolveTxt(name) {
      return (await dns.resolveTxt(name)).map((chunks) => chunks.join(''));
    },
    tlsProbe(address, servername) {
      return new Promise((resolve, reject) => {
        const socket = tls.connect(
          { host: address, port: 443, servername, rejectUnauthorized: false, timeout: timeoutMs },
          () => {
            const cert = socket.getPeerCertificate();
            resolve({
              authorized: socket.authorized,
              authorizationError: socket.authorizationError
                ? String(socket.authorizationError)
                : undefined,
              validTo: cert?.valid_to,
              issuer: typeof cert?.issuer?.O === 'string' ? cert.issuer.O : undefined,
            });
            socket.end();
          },
        );
        socket.on('timeout', () => socket.destroy(new Error('timeout')));
        socket.on('error', reject);
      });
    },
    httpHead(address, hostname) {
      return new Promise((resolve, reject) => {
        const req = https.request(
          {
            host: address,
            servername: hostname,
            port: 443,
            method: 'GET',
            path: '/',
            headers: { Host: hostname, 'User-Agent': 'PanoptesScanner/1.0' },
            rejectUnauthorized: false, // la validez del certificado la mide tlsProbe
            timeout: timeoutMs,
          },
          (res) => {
            const headers: Record<string, string> = {};
            for (const [k, v] of Object.entries(res.headers)) {
              if (v !== undefined)
                headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
            }
            res.destroy(); // no se lee el cuerpo
            resolve({ status: res.statusCode ?? 0, headers });
          },
        );
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', reject);
        req.end();
      });
    },
  };
}
