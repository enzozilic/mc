/** Cabeceras de seguridad propias: la plataforma debe pasar sus propios chequeos de Dominios. */

const SUPPORT_HOSTS: Record<
  string,
  { script: string[]; connect: string[]; frame: string[]; img: string[] }
> = {
  crisp: {
    script: ['https://client.crisp.chat'],
    connect: ['https://client.crisp.chat', 'wss://client.relay.crisp.chat'],
    frame: ['https://game.crisp.chat'],
    img: ['https://image.crisp.chat', 'https://client.crisp.chat'],
  },
  intercom: {
    script: ['https://widget.intercom.io', 'https://js.intercomcdn.com'],
    connect: ['https://api-iam.intercom.io', 'wss://nexus-websocket-a.intercom.io'],
    frame: ['https://intercom-sheets.com'],
    img: ['https://static.intercomassets.com', 'https://js.intercomcdn.com'],
  },
};

export function buildCsp(
  nonce: string,
  opts: { dev: boolean; https?: boolean; supportWidget?: string; google?: boolean },
) {
  const extra = SUPPORT_HOSTS[opts.supportWidget ?? ''] ?? {
    script: [],
    connect: [],
    frame: [],
    img: [],
  };
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(opts.dev ? ["'unsafe-eval'"] : []),
      ...extra.script,
    ],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', 'https://lh3.googleusercontent.com', ...extra.img],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'", ...(opts.dev ? ['ws:'] : []), ...extra.connect],
    'frame-src': ["'self'", ...extra.frame],
    'frame-ancestors': ["'none'"],
    'form-action': ["'self'", ...(opts.google ? ['https://accounts.google.com'] : [])],
    'base-uri': ["'self'"],
    'object-src': ["'none'"],
  };
  const csp = Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(' ')}`)
    .join('; ');
  return opts.https ? `${csp}; upgrade-insecure-requests` : csp;
}

export function securityHeaders(csp: string, opts: { https: boolean }): Record<string, string> {
  return {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    ...(opts.https
      ? { 'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload' }
      : {}),
  };
}
