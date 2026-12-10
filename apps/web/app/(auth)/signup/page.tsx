import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { PASSWORD_MIN } from '@atalaya/core';
import { Card, Input, Label } from '@atalaya/ui';
import { AuthAlert, Divider, SocialSignIn } from '@/components/auth/parts';
import { SubmitButton } from '@/components/auth/submit-button';
import { getSessionUser } from '@/lib/context';
import { env } from '@/lib/env';
import { registerAction, signInWithGoogle, signInWithMicrosoft } from '../login/actions';

export const metadata = { title: 'Crear cuenta' };

const KNOWN = [
  'rate_limited',
  'access_denied',
  'weak_password',
  'password_mismatch',
  'invalid_email',
];

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (await getSessionUser()) redirect('/');
  const sp = await searchParams;
  const t = await getTranslations('auth');
  const errorKey = sp.error ? (KNOWN.includes(sp.error) ? sp.error : 'default') : null;
  return (
    <Card className="space-y-6 p-6 shadow-sm sm:p-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('signupTitle')}</h1>
        <p className="text-sm text-muted">{t('signupSubtitle')}</p>
      </div>
      {errorKey ? <AuthAlert>{t(`errors.${errorKey}`, { min: PASSWORD_MIN })}</AuthAlert> : null}
      <SocialSignIn
        google={env.googleEnabled}
        microsoft={env.microsoftEnabled}
        callbackUrl="/"
        labels={{ google: t('google'), microsoft: t('microsoft') }}
        actions={{ google: signInWithGoogle, microsoft: signInWithMicrosoft }}
      />
      {env.googleEnabled || env.microsoftEnabled ? <Divider label={t('orEmail')} /> : null}
      <form action={registerAction} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="name">{t('name')}</Label>
          <Input id="name" name="name" autoComplete="name" required maxLength={120} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">{t('workEmail')}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="nombre@empresa.cl"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">{t('password')}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={PASSWORD_MIN}
            aria-describedby="password-help"
          />
          <p id="password-help" className="text-xs text-muted">
            {t('passwordHelp', { min: PASSWORD_MIN })}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm">{t('confirmPassword')}</Label>
          <Input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            minLength={PASSWORD_MIN}
          />
        </div>
        <SubmitButton size="lg" className="w-full">
          {t('createAccount')}
        </SubmitButton>
      </form>
      <p className="text-center text-sm text-muted">
        {t('haveAccount')}{' '}
        <Link href="/login" className="font-medium text-primary hover:underline">
          {t('signIn')}
        </Link>
      </p>
    </Card>
  );
}
