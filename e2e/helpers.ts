import { expect, type Page } from '@playwright/test';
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
  await page.goto(callbackUrl ? `/login?callbackUrl=${encodeURIComponent(callbackUrl)}` : '/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
  const link = await waitForEmailLink(email, /enlace de acceso/, startedAt);
  await page.goto(link);
}
