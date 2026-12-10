import { defineConfig, devices } from '@playwright/test';
import { config } from 'dotenv';
import { resolve } from 'node:path';

config({ path: resolve(import.meta.dirname, '.env') });

export const MAIL_DIR = resolve(import.meta.dirname, '.mail-outbox/e2e');
const PORT = Number(process.env.E2E_PORT ?? 3100);
export const BASE_URL = `http://localhost:${PORT}`;

const sharedEnv = {
  ...process.env,
  MAIL_PROVIDER: 'file',
  // Las suites crean su propia organización con usuarios nuevos (sin dominios habilitados).
  AUTH_OPEN_REGISTRATION: 'true',
  MAIL_FILE_DIR: MAIL_DIR,
  APP_URL: BASE_URL,
  AUTH_URL: BASE_URL,
  OUTBOX_POLL_MS: '500',
  E2E: '1',
  STORAGE_DRIVER: 'fs',
  // App OAuth de prueba (sin red: el E2E intercepta la redirección a Slack).
  OAUTH_SLACK_CLIENT_ID: 'e2e-slack-client',
  OAUTH_SLACK_CLIENT_SECRET: 'e2e-slack-secret',
  STORAGE_FS_DIR: resolve(import.meta.dirname, '.storage/e2e'),
} as Record<string, string>;

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: BASE_URL, trace: 'off', locale: 'es-CL', timezoneId: 'America/Santiago' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // E2E_WEB_COMMAND permite usar `next start` tras un build (CI).
      command:
        process.env.E2E_WEB_COMMAND ?? `pnpm --filter @atalaya/web exec next dev --port ${PORT}`,
      url: `${BASE_URL}/api/v1/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: sharedEnv,
    },
    {
      command: 'pnpm --filter @atalaya/worker start',
      reuseExistingServer: !process.env.CI,
      env: sharedEnv,
      stdout: 'pipe',
      wait: { stdout: /escuchando outbox/ },
      timeout: 60_000,
    },
  ],
});
