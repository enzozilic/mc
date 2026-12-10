import { expect, test, type Page } from '@playwright/test';
import { signInWithMagicLink } from './helpers';

const run = Date.now();
// PNG de 1x1 (firma válida: el servidor detecta el tipo por contenido).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

test.describe.serial('Evidencias por control', () => {
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
  });
  test.afterAll(async () => {
    await page.close();
  });

  test('sugerencia → captura → aprobación → el control cumple', async () => {
    await signInWithMagicLink(page, `evid-${run}@e2e.test`);
    await page.getByLabel('Nombre de la organización').fill(`Evidencias ${run}`);
    await page.getByRole('button', { name: 'Crear organización' }).click();
    await expect(page).toHaveURL(/\/onboarding/);

    await page.goto('/compliance');
    await page.getByRole('link', { name: 'A.5.7', exact: true }).click();
    await expect(page.getByRole('heading', { name: /A\.5\.7/ })).toBeVisible();
    await expect(page.getByText('Evidencias sugeridas')).toBeVisible();

    const suggestion = page
      .locator('details')
      .filter({ has: page.locator('summary', { hasText: 'Captura de la fuente de inteligencia' }) })
      .first();
    await suggestion.locator(':scope > summary').click();
    await suggestion
      .getByLabel('Cumple la evidencia requerida (opcional)')
      .selectOption({ index: 1 });
    await suggestion.getByRole('button', { name: 'Crear' }).click();

    const card = page
      .locator('h4', { hasText: 'Captura de la fuente de inteligencia' })
      .locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]');
    await card
      .getByLabel('Archivo')
      .setInputFiles({ name: 'feed.png', mimeType: 'image/png', buffer: PNG });
    await card.getByRole('button', { name: 'Subir captura o archivo' }).click();
    await expect(card.getByRole('img', { name: 'feed.png' })).toBeVisible();

    await card.getByRole('button', { name: 'Aprobar' }).click();
    await expect(card.getByText('Aprobada')).toBeVisible();

    // El worker recalcula tras el evento: el control pasa a «Cumple».
    await expect(async () => {
      await page.reload();
      await expect(page.getByText('Cumple', { exact: true }).first()).toBeVisible({
        timeout: 1000,
      });
    }).toPass({ timeout: 20_000 });
  });
});
