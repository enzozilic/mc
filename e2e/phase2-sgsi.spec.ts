import { expect, test, type Page } from '@playwright/test';
import { signInWithMagicLink } from './helpers';

const run = Date.now();
const ownerEmail = `sgsi-owner-${run}@e2e.test`;
const orgName = `SGSI E2E ${run}`;

const pdf = {
  name: 'politica-criptografia.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'),
};

async function step(page: Page, button: string, state: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByText(state, { exact: true }).first()).toBeVisible();
}

test.describe.serial('Fase 2: Implementación → Documentos → Cumplimiento', () => {
  // Una sola sesión para toda la serie: el login por enlace mágico tiene límite de
  // intentos por correo e IP, y la suite completa no debe acercarse a él.
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
  });
  test.afterAll(async () => {
    await page.close();
  });

  test('una organización nueva parte en 0 %', async () => {
    await signInWithMagicLink(page, ownerEmail);
    await page.getByLabel('Nombre de la organización').fill(orgName);
    await page.getByRole('button', { name: 'Crear organización' }).click();
    await expect(page).toHaveURL(/\/onboarding/);

    await page.goto('/implementation');
    await expect(page.getByText('0 de 30 actividades · 0 %')).toBeVisible();
    await page.goto('/compliance');
    await expect(page.getByText('Controles del Anexo A')).toBeVisible();
    await expect(page.getByText('Cumple 0 · Parcial 0 · No cumple 93 · No aplica 0')).toBeVisible();
  });

  test('recorre los 7 pasos y el control A.8.24 pasa a cumplir', async () => {
    await page.goto('/implementation');
    await page.getByRole('link', { name: /Política de uso de criptografía/ }).click();
    await expect(
      page.getByRole('heading', { name: 'Política de uso de criptografía' }),
    ).toBeVisible();

    // 1–2: comenzar y enlazar el borrador editable.
    await step(page, 'Comenzar', 'Elaborando');
    await page.getByLabel('Título').fill('Borrador');
    await page.getByLabel('URL').fill('https://docs.example.com/borrador');
    await page.getByRole('button', { name: 'Agregar enlace' }).click();
    await expect(page.getByRole('link', { name: 'Borrador' })).toBeVisible();
    await step(page, 'Enviar a revisión', 'En revisión del consultor');

    // 3–4: pedir correcciones exige nota.
    await page.getByRole('button', { name: 'Pedir correcciones' }).click();
    await expect(page.getByText('Escribe una nota explicando el motivo.')).toBeVisible();
    await page.getByLabel('Nota').fill('Falta la gestión de claves');
    await step(page, 'Pedir correcciones', 'Con correcciones');
    await step(page, 'Reenviar a revisión', 'En revisión del consultor');
    await step(page, 'Aprobar revisión', 'En aprobación');

    // 5: aprobación.
    await step(page, 'Aprobar', 'Falta documento final');

    // 6: un archivo que no es documento se rechaza por contenido; el PDF se acepta.
    const input = page.getByLabel('Archivo', { exact: true });
    await input.setInputFiles({
      name: 'falso.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('hola'),
    });
    await page.getByRole('button', { name: 'Subir documento final' }).click();
    await expect(page.getByText(/Formato no admitido/)).toBeVisible();
    await input.setInputFiles(pdf);
    await page.getByRole('button', { name: 'Subir documento final' }).click();
    await expect(page.getByText('Comunicando', { exact: true }).first()).toBeVisible();

    // 7: comunicar.
    await step(page, 'Marcar como comunicada', 'Terminada');
    await expect(page.getByText('“Falta la gestión de claves”')).toBeVisible();

    await page.goto('/implementation');
    await expect(page.getByText('1 de 30 actividades', { exact: false }).first()).toBeVisible();

    // El worker recalcula al recibir los eventos; el botón fuerza el recálculo si aún no pasó.
    await page.goto('/compliance');
    const row = page.getByRole('row', { name: /A\.8\.24/ });
    await expect(async () => {
      await page.reload();
      await expect(row.getByText('Cumple', { exact: true })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await expect(page.getByText('Cumple 1 · Parcial 0 · No cumple 92 · No aplica 0')).toBeVisible();
  });

  test('el documento final queda en Documentos, vigente y descargable', async () => {
    await page.goto('/documents');
    const row = page.getByRole('row', { name: /Política de uso de criptografía/ });
    await expect(row.getByText('Vigente')).toBeVisible();
    await row.getByRole('link', { name: 'Política de uso de criptografía' }).click();

    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Descargar' }).click();
    expect((await download).suggestedFilename()).toBe(pdf.name);

    await page.getByRole('button', { name: 'Mantener documentación' }).click();
    await expect(page.getByRole('heading', { name: 'Revisiones' })).toBeVisible();
  });

  test('excluir un control en la Declaración de Aplicabilidad lo saca del denominador', async () => {
    await page.goto('/compliance');
    const row = page.getByRole('row', { name: /A\.7\.1\b/ });
    await row.getByRole('button', { name: 'Excluir' }).click();
    await row
      .getByLabel('Justificación de la exclusión')
      .fill('Sin oficinas: trabajo 100 % remoto');
    await row.getByRole('button', { name: 'Excluir' }).click();
    await expect(row.getByText('No aplica', { exact: true })).toBeVisible();
    await expect(page.getByText('Cumple 1 · Parcial 0 · No cumple 91 · No aplica 1')).toBeVisible();
  });
});
