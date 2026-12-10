import { expect, type Locator, type Page } from '@playwright/test';
import { readFileOutbox } from '../packages/email/src/provider';
import { MAIL_DIR } from '../playwright.config';

/** Espera el correo más reciente para `to` que cumpla `match` y devuelve el primer enlace. */
export async function waitForEmailLink(to: string, match: RegExp, after: Date): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const mails = await readFileOutbox(MAIL_DIR, to);
        const mail = mails.find((m) => new Date(m.sentAt) >= after && match.test(m.subject));
        link = mail?.text.match(/https?:\/\/\S+/)?.[0];
        return Boolean(link);
      },
      { timeout: 30_000, message: `correo para ${to}` },
    )
    .toBe(true);
  return link!;
}

export async function signInWithMagicLink(page: Page, email: string, callbackUrl?: string) {
  const startedAt = new Date(Date.now() - 1000);
  await page.goto(
    callbackUrl ? `/login/link?callbackUrl=${encodeURIComponent(callbackUrl)}` : '/login/link',
  );
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
  const link = await waitForEmailLink(email, /enlace de acceso/, startedAt);
  await page.goto(link);
}

/**
 * Abre un formulario por su nombre: un panel lateral (botón → diálogo) o, si la
 * vista aún usa un desplegable, el `<details>` con ese resumen. Devuelve su contenedor.
 */
export async function openPanel(page: Page, name: string, scope: Locator | Page = page) {
  const trigger = scope.getByRole('button', { name, exact: true });
  const summary = scope.locator('details > summary', { hasText: name });
  // Espera a que la vista muestre el botón o el desplegable antes de decidir.
  await trigger.or(summary).first().waitFor();
  if ((await trigger.count()) > 0) {
    await trigger.first().click();
    const dialog = page.getByRole('dialog', { name });
    await dialog.waitFor();
    return dialog;
  }
  const details = scope
    .locator('details', { has: page.locator(':scope > summary', { hasText: name }) })
    .first();
  await details.locator(':scope > summary').click();
  return details;
}
