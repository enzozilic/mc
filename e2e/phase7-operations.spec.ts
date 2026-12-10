import { expect, test, type Page } from '@playwright/test';
import { signInWithMagicLink, waitForEmailLink } from './helpers';

const run = Date.now();
const ownerEmail = `ops-owner-${run}@e2e.test`;
const staffEmail = `ops-staff-${run}@e2e.test`;

const section = (page: Page, summary: string) =>
  page.locator('details', { has: page.locator('summary', { hasText: summary }) }).first();

/** Respuestas correctas de la capacitación base (contenido propio del catálogo). */
const CORRECT = [
  'Verifico por otro canal y lo reporto a seguridad',
  'Frases largas y distintas, guardadas en el gestor de contraseñas',
  'Bloquear la pantalla',
  'No la entrego y lo reporto',
  'De inmediato',
];

test.describe.serial('Fase 7: Capacitaciones, Incidentes y Pentesting', () => {
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
  });
  test.afterAll(async () => {
    await page.close();
  });

  test('capacitación: campaña → correo con enlace único → cuestionario → certificado', async ({
    browser,
  }) => {
    await signInWithMagicLink(page, ownerEmail);
    await page.getByLabel('Nombre de la organización').fill(`Ops E2E ${run}`);
    await page.getByRole('button', { name: 'Crear organización' }).click();
    await expect(page).toHaveURL(/\/onboarding/);

    await page.goto('/staff');
    const person = section(page, 'Agregar persona');
    await person.locator(':scope > summary').click();
    await person.getByLabel('Nombre', { exact: true }).fill('Ana');
    await person.getByLabel('Apellido', { exact: true }).fill('Pérez');
    await person.getByLabel('Correo', { exact: true }).fill(staffEmail);
    await person.getByRole('button', { name: 'Agregar persona' }).click();
    await expect(page.getByRole('cell', { name: 'Ana Pérez' })).toBeVisible();

    await page.goto('/trainings');
    await expect(
      page
        .getByRole('listitem')
        .filter({ hasText: 'Concientización en seguridad de la información' }),
    ).toBeVisible();
    const before = new Date(Date.now() - 1000);
    const camp = section(page, 'Lanzar campaña');
    await camp.locator(':scope > summary').click();
    await camp
      .getByLabel('Capacitación')
      .selectOption({ label: 'Concientización en seguridad de la información' });
    await camp.getByLabel('Nombre', { exact: true }).fill('Inducción 2026');
    await camp.getByRole('button', { name: 'Lanzar' }).click();
    await expect(page.getByRole('link', { name: 'Inducción 2026' })).toBeVisible();
    await expect(page.getByText('0/1 aprobadas')).toBeVisible();

    const link = await waitForEmailLink(staffEmail, /Capacitación pendiente/, before);
    expect(link).toMatch(/\/t\/[A-Za-z0-9_-]{20,}$/);
    const learner = await browser.newPage();
    await learner.goto(new URL(link).pathname);
    await expect(learner.getByText('Hola Ana')).toBeVisible();
    // Las respuestas correctas no viajan al navegador.
    expect(await learner.content()).not.toContain('correctIndex');

    await learner.getByRole('button', { name: 'Enviar respuestas' }).click();
    await expect(learner.getByText('Responde todas las preguntas.')).toBeVisible();
    // Primer intento con dos respuestas incorrectas: 60 % < 80 %, reprueba.
    const groups = learner.getByRole('group');
    for (let i = 0; i < 5; i++) {
      const g = groups.nth(i);
      if (i < 2)
        await g.getByRole('radio').first().check(); // incorrectas en P1 y P2
      else await g.getByLabel(CORRECT[i]!, { exact: true }).check();
    }
    await learner.getByRole('button', { name: 'Enviar respuestas' }).click();
    await expect(learner.getByText(/Obtuviste 60 %/)).toBeVisible();
    for (let i = 0; i < 5; i++)
      await groups.nth(i).getByLabel(CORRECT[i]!, { exact: true }).check();
    await learner.getByRole('button', { name: 'Enviar respuestas' }).click();
    await expect(learner.getByText('¡Aprobaste con 100 %!')).toBeVisible();
    const download = learner.waitForEvent('download');
    await learner.getByRole('link', { name: 'Descargar certificado' }).click();
    expect((await download).suggestedFilename()).toMatch(/^certificado-.+\.pdf$/);
    await learner.close();

    await page.reload();
    await expect(page.getByText('1/1 aprobadas')).toBeVisible();
  });

  test('incidente: línea de tiempo y cierre con lecciones aprendidas', async () => {
    await page.goto('/incidents');
    const form = section(page, 'Registrar incidente');
    await form.locator(':scope > summary').click();
    await form.getByLabel('Título').fill('Phishing a finanzas');
    await form.getByLabel('Severidad').selectOption({ label: 'Alta' });
    await form.getByRole('button', { name: 'Registrar incidente' }).click();
    await page.getByRole('link', { name: 'Phishing a finanzas' }).click();
    await expect(page.getByText(/^INC1-\d{4}$/)).toBeVisible();
    await page.getByRole('button', { name: 'Pasar a Contenido' }).click();
    await expect(page.getByText('Contenido', { exact: true }).last()).toBeVisible();
    // Cerrar exige lecciones: el campo es obligatorio (y el servidor también lo valida).
    await expect(page.getByLabel('Lecciones aprendidas')).toHaveAttribute('required', '');
    await page
      .getByLabel('Lecciones aprendidas')
      .fill('Reforzar la capacitación anti-phishing en finanzas');
    await page.getByRole('button', { name: 'Pasar a Cerrado' }).click();
    await expect(
      page.getByText('Reforzar la capacitación anti-phishing en finanzas'),
    ).toBeVisible();
  });

  test('pentest: hallazgo con CVSS crítico y remediación', async () => {
    await page.goto('/pentesting');
    const form = section(page, 'Nuevo proyecto de pentest');
    await form.locator(':scope > summary').click();
    await form.getByLabel('Nombre').fill('Pentest externo 2026');
    await form.getByRole('button', { name: 'Nuevo proyecto de pentest' }).click();
    await expect(page.getByRole('heading', { name: 'Pentest externo 2026' })).toBeVisible();
    const finding = section(page, 'Agregar hallazgo');
    await finding.locator(':scope > summary').click();
    await finding.getByLabel('Título').fill('SQLi en login');
    await finding.getByLabel('CVSS (0–10)').fill('9.8');
    await finding.getByRole('button', { name: 'Agregar hallazgo' }).click();
    const row = page.getByRole('row', { name: /SQLi en login/ });
    await expect(row.getByText('Crítica · 9.8')).toBeVisible();
    await row.getByLabel('SQLi en login: remediación').selectOption({ label: 'Re-test OK' });
    await expect(row.getByLabel('SQLi en login: remediación')).toHaveValue('retest_passed');
  });
});
