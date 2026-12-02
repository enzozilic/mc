/**
 * Solo rutas relativas internas: evita redirecciones abiertas. Se rechaza cualquier
 * carácter de control o barra invertida (los navegadores eliminan tabuladores y
 * saltos de línea, así que `/\t/evil.com` terminaría siendo `//evil.com`) y se
 * comprueba que la URL resultante siga en el mismo origen.
 */
export function safeCallbackUrl(raw: unknown, fallback = '/'): string {
  if (typeof raw !== 'string' || raw.length > 2000) return fallback;
  // eslint-disable-next-line no-control-regex
  if (!raw.startsWith('/') || /[\u0000-\u001f\u007f\\]/.test(raw)) return fallback;
  if (raw.startsWith('//')) return fallback;
  try {
    const base = 'http://atalaya.invalid';
    const u = new URL(raw, base);
    if (u.origin !== base) return fallback;
    const out = `${u.pathname}${u.search}${u.hash}`;
    return out.startsWith('//') ? fallback : out;
  } catch {
    return fallback;
  }
}
