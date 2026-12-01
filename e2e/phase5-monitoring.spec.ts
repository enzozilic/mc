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

  test('integraciones: GitHub conectable, el resto «Próximamente»; falla crea tarea', async () => {
    await page.goto('/settings/integrations');
    await expect(page.getByRole('heading', { name: 'GitHub' })).toBeVisible();
    // Dispositivos se conecta con Bitdefender GravityZone (URL de consola + API key).
    const gz = page
      .locator('div', { has: page.getByRole('heading', { name: 'Bitdefender GravityZone' }) })
      .last();
    await expect(gz.getByText('Desconectada')).toBeVisible();
    await page
      .locator('details', { has: page.getByLabel('URL de la consola GravityZone') })
      .locator('summary')
      .click();
    await expect(page.getByLabel('URL de la consola GravityZone')).toBeVisible();
    await expect(page.getByLabel('API key (Network API)')).toHaveAttribute('type', 'password');
    const aws = page
      .locator('div', { has: page.getByRole('heading', { name: 'Amazon Web Services' }) })
      .last(); // el contenedor más interno: encabezado + estado de esa tarjeta
    await expect(aws.getByText('Próximamente')).toBeVisible();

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
