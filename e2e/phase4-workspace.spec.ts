import { expect, test, type Page } from '@playwright/test';
import { signInWithMagicLink } from './helpers';

const run = Date.now();

/** Bloque plegable (<details>) por el texto de su encabezado. */
const section = (page: Page, summary: string) =>
  page.locator('details', { has: page.locator('summary', { hasText: summary }) }).first();
const ownerEmail = `ws-owner-${run}@e2e.test`;

test.describe.serial('Fase 4: Tareas, Primeros pasos, Centro de mando, Empresa y Plan', () => {
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
  });
  test.afterAll(async () => {
    await page.close();
  });

  test('tarea manual: crear, completar y verla en Completadas', async () => {
    await signInWithMagicLink(page, ownerEmail);
    await page.getByLabel('Nombre de la organización').fill(`Workspace E2E ${run}`);
    await page.getByRole('button', { name: 'Crear organización' }).click();
    await expect(page).toHaveURL(/\/onboarding/);
    await expect(page.getByText('0/16 pasos · 0/5 bloques')).toBeVisible();

    await page.goto('/tasks');
    const newTask = section(page, 'Nueva tarea');
    await newTask.locator(':scope > summary').click();
    await newTask.getByLabel('Título', { exact: true }).fill('Renovar seguro de ciberriesgos');
    await newTask.getByLabel('Prioridad', { exact: true }).selectOption({ label: 'Alta' });
    await newTask.getByRole('button', { name: 'Nueva tarea' }).click();
    const row = page.getByRole('row', { name: /Renovar seguro de ciberriesgos/ });
    await expect(row.locator('span', { hasText: /^Alta$/ })).toBeVisible();
    await row.getByRole('button', { name: 'Completar' }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole('link', { name: 'Completadas' }).click();
    await expect(page.getByRole('row', { name: /Renovar seguro de ciberriesgos/ })).toBeVisible();
  });

  test('tarea automática: la crea un activo incompleto y se cierra sola al completarlo', async () => {
    await page.goto('/assets');
    const newAsset = section(page, 'Agregar activo');
    await newAsset.locator(':scope > summary').click();
    await newAsset.getByLabel('Nombre', { exact: true }).fill('Servidor de archivos');
    await newAsset.getByLabel('Tipo', { exact: true }).selectOption({ label: 'Hardware' });
    await newAsset.getByRole('button', { name: 'Agregar activo' }).click();
    await expect(page.getByRole('row', { name: /Servidor de archivos/ })).toBeVisible();

    // El worker sincroniza tras la ráfaga de eventos (debounce).
    await page.goto('/tasks');
    const auto = page.getByRole('row', { name: /Completar activo A1-\d{4} Servidor de archivos/ });
    await expect(async () => {
      await page.reload();
      await expect(auto).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await expect(auto.getByText('Automática')).toBeVisible();
    await expect(auto.getByRole('button', { name: 'Completar' })).toHaveCount(0);

    // Completar el activo: la tarea se cierra sola.
    await page.goto('/staff');
    const newPerson = section(page, 'Agregar persona');
    await newPerson.locator(':scope > summary').click();
    await newPerson.getByLabel('Nombre', { exact: true }).fill('Ana');
    await newPerson.getByLabel('Apellido', { exact: true }).fill('Pérez');
    await newPerson.getByLabel('Correo', { exact: true }).fill(`ana-${run}@acme.test`);
    await newPerson.getByRole('button', { name: 'Agregar persona' }).click();
    await expect(page.getByRole('cell', { name: 'Ana Pérez' })).toBeVisible();
    await page.goto('/assets');
    const asset = page.getByRole('row', { name: /Servidor de archivos/ });
    await asset.getByText('Editar').click();
    await asset.getByLabel('Clasificación').selectOption({ label: 'Interna' });
    await asset.getByLabel('Criticidad').selectOption({ label: 'Media' });
    await asset.getByLabel('Dueño').selectOption({ label: 'Ana Pérez' });
    await asset.getByRole('button', { name: 'Guardar' }).click();
    await expect(asset.getByText('Completa')).toBeVisible();

    await page.goto('/tasks');
    await expect(async () => {
      await page.reload();
      await expect(page.getByRole('row', { name: /Servidor de archivos/ })).toHaveCount(0, {
        timeout: 1000,
      });
    }).toPass({ timeout: 20_000 });
  });

  test('primeros pasos se marcan solos y a mano', async () => {
    await page.goto('/onboarding');
    const staff = page.getByRole('listitem').filter({ hasText: 'Registra a tu personal' });
    await expect(staff.getByText('Completado automáticamente')).toBeVisible();
    const profile = page
      .getByRole('listitem')
      .filter({ hasText: 'Completa el perfil de tu empresa' });
    await profile.getByRole('button', { name: 'Marcar como completado' }).click();
    await expect(profile.getByText('Marcado como completado')).toBeVisible();
    await expect(page.getByText('3/16 pasos · 0/5 bloques')).toBeVisible();
  });

  test('empresa: zona horaria y comité; el Centro de mando y el plan', async () => {
    await page.goto('/settings/company');
    await page.getByLabel('Zona horaria').selectOption('America/Mexico_City');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByLabel('Zona horaria')).toHaveValue('America/Mexico_City');
    await page.getByLabel('Persona', { exact: true }).selectOption({ label: 'Ana Pérez' });
    await page.getByLabel('Rol en el comité').fill('Oficial de seguridad');
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();
    await expect(page.getByRole('cell', { name: 'Oficial de seguridad' })).toBeVisible();

    await page.goto('/command-center');
    await expect(page.getByText('1 miembros · 1 personas activas')).toBeVisible();
    await expect(page.getByText('Activos: 0 de 1 incompletos')).toBeVisible();

    await page.goto('/settings/plan');
    const pci = page.getByRole('row', { name: /PCI DSS/ });
    await expect(pci.getByText('No contratada')).toBeVisible();
    await pci.getByRole('button', { name: 'Contáctanos' }).click();
    await expect(pci.getByText('Solicitud enviada')).toBeVisible();
  });
});
