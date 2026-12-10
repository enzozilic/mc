import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Card, Input, Label } from '@atalaya/ui';
import { AuthAlert, Divider, SocialSignIn } from '@/components/auth/parts';
import { SubmitButton } from '@/components/auth/submit-button';
import { getSessionUser } from '@/lib/context';
import { env } from '@/lib/env';
import { safeCallbackUrl } from '@/lib/safe-redirect';
import { signInWithGoogle, signInWithMicrosoft, signInWithPassword } from './actions';

export const metadata = { title: 'Iniciar sesión' };

const KNOWN = [
  'Verification',
  'rate_limited',
  'invalid_credentials',
  'access_denied',
  'OAuthAccountNotLinked',
  'AccessDenied',
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const callbackUrl = safeCallbackUrl(sp.callbackUrl);
  if (await getSessionUser()) redirect(callbackUrl);
  const t = await getTranslations('auth');
  const err = sp.error ? (KNOWN.includes(sp.error) ? sp.error : 'default') : null;
  const errorKey = err === 'AccessDenied' ? 'access_denied' : err;
  const cb = `?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  return (
    <Card className="space-y-6 p-6 shadow-sm sm:p-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-sm text-muted">{t('subtitle')}</p>
      </div>
      {errorKey ? <AuthAlert>{t(`errors.${errorKey}`)}</AuthAlert> : null}
      <SocialSignIn
        google={env.googleEnabled}
        microsoft={env.microsoftEnabled}
        callbackUrl={callbackUrl}
        labels={{ google: t('google'), microsoft: t('microsoft') }}
        actions={{ google: signInWithGoogle, microsoft: signInWithMicrosoft }}
      />
      {env.googleEnabled || env.microsoftEnabled ? <Divider label={t('orEmail')} /> : null}
      <form action={signInWithPassword} className="space-y-4">
        <input type="hidden" name="callbackUrl" value={callbackUrl} />
        <div className="space-y-1.5">
          <Label htmlFor="email">{t('email')}</Label>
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
          <div className="flex items-baseline justify-between">
            <Label htmlFor="password">{t('password')}</Label>
            <Link href="/forgot-password" className="text-xs text-primary hover:underline">
              {t('forgot')}
            </Link>
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        <SubmitButton size="lg" className="w-full">
          {t('signIn')}
        </SubmitButton>
      </form>
      <div className="space-y-2 text-center text-sm">
        <p className="text-muted">
          {t('noAccount')}{' '}
          <Link href="/signup" className="font-medium text-primary hover:underline">
            {t('createAccount')}
          </Link>
        </p>
        <p>
          <Link
            href={`/login/link${cb}`}
            className="text-xs text-muted hover:text-fg hover:underline"
          >
            {t('useLink')}
          </Link>
        </p>
      </div>
    </Card>
  );
}
