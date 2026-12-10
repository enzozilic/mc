import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp, securityHeaders } from './lib/security-headers';
import { SESSION_COOKIES } from './lib/session-cookies';

const PUBLIC_PREFIXES = [
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/invite',
  '/help',
  '/trust',
  '/api/auth',
  '/api/v1/health',
  '/api/v1/ingest',
  // Capacitación por enlace único (sin cuenta): /t/:token
  '/t',
];

function isPublic(pathname: string) {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Proxy (antes "middleware"): cabeceras de seguridad con CSP por nonce y una
 * comprobación rápida de cookie de sesión. La validación real de la sesión,
 * la organización y el rol ocurre en el servidor (lib/context.ts).
 */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const hasSession = SESSION_COOKIES.some((c) => req.cookies.has(c));

  if (!hasSession && !isPublic(pathname)) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: { code: 'unauthenticated' } }, { status: 401 });
    }
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = pathname === '/' ? '' : `?callbackUrl=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const dev = process.env.NODE_ENV !== 'production';
  const https =
    req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
  const csp = buildCsp(nonce, {
    dev,
    https,
    supportWidget: process.env.NEXT_PUBLIC_SUPPORT_WIDGET,
    google: Boolean(process.env.AUTH_GOOGLE_ID),
  });
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  for (const [k, v] of Object.entries(securityHeaders(csp, { https }))) res.headers.set(k, v);
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt).*)'],
};
