import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { Card } from '@atalaya/ui';
import { listHelpArticles } from '@/lib/help';

export const metadata = { title: 'Centro de ayuda' };

export default async function HelpIndex() {
  const [t, locale] = await Promise.all([getTranslations('help'), getLocale()]);
  const articles = await listHelpArticles(locale);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted">{t('subtitle')}</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {articles.map((a) => (
          <li key={a.slug}>
            <Link href={`/help/${a.slug}`} className="block h-full">
              <Card className="h-full transition-colors hover:border-primary">
                <h2 className="font-medium">{a.title}</h2>
                <p className="mt-1 text-sm text-muted">{a.summary}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
