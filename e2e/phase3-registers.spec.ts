import { expect, test, type Page } from '@playwright/test';
import { signInWithMagicLink } from './helpers';

const run = Date.now();
const ownerEmail = `reg-owner-${run}@e2e.test`;

const csv = Buffer.from(
  'Nombre;Apellido;Correo;Departamento;Fecha de ingreso\n' +
    `Ana;Pérez;ana-${run}@acme.test;Tecnología;01-03-2024\n` +
    `Beto;Soto;beto-${run}@acme.test;Ventas;\n` +
    'Mal;Correo;no-es-correo;;\n',
);

async function fill(page: Page, scope: string, values: Record<string, string>) {
  const form = page.locator('details', { has: page.getByText(scope, { exact: true }) }).first();
  await form.locator(':scope > summary').click();
  for (const [label, value] of Object.entries(values)) {
    const field = form.getByLabel(label, { exact: true });
    if ((await field.evaluate((el) => el.tagName)) === 'SELECT')
      await field.selectOption({ label: value });
    else await field.fill(value);
  }
  return form;
}

test.describe.serial('Fase 3: Personal, Activos, Riesgos y Accesos', () => {
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
  });
  test.afterAll(async () => {
    await page.close();
  });

  test('importa personal desde CSV con vista previa y errores por línea', async () => {
    await signInWithMagicLink(page, ownerEmail);
    await page.getByLabel('Nombre de la organización').fill(`Registros E2E ${run}`);
    await page.getByRole('button', { name: 'Crear organización' }).click();
    await expect(page).toHaveURL(/\/onboarding/);

    await page.goto('/staff');
    await page.getByText('Importar CSV o Excel', { exact: true }).click();
    await page
      .getByLabel('Archivo CSV')
      .setInputFiles({ name: 'personal.csv', mimeType: 'text/csv', buffer: csv });
    await page.getByRole('button', { name: 'Vista previa' }).click();
    await expect(page.getByText('2 filas válidas · 1 con errores')).toBeVisible();
    await expect(page.getByText(/Línea 4: Correo inválido/)).toBeVisible();
    // Con errores no se ofrece importar: se corrige el archivo.
    await expect(page.getByRole('button', { name: /Importar \d+ personas/ })).toHaveCount(0);
    const fixed = Buffer.from(csv.toString().split('\n').slice(0, 3).join('\n') + '\n');
    await page
      .getByLabel('Archivo CSV')
      .setInputFiles({ name: 'personal.csv', mimeType: 'text/csv', buffer: fixed });
    await page.getByRole('button', { name: 'Vista previa' }).click();
    await page.getByRole('button', { name: 'Importar 2 personas' }).click();
    await expect(page.getByRole('cell', { name: 'Ana Pérez' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Tecnología' })).toBeVisible();
  });

  test('activos: código A1-año, brechas visibles y aplicación en la matriz de accesos', async () => {
    await page.goto('/assets');
    const form = await fill(page, 'Agregar activo', { Nombre: 'CRM ventas', Tipo: 'Aplicación' });
    await form.getByRole('button', { name: 'Agregar activo' }).click();
    const row = page.getByRole('row', { name: /CRM ventas/ });
    await expect(row.getByText(`A1-${new Date().getFullYear()}`)).toBeVisible();
    await expect(row.getByText('sin clasificación, sin criticidad, sin dueño')).toBeVisible();

    await row.getByText('Editar').click();
    await row.getByLabel('Clasificación').selectOption({ label: 'Confidencial' });
    await row.getByLabel('Criticidad').selectOption({ label: 'Alta' });
    await row.getByLabel('Dueño').selectOption({ label: 'Ana Pérez' });
    await row.getByRole('button', { name: 'Guardar' }).click();
    await expect(row.getByText('Completa')).toBeVisible();

    await page.goto('/settings/access');
    await page
      .getByRole('row', { name: /CRM ventas/ })
      .getByRole('button', { name: 'Incluir' })
      .click();
    await expect(page.getByRole('row', { name: /CRM ventas/ }).getByText('✓')).toBeVisible();
  });

  test('riesgos: puntaje inherente, controles y riesgo residual', async () => {
    await page.goto('/risks');
    const form = await fill(page, 'Agregar riesgo', {
      Nombre: 'Fuga de datos de clientes',
      'Impacto inherente': '5',
      'Probabilidad inherente': '4',
      Tratamiento: 'Mitigar',
      'Controles (Anexo A)': '8.24, 5.15',
      'Impacto residual': '2',
      'Probabilidad residual': '2',
      Dueño: 'Ana Pérez',
    });
    await form.getByRole('button', { name: 'Agregar riesgo' }).click();
    const row = page.getByRole('row', { name: /Fuga de datos de clientes/ });
    await expect(row.getByText('20 · Crítico')).toBeVisible();
    await expect(row.getByText('4 · Bajo')).toBeVisible();
    await expect(row.getByText('A.5.15, A.8.24')).toBeVisible();
    await expect(row.getByText('Completa')).toBeVisible();
  });

  test('accesos: baja incompleta al dar de baja a la persona, revocación y campaña', async () => {
    await page.goto('/access');
    // Alta por sistema: se eligen las personas dentro de la tarjeta del sistema.
    const crm = page.getByRole('region', { name: 'CRM ventas' });
    const form = crm.locator('details', {
      has: page.getByText('Agregar personas', { exact: true }),
    });
    await form.locator(':scope > summary').click();
    await form.getByLabel('Beto Soto').check();
    await form.getByLabel('Rol en el sistema', { exact: true }).fill('Vendedor');
    await form
      .getByLabel('Evidencia de alta (URL)', { exact: true })
      .fill('https://tickets.example.com/101');
    await form.getByRole('button', { name: 'Dar acceso' }).click();
    await expect(page.getByRole('row', { name: /Beto Soto/ }).getByText('Completa')).toBeVisible();

    // Campaña con el acceso activo; no se puede cerrar con pendientes.
    const campaign = await fill(page, 'Nueva campaña de revisión', {
      Nombre: 'Revisión Q4',
      Inicio: '2026-12-01',
      'Fecha límite': '2026-12-15',
    });
    await campaign.getByRole('button', { name: 'Nueva campaña de revisión' }).click();
    await page.getByRole('link', { name: /Revisión Q4/ }).click();
    await page.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByText('Confirmado')).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar campaña' }).click();
    await expect(page.getByText('Cerrada').first()).toBeVisible();

    // Baja de la persona → el acceso queda como baja incompleta.
    await page.goto('/staff');
    const beto = page.getByRole('row', { name: /Beto Soto/ });
    await beto.getByRole('button', { name: 'Dar de baja' }).click();
    await beto.getByRole('button', { name: 'Dar de baja' }).click();
    await expect(beto.getByText('Inactivo')).toBeVisible();
    await expect(page.getByText('1 bajas incompletas')).toBeVisible();

    await page.goto('/access');
    const grant = page.getByRole('row', { name: /Beto Soto/ });
    await expect(grant.getByText('baja incompleta')).toBeVisible();
    await grant.getByRole('button', { name: 'Revocar' }).click();
    await grant.getByLabel('Revocar').fill('https://tickets.example.com/102');
    await grant.getByRole('button', { name: 'Revocar' }).click();
    await expect(grant.getByText('Completa')).toBeVisible();
  });

  test('las matrices completas cumplen sus evidencias en Cumplimiento', async () => {
    await page.goto('/compliance');
    await page.getByRole('button', { name: 'Recalcular' }).click();
    await expect(async () => {
      await page.reload();
      await expect(
        page.getByRole('row', { name: /A\.5\.9\b/ }).getByText('Evidencias 1/2'),
      ).toBeVisible({ timeout: 1000 });
      // Ambas filas en la misma carga: el worker recalcula tras cada evento.
      await expect(
        page.getByRole('row', { name: /A\.5\.18\b/ }).getByText('Evidencias 2/3'),
      ).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
  });
});
