/**
 * Conector de Bitdefender GravityZone (Public API, JSON-RPC 2.0).
 *
 * Documentación: https://www.bitdefender.com/business/support/en/77212-125277-public-api.html
 * - URL: https://<host>/api/v1.0/jsonrpc/network/computers
 * - Autenticación: HTTP Basic con la API key como usuario y contraseña vacía.
 * - Límite: ~10 solicitudes por segundo por API key (HTTP 429 con Retry-After).
 * Métodos usados: getEndpointsList (isManaged, page, perPage ≤ 100) y
 * getManagedEndpointDetails (endpointId).
 */
import { isPublicIp, normalizeHostname } from './domains';

export interface GravityZoneCredentials {
  /** Host de la consola (p. ej. cloud.gravityzone.bitdefender.com). */
  host: string;
  apiKey: string;
}

/** Ejecuta un método JSON-RPC y devuelve `result` (o lanza con el error). */
export type GravityZoneRpc = (method: string, params: Record<string, unknown>) => Promise<unknown>;

interface EndpointListItem {
  id: string;
  name: string;
  isManaged?: boolean;
}

interface EndpointDetails {
  id: string;
  name: string;
  operatingSystem?: string;
  lastSeen?: string;
  agent?: { productOutdated?: boolean; signatureOutdated?: boolean };
  malwareStatus?: { detection?: boolean; infected?: boolean };
  modules?: { antimalware?: boolean; encryption?: boolean };
}

export interface GravityZoneDevice {
  hostname: string;
  os: string | null;
  diskEncrypted: boolean | null;
  antivirus: boolean | null;
  upToDate: boolean | null;
  screenLock: null;
  lastSeenAt: Date | null;
}

/** Normaliza el host de la consola: solo nombre público, sin esquema, ruta ni puerto. */
export function gravityZoneHost(input: string): string | null {
  return normalizeHostname(input);
}

/**
 * Mapeo de un endpoint a los chequeos de dispositivos (D-31):
 * - antimalware: módulo activo y el equipo no está infectado;
 * - actualizado: ni el producto ni las firmas están desactualizados;
 * - cifrado: solo «sí» si el módulo de cifrado de GravityZone está activo; si está
 *   apagado queda sin dato (no administra el cifrado: podría haber FileVault/BitLocker);
 * - bloqueo de pantalla: GravityZone no lo informa → sin dato.
 */
export function mapGravityZoneEndpoint(d: EndpointDetails): GravityZoneDevice {
  const bool = (v: unknown) => (typeof v === 'boolean' ? v : null);
  const am = bool(d.modules?.antimalware);
  const infected = bool(d.malwareStatus?.infected);
  const prod = bool(d.agent?.productOutdated);
  const sig = bool(d.agent?.signatureOutdated);
  const lastSeen = d.lastSeen
    ? new Date(d.lastSeen.endsWith('Z') ? d.lastSeen : `${d.lastSeen}Z`)
    : null;
  return {
    hostname: d.name.slice(0, 253),
    os: d.operatingSystem?.slice(0, 120) ?? null,
    // Módulo apagado = GravityZone no administra el cifrado (no implica disco sin cifrar).
    diskEncrypted: d.modules?.encryption === true ? true : null,
    antivirus: am === null ? null : am && infected !== true,
    upToDate: prod === null && sig === null ? null : !(prod === true || sig === true),
    screenLock: null,
    lastSeenAt: lastSeen && !Number.isNaN(lastSeen.getTime()) ? lastSeen : null,
  };
}

export const GRAVITYZONE_MAX_ENDPOINTS = 1000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lista los endpoints administrados y trae su detalle respetando el límite de la API. */
export async function fetchGravityZoneDevices(
  rpc: GravityZoneRpc,
  opts: { delayMs?: number; max?: number } = {},
): Promise<GravityZoneDevice[]> {
  const delay = opts.delayMs ?? 120;
  const max = opts.max ?? GRAVITYZONE_MAX_ENDPOINTS;
  const items: EndpointListItem[] = [];
  for (let page = 1; items.length < max; page++) {
    const res = (await rpc('getEndpointsList', { isManaged: true, page, perPage: 100 })) as {
      items?: EndpointListItem[];
      pagesCount?: number;
    };
    items.push(...(res.items ?? []));
    if (!res.pagesCount || page >= res.pagesCount) break;
    await sleep(delay);
  }
  const out: GravityZoneDevice[] = [];
  for (const it of items.slice(0, max)) {
    await sleep(delay);
    const d = (await rpc('getManagedEndpointDetails', { endpointId: it.id })) as EndpointDetails;
    if (d?.name) out.push(mapGravityZoneEndpoint(d));
  }
  return out;
}

/**
 * Cliente real: valida que el host resuelva solo a IPs públicas y fija la conexión
 * a esa IP (TLS verificado contra el hostname). Reintenta una vez ante HTTP 429.
 */
export async function nodeGravityZoneRpc(
  creds: GravityZoneCredentials,
  timeoutMs = 15_000,
): Promise<GravityZoneRpc> {
  const host = gravityZoneHost(creds.host);
  if (!host) throw new Error('gravityzone_invalid_host');
  const dns = await import('node:dns/promises');
  const https = await import('node:https');
  const ips = (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (ips.length === 0 || !ips.every(isPublicIp)) throw new Error('gravityzone_non_public_host');
  const address = ips[0]!;
  const auth = Buffer.from(`${creds.apiKey}:`).toString('base64');
  let id = 0;

  // La documentación muestra `/network/computers` y, en versiones anteriores, `/network`.
  const paths = ['/api/v1.0/jsonrpc/network/computers', '/api/v1.0/jsonrpc/network'];
  let pathIndex = 0;

  const call = (body: string) =>
    new Promise<{ status: number; retryAfter: number; text: string }>((resolve, reject) => {
      const req = https.request(
        {
          host: address,
          servername: host,
          port: 443,
          method: 'POST',
          path: paths[pathIndex],
          headers: {
            Host: host,
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
          },
          timeout: timeoutMs,
        },
        (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (c: string) => {
            text += c;
            if (text.length > 5_000_000) req.destroy(new Error('gravityzone_response_too_large'));
          });
          res.on('end', () =>
            resolve({
              status: res.statusCode ?? 0,
              retryAfter: Number(res.headers['retry-after'] ?? 1),
              text,
            }),
          );
        },
      );
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', reject);
      req.end(body);
    });

  return async (method, params) => {
    const body = JSON.stringify({ jsonrpc: '2.0', method, params, id: String(++id) });
    let res = await call(body);
    if (res.status === 429) {
      await sleep(Math.min(Math.max(res.retryAfter, 1), 10) * 1000);
      res = await call(body);
    }
    if (res.status === 404 && pathIndex === 0) {
      pathIndex = 1;
      res = await call(body);
    }
    if (res.status === 401) throw new Error('gravityzone_unauthorized');
    if (res.status === 403) throw new Error('gravityzone_http_403');
    if (res.status !== 200) throw new Error(`gravityzone_http_${res.status}`);
    const json = JSON.parse(res.text) as {
      result?: unknown;
      error?: { code?: number; message?: string };
    };
    if (json.error)
      throw new Error(
        `gravityzone_rpc: ${String(json.error.message ?? json.error.code).slice(0, 120)}`,
      );
    return json.result;
  };
}
