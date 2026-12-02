/**
 * IP del cliente para límites de tasa y registros. `X-Forwarded-For` lo puede
 * escribir el propio cliente: solo se confía en las entradas que agregan los
 * proxies propios (las últimas `TRUST_PROXY_HOPS`, por defecto 1).
 */
export function clientIp(h: Headers): string {
  const hops = Math.max(0, Math.min(5, Number(process.env.TRUST_PROXY_HOPS ?? 1) || 0));
  const chain = (h.get('x-forwarded-for') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const ip = hops > 0 && chain.length >= hops ? chain[chain.length - hops] : h.get('x-real-ip');
  return (ip ?? 'local').slice(0, 64);
}
