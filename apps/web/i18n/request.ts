import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { LOCALE_COOKIE } from '@/lib/session-cookies';

export const LOCALES = ['es', 'en'] as const;
export const DEFAULT_LOCALE = 'es';

export default getRequestConfig(async () => {
  const jar = await cookies();
  const fromCookie = jar.get(LOCALE_COOKIE)?.value;
  const locale = (LOCALES as readonly string[]).includes(fromCookie ?? '')
    ? fromCookie!
    : DEFAULT_LOCALE;
  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
    timeZone: 'UTC',
  };
});
