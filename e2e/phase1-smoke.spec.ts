import { expect, test } from '@playwright/test';
import { signInWithMagicLink, waitForEmailLink } from './helpers';

const run = Date.now();
const ownerEmail = `owner-${run}@e2e.test`;
const editorEmail = `editor-${run}@e2e.test`;
const orgName = `E2E SpA ${run}`;

test.describe.serial('Fase 1: base', () => {
  test('sin sesión, las rutas protegidas redirigen a /login y la API responde 401', async ({
    page,
    request,
  }) => {
    await page.goto('/settings/members');
    await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fsettings%2Fmembers/);
    const res = await request.get('/api/v1/members');
    expect(res.status()).toBe(401);
  });

  test('cabeceras de seguridad propias', async ({ request }) => {
    const res = await request.get('/login');
    const h = res.headers();
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['x-powered-by']).toBeUndefined();
  });

  test('login por enlace mágico → crear organización → layout completo', async ({ page }) => {
    await signInWithMagicLink(page, ownerEmail);
    await expect(page).toHaveURL(/\/setup/);
    await page.getByLabel('Nombre de la organización').fill(orgName);
    await page.getByRole('button', { name: 'Crear organización' }).click();
    await expect(page).toHaveURL(/\/onboarding/);
    await expect(page.getByRole('heading', { level: 1, name: 'Primeros pasos' })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Navegación principal' });
    await expect(nav.getByRole('link', { name: 'Centro de mando' })).toBeVisible();
    // Acordeón: solo un grupo abierto a la vez.
    await nav.getByRole('button', { name: 'Evidencias' }).click();
    await expect(nav.getByRole('link', { name: 'Riesgos' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Implementación' })).toBeHidden();
    await nav.getByRole('link', { name: 'Riesgos' }).click();
    await expect(page).toHaveURL(/\/risks/);
    await expect(
      page.getByRole('link', { name: '¿Cómo utilizar el módulo?' }).first(),
    ).toHaveAttribute('href', '/help/riesgos');
    // Plegar a iconos.
    await page.getByRole('button', { name: 'Contraer menú' }).click();
    await expect(page.getByRole('button', { name: 'Expandir menú' })).toBeVisible();
    await page.getByRole('button', { name: 'Expandir menú' }).click();
  });

  test('invitar a un editor, que acepta con su propia cuenta', async ({ page, browser }) => {
    await signInWithMagicLink(page, ownerEmail);
    await page.goto('/settings/members');
    await expect(page.getByRole('heading', { level: 1, name: 'Miembros' })).toBeVisible();
    const before = new Date(Date.now() - 1000);
    await page.getByLabel('Correo', { exact: true }).fill(editorEmail);
    await page.getByLabel('Rol', { exact: true }).selectOption('editor');
    await page.getByRole('button', { name: 'Enviar invitación' }).click();
    await expect(page.getByRole('status')).toContainText(`Invitación enviada a ${editorEmail}`);
    await expect(page.getByText(editorEmail, { exact: true })).toBeVisible();

    const inviteLink = await waitForEmailLink(editorEmail, /te invitó/, before);
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await p2.goto(inviteLink);
    await expect(p2.getByText(`Te invitaron a unirte a ${orgName} como Editor.`)).toBeVisible();
    const path = new URL(inviteLink).pathname;
    await signInWithMagicLink(p2, editorEmail, path);
    await expect(p2).toHaveURL(new RegExp(path));
    await p2.getByRole('button', { name: 'Aceptar invitación' }).click();
    await expect(p2).toHaveURL(/\/onboarding/);
    await p2.getByRole('button', { name: 'Menú de usuario' }).click();
    await expect(p2.getByRole('menu')).toContainText(orgName);
    await expect(p2.getByRole('menu')).toContainText('Editor');

    // Un editor no puede invitar: el botón explica por qué.
    await p2.keyboard.press('Escape');
    await p2.goto('/settings/members');
    await expect(p2.getByRole('button', { name: 'Enviar invitación' })).toBeDisabled();
    await ctx2.close();

    // El owner ve al nuevo miembro y el registro de auditoría.
    await page.goto('/settings/members');
    await expect(page.getByRole('cell', { name: new RegExp(editorEmail) })).toBeVisible();
    await page.goto('/settings/audit-log');
    await expect(page.getByText('member.joined')).toBeVisible();
    await expect(page.getByText('member.invited')).toBeVisible();
  });

  test('aislamiento: la organización demo no es visible para el nuevo owner', async ({ page }) => {
    await signInWithMagicLink(page, ownerEmail);
    const res = await page.request.get('/api/v1/members');
    const data = (await res.json()) as { members: { user: { email: string } }[] };
    const emails = data.members.map((m) => m.user.email);
    expect(emails).toContain(ownerEmail);
    expect(emails).not.toContain('demo@atalaya.local');
    const sw = await page.request.post('/api/v1/session/organization', {
      data: { organizationId: 'org-ajena' },
    });
    expect(sw.status()).toBe(403);
  });
});
