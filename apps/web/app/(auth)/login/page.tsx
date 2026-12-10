import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { CircleAlert } from 'lucide-react';
import { Card, Input, Label } from '@atalaya/ui';
import { SubmitButton } from '@/components/auth/submit-button';
import { getSessionUser } from '@/lib/context';
import { env } from '@/lib/env';
import { safeCallbackUrl } from '@/lib/safe-redirect';
import { requestMagicLink, signInWithGoogle } from './actions';

export const metadata = { title: 'Iniciar sesión' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const callbackUrl = safeCallbackUrl(sp.callbackUrl);
  if (await getSessionUser()) redirect(callbackUrl);
  const t = await getTranslations('auth');
  const errorKey = sp.error
    ? ['Verification', 'rate_limited'].includes(sp.error)
      ? sp.error
      : 'default'
    : null;

  return (
    <Card className="space-y-6 p-6 shadow-sm sm:p-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-sm text-muted">{t('subtitle')}</p>
      </div>
      {errorKey ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-md border border-danger/25 bg-danger-soft px-3 py-2.5 text-sm text-danger"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t(`errors.${errorKey}`)}
        </p>
      ) : null}
      <form action={requestMagicLink} className="space-y-4">
        <input type="hidden" name="callbackUrl" value={callbackUrl} />
        <div className="space-y-1.5">
          <Label htmlFor="email">{t('email')}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            autoFocus
            placeholder="nombre@empresa.cl"
          />
        </div>
        <SubmitButton size="lg" className="w-full">
          {t('sendLink')}
        </SubmitButton>
      </form>
      {env.googleEnabled ? (
        <>
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-border" />
            {t('or')}
            <span className="h-px flex-1 bg-border" />
          </div>
          <form action={signInWithGoogle}>
            <input type="hidden" name="callbackUrl" value={callbackUrl} />
            <SubmitButton variant="secondary" size="lg" className="w-full">
              {t('google')}
            </SubmitButton>
          </form>
        </>
      ) : null}
    </Card>
  );
}
