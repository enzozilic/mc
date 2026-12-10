import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Card, Input, Label } from '@atalaya/ui';
import { AuthAlert } from '@/components/auth/parts';
import { SubmitButton } from '@/components/auth/submit-button';
import { safeCallbackUrl } from '@/lib/safe-redirect';
import { requestMagicLink } from '../actions';

export const metadata = { title: 'Entrar con un enlace' };

export default async function MagicLinkPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const callbackUrl = safeCallbackUrl(sp.callbackUrl);
  const t = await getTranslations('auth');
  const errorKey = sp.error
    ? ['rate_limited', 'access_denied'].includes(sp.error)
      ? sp.error
      : 'default'
    : null;
  return (
    <Card className="space-y-6 p-6 shadow-sm sm:p-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('linkTitle')}</h1>
        <p className="text-sm text-muted">{t('linkSubtitle')}</p>
      </div>
      {errorKey ? <AuthAlert>{t(`errors.${errorKey}`)}</AuthAlert> : null}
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
      <p className="text-center text-sm">
        <Link
          href={`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`}
          className="text-primary hover:underline"
        >
          {t('backToLogin')}
        </Link>
      </p>
    </Card>
  );
}
