import Link from 'next/link';
import { MailCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Card } from '@atalaya/ui';
import { AuthAlert, AuthNotice } from '@/components/auth/parts';
import { SubmitButton } from '@/components/auth/submit-button';
import { confirmEmailAction, resendVerificationAction } from '../login/actions';

export const metadata = { title: 'Confirma tu correo' };

/**
 * Con `token`: botón para confirmar (no se confirma con un GET, así los antivirus de correo
 * que abren enlaces no consumen el token). Sin token: aviso de "revisa tu correo".
 */
export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const t = await getTranslations('auth');
  if (sp.token)
    return (
      <Card className="space-y-5 p-6 text-center shadow-sm sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">{t('confirmTitle')}</h1>
        <p className="text-sm text-muted">{t('confirmBody')}</p>
        <form action={confirmEmailAction}>
          <input type="hidden" name="token" value={sp.token} />
          <SubmitButton size="lg" className="w-full">
            {t('confirmButton')}
          </SubmitButton>
        </form>
      </Card>
    );
  return (
    <Card className="space-y-4 p-6 text-center shadow-sm sm:p-8">
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
        <MailCheck className="size-7" aria-hidden />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">{t('checkEmailTitle')}</h1>
      {sp.error === 'invalid_token' ? <AuthAlert>{t('errors.invalid_token')}</AuthAlert> : null}
      {sp.sent ? <AuthNotice>{t('verifyResent')}</AuthNotice> : null}
      <p className="text-sm text-muted">{t('verifyBody')}</p>
      {sp.email ? (
        <form action={resendVerificationAction}>
          <input type="hidden" name="email" value={sp.email} />
          <SubmitButton variant="secondary" className="w-full">
            {t('resend')}
          </SubmitButton>
        </form>
      ) : null}
      <Link href="/login" className="block text-sm text-primary hover:underline">
        {t('backToLogin')}
      </Link>
    </Card>
  );
}
