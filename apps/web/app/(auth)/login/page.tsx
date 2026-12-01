import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Button, Card, Input, Label } from '@atalaya/ui';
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
    <Card className="space-y-5 p-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted">{t('subtitle')}</p>
      </div>
      {errorKey ? (
        <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">
          {t(`errors.${errorKey}`)}
        </p>
      ) : null}
      <form action={requestMagicLink} className="space-y-3">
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
        <Button type="submit" className="w-full">
          {t('sendLink')}
        </Button>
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
            <Button type="submit" variant="outline" className="w-full">
              {t('google')}
            </Button>
          </form>
        </>
      ) : null}
    </Card>
  );
}
