import { describe, expect, it } from 'vitest';
import { clientIp } from '../lib/client-ip';
import { isCrossSiteRequest } from '../lib/csrf';
import { safeCallbackUrl } from '../lib/safe-redirect';

describe('redirecciones seguras', () => {
  it.each([
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '/\r\n/evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    '/%2F%2Fevil.example', // se queda como ruta interna
  ])('%j no sale del sitio', (raw) => {
    const r = safeCallbackUrl(raw);
    expect(r.startsWith('/')).toBe(true);
    expect(r.startsWith('//')).toBe(false);
    expect(new URL(r, 'https://app.test').origin).toBe('https://app.test');
  });
  it('mantiene rutas internas con query', () => {
    expect(safeCallbackUrl('/tasks?category=devices#x')).toBe('/tasks?category=devices#x');
  });
});

describe('CSRF', () => {
  const r = (method: string, h: Record<string, string>) =>
    new Request('http://localhost:3000/api/v1/x', { method, headers: h });
  it('rechaza orígenes cruzados y acepta el propio', () => {
    expect(
      isCrossSiteRequest(r('POST', { origin: 'https://evil.example' }), 'http://localhost:3000'),
    ).toBe(true);
    expect(
      isCrossSiteRequest(r('POST', { 'sec-fetch-site': 'cross-site' }), 'http://localhost:3000'),
    ).toBe(true);
    expect(
      isCrossSiteRequest(r('POST', { 'sec-fetch-site': 'same-site' }), 'http://localhost:3000'),
    ).toBe(true);
    expect(isCrossSiteRequest(r('POST', { origin: 'null' }), 'http://localhost:3000')).toBe(true);
    expect(
      isCrossSiteRequest(
        r('POST', { origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }),
        'http://localhost:3000',
      ),
    ).toBe(false);
    expect(
      isCrossSiteRequest(r('GET', { origin: 'https://evil.example' }), 'http://localhost:3000'),
    ).toBe(false);
    expect(isCrossSiteRequest(r('DELETE', {}), 'http://localhost:3000')).toBe(false); // no es navegador
  });
});

describe('IP del cliente', () => {
  it('solo confía en el salto del proxy propio', () => {
    const h = new Headers({ 'x-forwarded-for': '6.6.6.6, 1.2.3.4' });
    expect(clientIp(h)).toBe('1.2.3.4');
  });
});
