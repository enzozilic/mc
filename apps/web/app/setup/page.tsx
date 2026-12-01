import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Card } from '@atalaya/ui';
import { BrandMark } from '@/components/brand';
import { getSessionUser, getUserOrganizations } from '@/lib/context';
import { env } from '@/lib/env';
import { SetupForm } from './setup-form';

export const metadata = { title: 'Crear organización' };

export default async function SetupPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  const orgs = await getUserOrganizations(user.id);
  if (orgs.length > 0 && !user.isPlatformAdmin) redirect('/');
  const t = await getTranslations('setup');
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-5 p-6">
        <BrandMark className="size-9" />
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">{t('title')}</h1>
          <p className="text-sm text-muted">{t('subtitle', { app: env.appName })}</p>
        </div>
        <SetupForm />
        <p className="text-xs text-muted">{t('pendingInvites')}</p>
      </Card>
    </main>
  );
}
