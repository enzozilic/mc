import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import nextPlugin from '@next/eslint-plugin-next';
import globals from 'globals';

/**
 * Regla clave de multi-tenancy: el cliente Prisma sin alcance (@atalaya/db/unsafe)
 * solo puede usarse en los archivos listados en UNSAFE_ALLOWED (operaciones de
 * plataforma, Auth.js, worker, seed y tests). Ver docs/ARCHITECTURE.md §4.
 */
const UNSAFE_ALLOWED = [
  'packages/db/**',
  'packages/core/src/services/organizations.ts',
  'packages/core/src/services/invitations.ts',
  'packages/core/src/services/jobs.ts',
  'packages/core/src/services/trust-public.ts',
  'packages/core/src/services/training-public.ts',
  'packages/core/src/services/password-auth.ts',
  'packages/core/src/services/access.ts',
  'apps/worker/**',
  'apps/web/auth.ts',
  'apps/web/lib/context.ts',
  'apps/web/lib/ingest.ts',
  'apps/web/lib/public-trust.ts',
  'apps/web/lib/public-training.ts',
  'apps/web/lib/org-switch.ts',
  'apps/web/app/setup/actions.ts',
  'apps/web/app/setup/page.tsx',
  'apps/web/app/(auth)/login/actions.ts',
  'apps/web/app/(app)/admin/**',
  'apps/web/app/invite/**',
  'apps/web/app/api/v1/health/route.ts',
  '**/test/**',
  '**/*.test.ts',
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/generated/**',
      '**/coverage/**',
      'playwright-report/**',
      'test-results/**',
      '**/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@atalaya/db/unsafe',
              message:
                'Usa forTenant()/ctx.db. El cliente sin alcance solo se permite en operaciones de plataforma (ver eslint.config.mjs).',
            },
            { name: '@prisma/client', message: 'Importa desde @atalaya/db.' },
          ],
        },
      ],
    },
  },
  { files: UNSAFE_ALLOWED, rules: { 'no-restricted-imports': 'off' } },
  {
    files: ['apps/web/**/*.{ts,tsx}', 'packages/ui/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, '@next/next': nextPlugin },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
      '@next/next/no-html-link-for-pages': 'off',
    },
  },
);
