import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Card, Input, Label } from '@atalaya/ui';
import { AuthAlert, AuthNotice } from '@/components/auth/parts';
import { SubmitButton } from '@/components/auth/submit-button';
import { forgotPasswordAction } from '../login/actions';

export const metadata = { title: 'Recuperar contraseña' };

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const t = await getTranslations('auth');
  const errorKey = sp.error
    ? ['rate_limited', 'invalid_email', 'invalid_token'].includes(sp.error)
      ? sp.error
      : 'default'
    : null;
  return (
    <Card className="space-y-6 p-6 shadow-sm sm:p-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('forgotTitle')}</h1>
        <p className="text-sm text-muted">{t('forgotSubtitle')}</p>
      </div>
      {errorKey ? <AuthAlert>{t(`errors.${errorKey}`)}</AuthAlert> : null}
      {sp.sent ? <AuthNotice>{t('forgotSent')}</AuthNotice> : null}
      <form action={forgotPasswordAction} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">{t('email')}</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
        </div>
        <SubmitButton size="lg" className="w-full">
          {t('sendResetLink')}
        </SubmitButton>
      </form>
      <p className="text-center text-sm">
        <Link href="/login" className="text-primary hover:underline">
          {t('backToLogin')}
        </Link>
      </p>
    </Card>
  );
}
