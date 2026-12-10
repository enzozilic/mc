import { expect, test } from '@playwright/test';
import { waitForEmailLink } from './helpers';

test.describe('correo y contraseña', () => {
  test('registro → confirmar correo → crear organización → salir → entrar con contraseña', async ({
    page,
  }) => {
    const email = `pw-${Date.now()}@e2e.test`;
    const password = 'Clave-de-prueba-9';
    const startedAt = new Date(Date.now() - 1000);

    await page.goto('/login');
    await page.getByRole('link', { name: 'Crear cuenta' }).click();
    await page.getByLabel('Nombre').fill('Paula Prueba');
    await page.getByLabel('Correo de trabajo').fill(email);
    await page.getByLabel('Contraseña', { exact: true }).fill(password);
    await page.getByLabel('Repite la contraseña').fill(password);
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();

    // Sin confirmar no entra.
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();

    const link = await waitForEmailLink(email, /Confirma tu correo/, startedAt);
    await page.goto(link);
    await page.getByRole('button', { name: 'Confirmar correo y entrar' }).click();
    await expect(page).toHaveURL(/\/setup/);
    await page.getByLabel('Nombre de la organización').fill(`Org PW ${Date.now()}`);
    await page.getByRole('button', { name: 'Crear organización' }).click();
    await expect(page).toHaveURL(/\/onboarding/);

    await page.context().clearCookies();
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill('contraseña-incorrecta-1');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page.getByText('Correo o contraseña incorrectos.')).toBeVisible();
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).not.toHaveURL(/\/login/);
  });
});
