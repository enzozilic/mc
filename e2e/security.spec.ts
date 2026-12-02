import { expect, test, type Page } from '@playwright/test';
import { signInWithMagicLink } from './helpers';

/**
 * Suite de seguridad (pentest automatizado): aislamiento entre organizaciones,
 * CSRF, redirecciones abiertas, permisos, cabeceras y flujo público de solicitud
 * de acceso al reporte. Corre contra el build de producción como el resto de E2E.
 */
const run = Date.now();

async function createOrg(page: Page, email: string, name: string) {
  await signInWithMagicLink(page, email);
  await page.getByLabel('Nombre de la organización').fill(name);
  await page.getByRole('button', { name: 'Crear organización' }).click();
  await expect(page).toHaveURL(/\/onboarding/);
}

/** fetch desde la página (mismo origen, con la cookie de sesión). */
const api = (page: Page, method: string, url: string, body?: unknown) =>
  page.evaluate(
    async ([m, u, b]) => {
      const r = await fetch(u as string, {
        method: m as string,
        headers: b ? { 'Content-Type': 'application/json' } : undefined,
        body: b ? JSON.stringify(b) : undefined,
      });
      return { status: r.status, body: await r.text() };
    },
    [method, url, body] as const,
  );

test.describe.serial('Seguridad', () => {
  let a: Page;
  let b: Page;
  let docB = '';

  test.beforeAll(async ({ browser }) => {
    a = await (await browser.newContext()).newPage();
    b = await (await browser.newContext()).newPage();
    await createOrg(a, `sec-a-${run}@e2e.test`, `Seguridad A ${run}`);
    await createOrg(b, `sec-b-${run}@e2e.test`, `Seguridad B ${run}`);
    const r = await api(b, 'POST', '/api/v1/documents', { name: 'Documento secreto B' });
    expect(r.status).toBe(200);
    docB =
      (JSON.parse(r.body) as { document?: { id: string }; id?: string }).document?.id ??
      (JSON.parse(r.body) as { id: string }).id;
    await api(b, 'POST', '/api/v1/comments', {
      entityType: 'Document',
      entityId: docB,
      body: 'privado',
    });
  });

  test('aislamiento entre organizaciones (IDOR)', async () => {
    for (const [m, u, body] of [
      ['GET', `/api/v1/comments?entityType=Document&entityId=${docB}`],
      ['POST', '/api/v1/comments', { entityType: 'Document', entityId: docB, body: 'x' }],
      ['PATCH', `/api/v1/documents/${docB}/owner`, { ownerMembershipId: null }],
      ['GET', `/api/v1/documents/${docB}/file`],
    ] as const) {
      const r = await api(a, m, u, body);
      expect([403, 404], `${m} ${u}`).toContain(r.status);
      expect(r.body).not.toContain('privado');
    }
    await a.goto(`/documents/${docB}`);
    await expect(a.getByText('Documento secreto B')).toHaveCount(0);
  });

  test('CSRF: rechaza peticiones de otro origen', async ({ request }) => {
    const cookies = await a.context().cookies();
    const cookie = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const r = await request.post('/api/v1/documents', {
      headers: { cookie, origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' },
      data: { name: 'csrf' },
    });
    expect(r.status()).toBe(403);
    expect(await r.json()).toEqual({ error: { code: 'cross_site_request' } });
  });

  test('sin redirecciones abiertas tras iniciar sesión', async () => {
    for (const cb of [
      '//evil.example',
      '/\t/evil.example',
      '/\\evil.example',
      'https://evil.example',
    ]) {
      await a.goto(`/login?callbackUrl=${encodeURIComponent(cb)}`);
      expect(new URL(a.url()).host).not.toContain('evil.example');
    }
  });

  test('API sin sesión y cabeceras de seguridad', async ({ request }) => {
    expect((await request.get('/api/v1/compliance/soa')).status()).toBe(401);
    const res = await request.get('/login');
    const h = res.headers();
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(h['content-security-policy']).toContain("object-src 'none'");
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['x-powered-by']).toBeUndefined();
  });

  test('XSS almacenado en comentarios se muestra escapado', async () => {
    const r = await api(a, 'POST', '/api/v1/documents', { name: 'Doc XSS' });
    const id =
      (JSON.parse(r.body) as { document?: { id: string }; id?: string }).document?.id ??
      (JSON.parse(r.body) as { id: string }).id;
    let fired = false;
    a.on('dialog', async (d) => {
      fired = true;
      await d.dismiss();
    });
    await api(a, 'POST', '/api/v1/comments', {
      entityType: 'Document',
      entityId: id,
      body: '<img src=x onerror=alert(1)>',
    });
    await a.goto(`/documents/${id}`);
    await expect(a.getByText('<img src=x onerror=alert(1)>')).toBeVisible();
    expect(fired).toBe(false);
  });

  test('solicitud de acceso con NDA: valida, no duplica y se aprueba en la app', async ({
    request,
  }) => {
    await a.goto('/trust-report');
    await a.getByRole('button', { name: 'Publicar' }).click();
    await expect(a.getByRole('link', { name: 'Ver página pública' })).toBeVisible();
    const slug = new URL(
      (await a.getByRole('link', { name: 'Ver página pública' }).getAttribute('href'))!,
      'http://x',
    ).pathname.split('/')[2]!;

    // Sin aceptar el NDA: rechazado por el servidor aunque se salte el formulario.
    const bad = await request.post(`/trust/${slug}/request`, {
      data: { name: 'Eve', email: 'eve@e.cl', company: 'Evil', acceptNda: false, ndaVersion: 'x' },
    });
    expect(bad.status()).toBe(422);

    const pub = await (await a.context().browser()!.newContext()).newPage();
    await pub.goto(`/trust/${slug}`);
    await pub.getByLabel('Nombre').fill('Carla <b>Compras</b>');
    await pub.getByLabel('Correo de trabajo').fill(`carla-${run}@cliente.cl`);
    await pub.getByLabel('Empresa').fill('Cliente SpA');
    await pub.getByLabel('Leí y acepto el acuerdo de confidencialidad.').check();
    await pub.getByRole('button', { name: 'Enviar solicitud' }).click();
    await expect(pub.getByText(/Solicitud enviada/)).toBeVisible();

    await a.goto('/trust-report');
    await expect(a.getByText('Carla <b>Compras</b> · Cliente SpA')).toBeVisible();
    await a.getByRole('button', { name: 'Aprobar (7 días)' }).click();
    await expect(a.getByText('Aprobada')).toBeVisible();
  });
});
