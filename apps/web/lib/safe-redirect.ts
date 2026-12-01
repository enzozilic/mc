/** Solo rutas relativas internas: evita redirecciones abiertas. */
export function safeCallbackUrl(raw: unknown, fallback = '/'): string {
  if (
    typeof raw !== 'string' ||
    !raw.startsWith('/') ||
    raw.startsWith('//') ||
    raw.startsWith('/\\')
  )
    return fallback;
  return raw;
}
