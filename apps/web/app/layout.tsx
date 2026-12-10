import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { Toaster } from '@atalaya/ui';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains', display: 'swap' });

const appName = process.env.APP_NAME ?? 'Panoptes';

export const metadata: Metadata = {
  title: { default: appName, template: `%s · ${appName}` },
  description: 'Gestión de cumplimiento y ciberseguridad para pymes',
  icons: { icon: '/icon.svg' },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('common')]);
  return (
    <html lang={locale} suppressHydrationWarning className={`${inter.variable} ${mono.variable}`}>
      <body className="min-h-screen">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <Toaster closeLabel={t('close')} />
      </body>
    </html>
  );
}
