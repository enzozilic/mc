import { MailCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Card } from '@atalaya/ui';

export default async function VerifyPage() {
  const t = await getTranslations('auth');
  return (
    <Card className="space-y-4 p-6 text-center shadow-sm sm:p-8">
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
        <MailCheck className="size-7" aria-hidden />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">{t('checkEmailTitle')}</h1>
      <p className="text-sm text-muted">{t('checkEmailBody')}</p>
    </Card>
  );
}
