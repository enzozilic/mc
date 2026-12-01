import { expect, test, type Page } from '@playwright/test';
import { signInWithMagicLink } from './helpers';

const run = Date.now();
const ownerEmail = `mon-owner-${run}@e2e.test`;

test.describe.serial('Fase 5: Monitoreo e Integraciones', () => {
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
  });
  test.afterAll(async () => {
    await page.close();
  });

  test('dominios: valida el nombre y respeta el límite del plan', async () => {
    await signInWithMagicLink(page, ownerEmail);
    await page.getByLabel('Nombre de la organización').fill(`Monitoreo E2E ${run}`);
    await page.getByRole('button', { name: 'Crear organización' }).click();
    await expect(page).toHaveURL(/\/onboarding/);

    await page.goto('/monitoring/domains');
    await page.getByLabel('Dominio').fill('192.168.0.1');
    await page.getByRole('button', { name: 'Agregar dominio' }).click();
    await expect(page.getByText(/Dominio inválido/)).toBeVisible();

    // Dominio inexistente: el escaneo queda en «Sin datos» sin depender de un sitio externo.
    await page.getByLabel('Dominio').fill(`nx-${run}.atalaya-e2e.dev`);
    await page.getByRole('button', { name: 'Agregar dominio' }).click();
    await expect(page.getByRole('heading', { name: `nx-${run}.atalaya-e2e.dev` })).toBeVisible();
    await expect(page.getByText(/1 de \d+ dominios de tu plan/)).toBeVisible();
    await page.getByRole('button', { name: 'Escanear ahora' }).click();
    await expect(
      page.getByRole('row', { name: /Certificado TLS válido/ }).getByText('Sin datos'),
    ).toBeVisible({
      timeout: 30_000,
    });
  });

  test('dispositivos: token de ingesta visible una vez y API de ingesta', async ({ request }) => {
    await page.goto('/monitoring/devices');
    await expect(page.getByText(/Conecta Bitdefender GravityZone/)).toBeVisible();
    await page.getByLabel('Nombre del token').fill('Agente E2E');
    await page.getByRole('button', { name: 'Crear token' }).click();
    const token = (await page.getByTestId('ingest-token').textContent())!.trim();
    expect(token).toMatch(/^atl_dev_/);

    const unauth = await request.post('/api/v1/ingest/devices', { data: { devices: [] } });
    expect(unauth.status()).toBe(401);
    const res = await request.post('/api/v1/ingest/devices', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        devices: [
          {
            hostname: 'mac-e2e',
            os: 'macOS 15',
            diskEncrypted: true,
            antivirus: true,
            upToDate: false,
            screenLock: true,
          },
        ],
      },
    });
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ upserted: 1 });

    await page.reload();
    const row = page.getByRole('row', { name: /mac-e2e/ });
    await expect(row.getByText('Falla')).toHaveCount(1);
    await expect(row.getByText('OK')).toHaveCount(3);
    // El token ya no se muestra tras recargar.
    await expect(page.getByTestId('ingest-token')).toHaveCount(0);

    await page.getByRole('button', { name: 'Revocar' }).click();
    await expect(page.getByText('Revocado')).toBeVisible();
    const after = await request.post('/api/v1/ingest/devices', {
      headers: { Authorization: `Bearer ${token}` },
      data: { devices: [{ hostname: 'mac-e2e' }] },
    });
    expect(after.status()).toBe(401);
  });

  test('integraciones: inicio de sesión donde se puede, AWS por rol y GravityZone por API key', async () => {
    await page.goto('/settings/integrations');
    const card = (name: string) =>
      page
        .locator('h2', { hasText: name })
        .locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]');

    // Slack tiene app configurada en el entorno E2E: el botón lleva al inicio de sesión de Slack.
    const slack = card('Slack');
    await expect(slack.getByText('Conexión con inicio de sesión')).toBeVisible();
    let authorize = '';
    await page.route('https://slack.com/**', async (route) => {
      authorize = route.request().url();
      await route.abort();
    });
    await slack
      .getByRole('link', { name: 'Conectar con Slack' })
      .click()
      .catch(() => undefined);
    await expect.poll(() => authorize).toContain('https://slack.com/oauth/v2/authorize');
    const q = new URL(authorize).searchParams;
    expect(q.get('client_id')).toBe('e2e-slack-client');
    expect(q.get('user_scope')).toBe('users:read,team:read');
    expect(q.get('redirect_uri')).toMatch(/\/api\/v1\/integrations\/slack\/oauth\/callback$/);
    expect(q.get('state')).toMatch(/^[\w-]+\.[\w-]+$/);
    await page.unroute('https://slack.com/**');

    // Un callback con state falso se rechaza y vuelve a Integraciones con el error.
    await page.goto('/api/v1/integrations/slack/oauth/callback?code=x&state=falso');
    await expect(page).toHaveURL(/\/settings\/integrations\?error=oauth_state_mismatch/);
    await expect(page.getByText(/Slack: La sesión de conexión no es válida/)).toBeVisible();

    // Sin app registrada (Microsoft en E2E): la tarjeta explica qué falta.
    await expect(card('Microsoft 365').getByText(/Falta registrar la app/)).toBeVisible();
    // AWS: rol de IAM; sin cuenta de plataforma configurada lo indica.
    await expect(
      card('Amazon Web Services').getByText('Conexión con rol de IAM (sin claves)'),
    ).toBeVisible();
    // GravityZone: API key.
    const gz = card('Bitdefender GravityZone');
    await expect(gz.getByText('Desconectada')).toBeVisible();
    await gz.locator('summary', { hasText: 'Conectar' }).click();
    await expect(gz.getByLabel('API key (Network API)')).toHaveAttribute('type', 'password');

    // El equipo desactualizado genera una tarea automática de Dispositivos.
    await page.goto('/tasks?category=devices');
    await expect(async () => {
      await page.reload();
      await expect(page.getByRole('row', { name: /Sistema actualizado \(mac-e2e\)/ })).toBeVisible({
        timeout: 1000,
      });
    }).toPass({ timeout: 20_000 });
  });
});
