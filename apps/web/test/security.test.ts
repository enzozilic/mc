import { describe, expect, it } from 'vitest';
import { buildCsp, securityHeaders } from '@/lib/security-headers';
import { safeCallbackUrl } from '@/lib/safe-redirect';

describe('cabeceras de seguridad', () => {
  it('CSP con nonce, sin unsafe-eval en producción, y frame-ancestors none', () => {
    const csp = buildCsp('abc', { dev: false, https: true });
    expect(csp).toContain("'nonce-abc'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain('upgrade-insecure-requests');
    expect(buildCsp('abc', { dev: false, https: false })).not.toContain(
      'upgrade-insecure-requests',
    );
  });

  it('incluye HSTS solo bajo HTTPS y las cabeceras que revisa el módulo Dominios', () => {
    const h = securityHeaders('x', { https: true });
    expect(h['Strict-Transport-Security']).toMatch(/max-age=\d+/);
    expect(h['X-Content-Type-Options']).toBe('nosniff');
    expect(h['X-Frame-Options']).toBe('DENY');
    expect(securityHeaders('x', { https: false })).not.toHaveProperty('Strict-Transport-Security');
  });

  it('añade los hosts del widget de soporte solo si está configurado', () => {
    expect(buildCsp('n', { dev: false })).not.toContain('crisp');
    expect(buildCsp('n', { dev: false, supportWidget: 'crisp' })).toContain(
      'https://client.crisp.chat',
    );
  });
});

describe('redirecciones seguras', () => {
  it.each([
    ['/settings/members', '/settings/members'],
    ['https://evil.com', '/'],
    ['//evil.com', '/'],
    ['/\\evil.com', '/'],
    [undefined, '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeCallbackUrl(input)).toBe(expected);
  });
});

describe('routeBucket', () => {
  it('normaliza ids para que no se pueda esquivar el límite por ruta', async () => {
    const { routeBucket } = await import('../lib/route-bucket');
    expect(
      routeBucket(
        new Request('http://x/api/v1/documents/cmx4um6a30002ncydw0ihqx8v/versions', {
          method: 'POST',
        }),
      ),
    ).toBe('POST:/api/v1/documents/:id/versions');
  });
});

describe('readJsonLimited', () => {
  it('corta al superar el tope aunque no haya Content-Length', async () => {
    const { readJsonLimited } = await import('../lib/read-json');
    const big = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < 10; i++) c.enqueue(new TextEncoder().encode('x'.repeat(1000)));
        c.close();
      },
    });
    const req = new Request('http://x', {
      method: 'POST',
      body: big,
      duplex: 'half',
    } as RequestInit);
    await expect(readJsonLimited(req, 5000)).rejects.toMatchObject({
      message: 'payload_too_large',
    });
    const ok = new Request('http://x', { method: 'POST', body: JSON.stringify({ a: 1 }) });
    await expect(readJsonLimited(ok, 5000)).resolves.toEqual({ a: 1 });
  });
});
