import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { PASSWORD_MIN } from '@atalaya/core';
import { Card, Input, Label } from '@atalaya/ui';
import { AuthAlert } from '@/components/auth/parts';
import { SubmitButton } from '@/components/auth/submit-button';
import { resetPasswordAction } from '../login/actions';

export const metadata = { title: 'Nueva contraseña' };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  if (!sp.token) redirect('/forgot-password');
  const t = await getTranslations('auth');
  const errorKey = sp.error
    ? ['weak_password', 'password_mismatch'].includes(sp.error)
      ? sp.error
      : 'default'
    : null;
  return (
    <Card className="space-y-6 p-6 shadow-sm sm:p-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('resetTitle')}</h1>
        <p className="text-sm text-muted">{t('passwordHelp', { min: PASSWORD_MIN })}</p>
      </div>
      {errorKey ? <AuthAlert>{t(`errors.${errorKey}`, { min: PASSWORD_MIN })}</AuthAlert> : null}
      <form action={resetPasswordAction} className="space-y-4">
        <input type="hidden" name="token" value={sp.token} />
        <div className="space-y-1.5">
          <Label htmlFor="password">{t('newPassword')}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={PASSWORD_MIN}
            autoFocus
          />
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
          {t('savePassword')}
        </SubmitButton>
      </form>
    </Card>
  );
}
