import { expect, test, type Page } from '@playwright/test';
import { signInWithMagicLink } from './helpers';

const run = Date.now();
const ownerEmail = `trust-owner-${run}@e2e.test`;
const orgName = `Trust E2E ${run}`;

test.describe.serial('Fase 6: Reporte de cumplimiento y Auditoría', () => {
  let page: Page;
  let slug = '';
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
  });
  test.afterAll(async () => {
    await page.close();
  });

  test('editor: perfil, norma, medida y FAQ; en borrador no es público', async ({ browser }) => {
    await signInWithMagicLink(page, ownerEmail);
    await page.getByLabel('Nombre de la organización').fill(orgName);
    await page.getByRole('button', { name: 'Crear organización' }).click();
    await expect(page).toHaveURL(/\/onboarding/);

    await page.goto('/trust-report');
    await expect(page.getByText('Borrador', { exact: true })).toBeVisible();
    await page.getByLabel('Descripción').fill('Software de gestión para pymes');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page
      .getByRole('listitem')
      .filter({ hasText: 'ISO/IEC 27001' })
      .getByRole('button', { name: 'Mostrar' })
      .click();
    await expect(
      page.getByRole('listitem').filter({ hasText: 'ISO/IEC 27001' }).getByText('Visible'),
    ).toBeVisible();

    const measures = page
      .locator('details', { has: page.locator('summary', { hasText: 'Agregar' }) })
      .first();
    await measures.locator(':scope > summary').click();
    await measures.getByLabel('Categoría').fill('Cifrado');
    await measures.getByLabel('Título').fill('TLS 1.2 o superior');
    await measures.getByRole('button', { name: 'Agregar' }).click();
    await expect(page.getByText('TLS 1.2 o superior')).toBeVisible();

    // Aún no publicado: el slug es el de la organización (se confirma con el enlace compartido).
    slug = orgName.toLowerCase().replace(/\s+/g, '-');
    const anon = await browser.newPage();
    await anon.goto(`/trust/${slug}`);
    await expect(anon.getByText('Este reporte no existe o no está disponible.')).toBeVisible();
    await anon.close();
  });

  test('enlace compartido: acceso sin publicar, se muestra una vez y se revoca', async ({
    browser,
  }) => {
    await page.getByLabel('Nombre (cliente o propósito)').fill('Cliente Acme');
    await page.getByLabel('Vence en').selectOption({ label: '24 horas' });
    await page.getByRole('button', { name: 'Crear enlace' }).click();
    const url = (await page.getByTestId('share-url').textContent())!.trim();
    expect(url).toMatch(/\/trust\/[a-z0-9-]+\?t=[A-Za-z0-9_-]{20,}/);
    slug = new URL(url).pathname.split('/')[2]!;

    const anon = await browser.newPage();
    await anon.goto(new URL(url).pathname + new URL(url).search);
    await expect(anon.getByRole('heading', { level: 1, name: orgName })).toBeVisible();
    await expect(
      anon.getByText('Estás viendo este reporte mediante un enlace compartido.'),
    ).toBeVisible();
    await expect(anon.getByText('TLS 1.2 o superior')).toBeVisible();
    await expect(anon.getByText('0 de 93 controles cumplidos')).toBeVisible();
    await expect(anon.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

    await page.reload();
    await expect(page.getByTestId('share-url')).toHaveCount(0);
    await expect(
      page.getByRole('row', { name: /Cliente Acme/ }).getByText('1 visitas'),
    ).toBeVisible();
    await page
      .getByRole('row', { name: /Cliente Acme/ })
      .getByRole('button', { name: 'Revocar' })
      .click();
    await expect(
      page.getByRole('row', { name: /Cliente Acme/ }).getByText('Revocado'),
    ).toBeVisible();

    await anon.reload();
    await expect(anon.getByText('Este reporte no existe o no está disponible.')).toBeVisible();
    await anon.close();
  });

  test('publicado: visible sin enlace', async ({ browser }) => {
    await page.getByRole('button', { name: 'Publicar' }).click();
    await expect(page.getByText('Publicado', { exact: true })).toBeVisible();
    const anon = await browser.newPage();
    await anon.goto(`/trust/${slug}`);
    await expect(anon.getByRole('heading', { level: 1, name: orgName })).toBeVisible();
    await expect(
      anon.getByText('Estás viendo este reporte mediante un enlace compartido.'),
    ).toHaveCount(0);
    await anon.close();
  });

  test('auditoría: controles con evidencias y exportación ZIP', async () => {
    await page.goto('/audit');
    await expect(page.getByRole('heading', { name: /A\.5\.1 / })).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar paquete ZIP' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^auditoria-.+\.zip$/);
    await page.goto('/audit?show=gaps');
    await expect(page.getByRole('link', { name: 'Solo con brechas' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
