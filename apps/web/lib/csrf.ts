/**
 * Defensa CSRF para la API con cookie de sesión (además de SameSite=Lax):
 * en métodos que cambian estado, el navegador debe declarar el mismo origen.
 * Los navegadores modernos siempre envían `Origin` en POST/PATCH/DELETE y
 * `Sec-Fetch-Site`; si faltan ambos no es un navegador (no hay CSRF posible).
 */
export function isCrossSiteRequest(req: Request, appUrl: string): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return false;
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return true;
  const origin = req.headers.get('origin');
  if (!origin) return false;
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(appUrl).origin);
  } catch {
    /* APP_URL inválida: solo se acepta el host de la petición */
  }
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (host) {
    const proto =
      req.headers.get('x-forwarded-proto') ?? new URL(req.url).protocol.replace(':', '');
    allowed.add(`${proto}://${host}`);
  }
  return origin === 'null' || !allowed.has(origin);
}
