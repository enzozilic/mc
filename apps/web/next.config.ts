import type { NextConfig } from 'next';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';
import createNextIntlPlugin from 'next-intl/plugin';

// Un solo .env en la raíz del monorepo (no sobrescribe variables ya definidas).
loadEnv({ path: resolve(import.meta.dirname, '../../.env'), quiet: true });

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const nextConfig: NextConfig = {
  transpilePackages: [
    '@atalaya/ui',
    '@atalaya/core',
    '@atalaya/db',
    '@atalaya/catalog',
    '@atalaya/email',
  ],
  serverExternalPackages: ['pg', '@prisma/adapter-pg', 'nodemailer', 'ioredis'],
  poweredByHeader: false,
  typedRoutes: false,
  // El indicador de desarrollo de Next tapa el botón de plegar el menú lateral.
  devIndicators: false,
};

export default withNextIntl(nextConfig);
