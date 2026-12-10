import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signInWithMagicLink } from './helpers';

const run = Date.now();
const PAGES = [
  '/onboarding',
  '/command-center',
  '/implementation',
  '/compliance',
  '/documents',
  '/staff',
  '/assets',
  '/risks',
  '/access',
  '/tasks',
  '/monitoring/domains',
  '/monitoring/devices',
  '/settings/integrations',
  '/trust-report',
  '/audit',
  '/trainings',
  '/incidents',
  '/pentesting',
  '/notifications',
];

test.describe('Fase 8: accesibilidad (axe, WCAG 2.1 AA)', () => {
  let page: Page;
  // Un solo inicio de sesión para todas las páginas (workers: 1). axe exige un contexto explícito.
  test.beforeAll(async ({ browser }) => {
    page = await (await browser.newContext()).newPage();
    await signInWithMagicLink(page, `a11y-${run}@e2e.test`);
    await page.getByLabel('Nombre de la organización').fill(`A11y ${run}`);
    await page.getByRole('button', { name: 'Crear organización' }).click();
    await expect(page).toHaveURL(/\/onboarding/);
  });
  test.afterAll(async () => {
    await page.context().close();
  });

  for (const path of PAGES) {
    test(`${path} sin violaciones graves`, async () => {
      await page.goto(path);
      // Las animaciones de entrada (opacidad) se miden ya terminadas, como las ve el usuario.
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getTiming().iterations !== Infinity)
            .map((a) => a.finished),
        ),
      );
      const r = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const serious = r.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`);
      expect(serious).toEqual([]);
    });
  }
});
