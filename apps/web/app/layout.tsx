import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { cookies } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import { IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';
import { Toaster } from '@atalaya/ui';
import './globals.css';

const sans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans-brand',
  display: 'swap',
});
const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono-brand',
  display: 'swap',
});

const appName = process.env.APP_NAME ?? 'Panoptes';

export const metadata: Metadata = {
  title: { default: appName, template: `%s · ${appName}` },
  description: 'Gestión de cumplimiento y ciberseguridad para pymes',
  icons: { icon: '/icon.svg' },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, t, jar] = await Promise.all([getLocale(), getTranslations('common'), cookies()]);
  // Tema elegido en el menú de usuario; sin cookie se sigue al sistema.
  const theme = jar.get('theme')?.value;
  return (
    <html
      lang={locale}
      data-theme={theme === 'light' || theme === 'dark' ? theme : undefined}
      suppressHydrationWarning
      className={`${sans.variable} ${mono.variable}`}
    >
      <body className="min-h-screen">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <Toaster closeLabel={t('close')} />
      </body>
    </html>
  );
}
