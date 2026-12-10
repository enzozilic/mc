import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { joinOrganizationsByDomain, openRegistration } from '@atalaya/core';
import { getSystemPrisma } from '@atalaya/db/unsafe';
import { Card } from '@atalaya/ui';
import { signOutAction } from '@/components/shell/actions';
import { SubmitButton } from '@/components/auth/submit-button';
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
  // Correo de un dominio habilitado: entra directo a su organización.
  if (orgs.length === 0 && (await joinOrganizationsByDomain(getSystemPrisma(), user)) > 0)
    redirect('/');
  if (!user.isPlatformAdmin && !openRegistration())
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <Card className="w-full max-w-md space-y-4 p-6 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-warning-soft text-warning">
            <ShieldAlert aria-hidden className="size-7" />
          </span>
          <h1 className="text-xl font-semibold">{t('noAccessTitle')}</h1>
          <p className="text-sm text-muted">{t('noAccessBody', { email: user.email })}</p>
          <form action={signOutAction}>
            <SubmitButton variant="secondary" className="w-full">
              {t('signOut')}
            </SubmitButton>
          </form>
          <Link href="/help" className="block text-xs text-muted hover:underline">
            {t('help')}
          </Link>
        </Card>
      </main>
    );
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
