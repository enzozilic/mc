import { MailCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Card } from '@atalaya/ui';

export default async function VerifyPage() {
  const t = await getTranslations('auth');
  return (
    <Card className="space-y-3 p-6 text-center">
      <MailCheck className="mx-auto size-10 text-primary" aria-hidden />
      <h1 className="text-xl font-semibold">{t('checkEmailTitle')}</h1>
      <p className="text-sm text-muted">{t('checkEmailBody')}</p>
    </Card>
  );
}
